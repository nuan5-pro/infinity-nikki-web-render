import { describe, expect, it, vi } from 'vitest';
import {
	MeshBasicMaterial,
	MeshStandardMaterial,
	ShaderChunk,
	ShaderLib,
	type WebGLRenderer,
} from 'three';
import {
	applyEnvironmentLighting,
	setEnvironmentDiffuseWeight,
	setEnvironmentReflection,
} from '../../src/runtime/environmentLighting.js';
import { releaseOutputUniforms, setOutputUniforms } from '../../src/runtime/lighting.js';

function expandChunks(source: string): string {
	return source.replace(/#include <([\w]+)>/g, (_, name: keyof typeof ShaderChunk) => {
		const chunk = ShaderChunk[name];
		return chunk === undefined ? `#include <${name}>` : expandChunks(chunk);
	});
}

function preprocessBranch(source: string, defined: ReadonlySet<string>): string {
	const lines = source.split('\n');
	const out: string[] = [];
	const stack: Array<{ parentActive: boolean; active: boolean; matched: boolean }> = [];

	const isActive = () => stack.every((frame) => frame.active);
	const evalExpr = (expr: string): boolean => {
		const normalized = expr.replace(/defined\s*\(\s*(\w+)\s*\)/g, (_, id) => (defined.has(id) ? '1' : '0'));
		return normalized.split('||').some((orPart) =>
			orPart.split('&&').every((andPart) => {
				const token = andPart.trim();
				if (token.startsWith('!')) return token.slice(1).trim() === '0';
				return token === '1';
			}),
		);
	};

	for (const line of lines) {
		const trimmed = line.trim();
		if (trimmed.startsWith('#ifdef ')) {
			const parentActive = isActive();
			const cond = defined.has(trimmed.slice(7).trim());
			stack.push({ parentActive, active: parentActive && cond, matched: cond });
		} else if (trimmed.startsWith('#ifndef ')) {
			const parentActive = isActive();
			const cond = !defined.has(trimmed.slice(8).trim());
			stack.push({ parentActive, active: parentActive && cond, matched: cond });
		} else if (trimmed.startsWith('#if ')) {
			const parentActive = isActive();
			const cond = evalExpr(trimmed.slice(4).trim());
			stack.push({ parentActive, active: parentActive && cond, matched: cond });
		} else if (trimmed.startsWith('#elif ')) {
			const top = stack[stack.length - 1]!;
			const cond = !top.matched && evalExpr(trimmed.slice(6).trim());
			top.active = top.parentActive && cond;
			top.matched = top.matched || cond;
		} else if (trimmed === '#else') {
			const top = stack[stack.length - 1]!;
			top.active = top.parentActive && !top.matched;
			top.matched = true;
		} else if (trimmed === '#endif') {
			stack.pop();
		} else if (isActive()) {
			out.push(line);
		}
	}
	return out.join('\n');
}

describe('environment lighting weights', () => {
	it('patches vertex TBN bitangent parity for mirrored containers, instancing, and batching', () => {
		const material = applyEnvironmentLighting(new MeshStandardMaterial());
		const shader = {
			uniforms: {},
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
		};

		try {
			material.onBeforeCompile(shader as never, {} as WebGLRenderer);
			expect(shader.vertexShader).not.toContain('#include <normal_vertex>');
			expect(shader.vertexShader).toContain('float editorTangentParity = sign( determinant( mat3( modelViewMatrix ) ) );');
			expect(shader.vertexShader).toContain('editorTangentParity *= sign( determinant( mat3( instanceMatrix ) ) );');
			expect(shader.vertexShader).toContain('#ifdef USE_BATCHING');
			expect(shader.vertexShader).toContain('editorTangentParity *= sign( determinant( mat3( batchingMatrix ) ) );');
			expect(shader.vertexShader).toContain(
				'vBitangent = normalize( cross( vNormal, vTangent ) * ( tangent.w * editorTangentParity ) );',
			);
			expect(shader.vertexShader).not.toContain('vBitangent = normalize( cross( vNormal, vTangent ) * tangent.w );');
		} finally {
			material.dispose();
		}
	});

	it('uses UE5 off-specular peak, single-tap ground bounce, smooth probe blend, horizon occlusion, and diffuse energy conservation', () => {
		const material = applyEnvironmentLighting(new MeshStandardMaterial());
		const shader = {
			uniforms: {},
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
		};

		try {
			material.onBeforeCompile(shader as never, {} as WebGLRenderer);
			const fragment = shader.fragmentShader;
			const irradiance = fragment.slice(fragment.indexOf('vec3 getIBLIrradiance'), fragment.indexOf('vec3 getIBLRadiance'));
			const radianceStart = fragment.indexOf('vec3 getIBLRadiance');
			const radianceFn = fragment.slice(
				radianceStart,
				fragment.indexOf('#ifdef USE_ANISOTROPY', radianceStart),
			);

			expect(irradiance.indexOf('if ( editorEnvironmentDiffuseWeight == 0.0 ) return vec3( 0.0 );')).toBeGreaterThan(0);
			expect(irradiance.indexOf('return vec3( 0.0 );')).toBeLessThan(irradiance.indexOf('textureCubeUV('));
			expect(irradiance).toContain('return PI * envMapColor.rgb * envMapIntensity * editorEnvironmentDiffuseWeight;');
			expect(irradiance).not.toContain('editorEnvironmentGround');

			// UE5 GetOffSpecularPeakReflectionDir replaces Three.js pow4(roughness)
			expect(radianceFn).toContain('float editorEnvRoughSq = roughness * roughness;');
			expect(radianceFn).toContain(
				'reflectVec = normalize( mix( normal, reflectVec, ( 1.0 - editorEnvRoughSq ) * ( sqrt( max( 1.0 - editorEnvRoughSq, 0.0 ) ) + editorEnvRoughSq ) ) );',
			);
			expect(radianceFn).not.toContain('pow4( roughness )');

			// Single textureCubeUV tap in getIBLRadiance with horizon-lifted ground bounce
			expect(radianceFn.match(/textureCubeUV\(/g)).toHaveLength(1);
			expect(radianceFn).toContain('textureCubeUV( envMap, envMapRotation * reflectVec, roughness )');
			expect(radianceFn).toContain('float groundWidth = max( 0.5 * roughness, 0.08 );');
			expect(radianceFn).toContain('float horizonLift = 1.0 + 0.65 * pow2( 1.0 - saturate( - reflectVec.z ) );');
			expect(radianceFn).toContain(
				'return envMapColor.rgb * envMapIntensity * editorEnvironmentSpecularTint + groundWeight * editorEnvironmentGround * horizonLift;',
			);
			expect(radianceFn).not.toContain('skyIrradianceOverPi');
			expect(radianceFn).not.toContain('localRadiance');

			// Smooth probe blend for dielectrics and rough metals (no normal-crushing editorHorizon, no 0.15 cliff)
			expect(fragment).not.toContain('editorHorizon');
			expect(fragment).toContain('vec3 probeRadiance = max( getLightProbeIrradiance( lightProbe, editorPeakView ), vec3( 0.0 ) ) * RECIPROCAL_PI;');
			expect(fragment).toContain('smoothstep( 0.04, 0.28, material.roughness )');
			expect(fragment).toContain('0.78 * ( 1.0 - smoothstep( 0.02, 0.40 + 0.35 * material.roughness, editorWorldReflect.z ) )');
			expect(fragment).toContain('float metalProbe = 0.45 * smoothstep( 0.15, 0.50, material.roughness );');
			expect(fragment).toContain('radiance = mix( radiance, probeRadiance, mix( dielectricProbe, metalProbe, material.metalness ) );');
			expect(fragment).not.toContain('material.roughness > 0.15');
			expect(fragment).toContain('float editorSceneAO = mix( 0.72 - 0.18 * material.roughness, 1.0, material.metalness );');
			expect(fragment).toContain('radiance *= editorSpecOcc;');

			// Indirect diffuse energy conservation after lights_fragment_end
			expect(fragment).toContain('if ( editorEnvironmentDiffuseWeight == 0.0 && material.metalness < 1.0 ) {');
			expect(fragment).toContain('vec3 editorDielectricF0 = min( material.specularColor, vec3( 0.08 ) );');
			expect(fragment).toContain('reflectedLight.indirectDiffuse *= 1.0 - saturate( editorDielectricBrdf * editorSpecOcc ) * ( 1.0 - material.metalness );');

			// Scoping safety: editorSpecOcc is only referenced when USE_ENVMAP + ENVMAP_TYPE_CUBE_UV are defined
			const expanded = expandChunks(fragment);
			const withEnv = preprocessBranch(
				expanded,
				new Set(['STANDARD', 'USE_ENVMAP', 'ENVMAP_TYPE_CUBE_UV', 'USE_LIGHT_PROBES', 'RE_IndirectDiffuse', 'RE_IndirectSpecular']),
			);
			expect(withEnv).toContain('float editorSpecOcc = 1.0;');
			expect(withEnv).toContain('editorDielectricBrdf * editorSpecOcc');
			expect(withEnv.indexOf('float editorSpecOcc = 1.0;')).toBeLessThan(withEnv.indexOf('editorDielectricBrdf * editorSpecOcc'));

			// Metal-only IBL (performance/economy) retains metalProbe and editorSpecOcc for metals while skipping dielectric branches
			const metalOnlyEnv = preprocessBranch(
				expanded,
				new Set(['STANDARD', 'USE_ENVMAP', 'ENVMAP_TYPE_CUBE_UV', 'USE_LIGHT_PROBES', 'RE_IndirectDiffuse', 'RE_IndirectSpecular', 'EDITOR_METAL_ONLY_IBL']),
			);
			expect(metalOnlyEnv).toContain('if ( material.metalness > 0.01 )');
			expect(metalOnlyEnv).toContain('float metalProbe = 0.45 * smoothstep( 0.15, 0.50, material.roughness );');
			expect(metalOnlyEnv).toContain('radiance *= editorSpecOcc;');
			expect(metalOnlyEnv).not.toContain('editorDielectricBrdf');

			const withoutEnv = preprocessBranch(
				expanded,
				new Set(['STANDARD', 'USE_LIGHT_PROBES', 'RE_IndirectDiffuse', 'RE_IndirectSpecular']),
			);
			expect(withoutEnv).not.toContain('editorSpecOcc');
			expect(withoutEnv).not.toContain('editorDielectricBrdf');
		} finally {
			material.dispose();
		}
	});

	it('keeps probe blend and indirect diffuse conservation opaque-only on transparent materials', () => {
		const material = applyEnvironmentLighting(new MeshStandardMaterial({ transparent: true }));
		const shader = {
			uniforms: {},
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
		};

		try {
			material.onBeforeCompile(shader as never, {} as WebGLRenderer);
			expect(shader.fragmentShader).not.toContain('editorHorizon');
			expect(shader.fragmentShader).not.toContain('probeRadiance');
			expect(shader.fragmentShader).not.toContain('editorDielectricBrdf');
		} finally {
			material.dispose();
		}
	});

	it.each([false, true])('updates shared draw uniforms without rebuilding the shader (SLW=%s)', (water) => {
		const renderer = {} as WebGLRenderer;
		const material = new MeshStandardMaterial();
		if (water) material.userData.water = { family: 'single-layer-water' };
		const sourceCompile = vi.fn();
		material.onBeforeCompile = sourceCompile;
		material.customProgramCacheKey = () => 'source';
		applyEnvironmentLighting(material);
		const compile = material.onBeforeCompile;
		const key = material.customProgramCacheKey();
		const shader = {
			uniforms: {} as Record<string, { value: unknown }>,
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
		};

		try {
			setEnvironmentDiffuseWeight(renderer, 0);
			material.onBeforeCompile(shader as never, renderer);
			expect(shader.uniforms.editorEnvironmentDiffuseWeight!.value).toBe(0);
			setEnvironmentDiffuseWeight(renderer, 0.6);
			setEnvironmentReflection(renderer, [1, 2, 3], [4, 5, 6], [1, 1, 1], [0.1, 0.2, 0.3]);
			expect(shader.uniforms.editorEnvironmentDiffuseWeight!.value).toBe(0.6);
			expect(shader.uniforms.editorEnvironmentSpecularTint!.value).toMatchObject(
				water ? { r: 4, g: 5, b: 6 } : { r: 1, g: 2, b: 3 },
			);
			const ground = shader.uniforms.editorEnvironmentGround;
			if (water) {
				expect(ground).toBeUndefined();
				expect(shader.fragmentShader).not.toContain('editorEnvironmentGround');
				expect(shader.fragmentShader).not.toContain('editorHorizon');
				expect(shader.fragmentShader).not.toContain('editorDielectricBrdf');
				expect(key).toBe('source_environment_lighting_slw_v5');
			} else {
				expect(ground!.value).toMatchObject({ r: 0.1, g: 0.2, b: 0.3 });
				setEnvironmentReflection(renderer, [1, 1, 1], [1, 1, 1]);
				expect(ground!.value).toMatchObject({ r: 0, g: 0, b: 0 });
				expect(key).toBe('source_environment_lighting_general_v9');
			}
			expect(applyEnvironmentLighting(material)).toBe(material);
			expect(material.onBeforeCompile).toBe(compile);
			expect(material.customProgramCacheKey()).toBe(key);
			expect(sourceCompile).toHaveBeenCalledOnce();
		} finally {
			material.dispose();
		}
	});

	it('binds output tone-mapping uniforms onto non-standard materials once without mutating shaders', () => {
		const renderer = {} as WebGLRenderer;
		const material = new MeshBasicMaterial();
		const sourceCompile = vi.fn();
		material.onBeforeCompile = sourceCompile;
		const keyBefore = material.customProgramCacheKey();
		applyEnvironmentLighting(material);
		const compile = material.onBeforeCompile;
		expect(applyEnvironmentLighting(material)).toBe(material);
		expect(material.onBeforeCompile).toBe(compile);
		expect(material.customProgramCacheKey()).toBe(keyBefore);

		const shader = {
			uniforms: {} as Record<string, { value: unknown }>,
			vertexShader: ShaderLib.basic.vertexShader,
			fragmentShader: ShaderLib.basic.fragmentShader,
		};
		const film = { value: 1 };
		const gamma = { value: 2.2 };
		setOutputUniforms(renderer, { editorHomeFilm: film, editorHomeGamma: gamma });
		try {
			material.onBeforeCompile(shader as never, renderer);
			expect(sourceCompile).toHaveBeenCalledOnce();
			expect(shader.uniforms.editorHomeFilm).toBe(film);
			expect(shader.uniforms.editorHomeGamma).toBe(gamma);
			expect(shader.fragmentShader).toBe(ShaderLib.basic.fragmentShader);
		} finally {
			releaseOutputUniforms(renderer);
			material.dispose();
		}
	});
});
