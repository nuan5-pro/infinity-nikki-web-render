import { describe, expect, it, vi } from 'vitest';
import {
	MeshBasicMaterial,
	MeshStandardMaterial,
	ShaderChunk,
	ShaderLib,
	Vector2,
	Vector3,
	Vector4,
	type WebGLRenderer,
} from 'three';
import {
	applyEnvironmentLighting,
	getEnvironmentReflection,
	sampleEnvironmentTint,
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

	it('uses UE5 single-scattering PBR, micro-shadowing F90, Jimenez AOMultiBounce, Lumen specular, and DistanceTint', () => {
		const material = applyEnvironmentLighting(new MeshStandardMaterial());
		const shader = {
			uniforms: {} as Record<string, { value: unknown }>,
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

			// Single textureCubeUV tap with dielectric roughness floor, neutral zenith chroma softening,
			// and warm-neutral metal horizon-lifted ground bounce
			expect(radianceFn.match(/textureCubeUV\(/g)).toHaveLength(1);
			expect(radianceFn).toContain('float editorLookupRoughness = mix( max( roughness, 0.28 ), roughness, editorEnvMetalness );');
			expect(radianceFn).toContain('textureCubeUV( envMap, envMapRotation * reflectVec, editorLookupRoughness )');
			expect(radianceFn).toContain('vec3 editorEnvRgb = envMapColor.rgb * envMapIntensity * editorEnvironmentSpecularTint;');
			expect(radianceFn).toContain('editorEnvRgb = mix( editorEnvRgb, vec3( editorEnvLuma ), mix( 0.45, 0.58, editorEnvMetalness ) );');
			expect(radianceFn).toContain('editorEnvRgb *= mix( vec3( 1.0 ), vec3( 1.52, 1.40, 1.12 ), editorEnvMetalness );');
			expect(radianceFn).toContain('float groundWidth = max( 0.5 * roughness, 0.08 );');
			expect(radianceFn).toContain('float horizonLift = 1.0 + 0.65 * pow2( 1.0 - saturate( - reflectVec.z ) );');
			expect(radianceFn).toContain(
				'vec3 editorBounceRgb = mix( editorEnvironmentGround, vec3( editorGroundLuma ) * vec3( 1.60, 1.42, 1.10 ), 0.72 * editorEnvMetalness );',
			);
			expect(radianceFn).toContain('return editorEnvRgb + groundWeight * editorBounceRgb * horizonLift;');
			expect(radianceFn).not.toContain('skyIrradianceOverPi');
			expect(radianceFn).not.toContain('localRadiance');

			// UE5-X6 Shipping single-scattering PBR (USE_ENERGY_CONSERVATION = 0)
			expect(fragment).toContain('void editorDirectPhysical(');
			expect(fragment).toContain('reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );');
			expect(fragment).toContain('void editorIndirectSpecularPhysical(');
			expect(fragment).toContain('vec3 indirectSpecular = radiance * EnvironmentBRDF( geometryNormal, geometryViewDir, f0, material.specularF90, material.roughness );');
			expect(fragment).toContain('vec3 indirectDiffuse = irradiance * BRDF_Lambert( material.diffuseContribution );');
			expect(fragment).toContain('#define RE_Direct editorDirectPhysical');
			expect(fragment).toContain('#define RE_IndirectSpecular editorIndirectSpecularPhysical');
			expect(fragment).not.toContain('editorDielectricBrdf');

			// Universal micro-shadowing F90 & Jimenez AOMultiBounce
			expect(fragment).toContain('material.specularF90 = min( material.specularF90, saturate( 50.0 * material.specularColorBlended.g ) );');
			expect(fragment).toContain('editorEnvMetalness = material.metalness;');
			expect(fragment).toContain('vec3 editorAOMultiBounce( const in vec3 baseColor, const in float ao )');
			expect(fragment).toContain('reflectedLight.indirectDiffuse *= editorAOMultiBounce( diffuseColor.rgb, ambientOcclusion );');
			expect(fragment).not.toContain('reflectedLight.indirectDiffuse *= ambientOcclusion;');

			// Lumen-consistent reflection: no lightProbe bleed, neutral shoulder compression, shadow-aware SpecularOcclusion
			expect(fragment).toContain('#define EDITOR_HAS_SKY_TINT');
			expect(fragment).not.toContain('probeRadiance');
			expect(fragment).not.toContain('editorEnvironmentProbeTint');
			expect(fragment).toContain('float editorDirectShadowVis = 1.0;');
			expect(fragment).toContain('#if UNROLLED_LOOP_INDEX == 0');
			expect(fragment).not.toContain('if ( i == 0 )');
			expect(fragment).toContain('float editorSunFull = max3( directionalLights[ 0 ].color );');
			expect(fragment).toContain('vec3 editorCompRad = radiance / ( 1.0 + 0.65 * max3( radiance ) );');
			expect(fragment).toContain('radiance = mix( editorCompRad, radiance, material.metalness );');
			expect(fragment).toContain(
				'float editorSceneAO = mix( ( 0.76 - 0.16 * material.roughness ) * mix( 0.35, 1.0, editorDirectShadowVis ), 1.0, material.metalness );',
			);
			expect(fragment).toContain(
				'float editorSpecOcc = mix( saturate( pow( editorDotNV + editorSceneAO, editorMatRoughSq + 0.10 ) - 1.0 + editorSceneAO ), 1.0, material.metalness );',
			);
			expect(fragment).toContain('radiance *= editorSpecOcc;');

			// UE5 BasePass MiddleDistanceTint & FarDistanceTint before lights_physical_fragment
			expect(fragment).toContain('uniform vec4 editorDistanceMidColor;');
			expect(fragment).toContain('uniform vec2 editorDistanceMidParams;');
			expect(fragment).toContain('uniform vec4 editorDistanceFarColor;');
			expect(fragment).toContain('uniform vec2 editorDistanceFarParams;');
			expect(fragment.indexOf('float editorViewDepth = max( vViewPosition.z, 0.0 );')).toBeLessThan(
				fragment.indexOf('#include <lights_physical_fragment>'),
			);
			expect(fragment.indexOf('material.specularF90 = min(')).toBeGreaterThan(
				fragment.indexOf('#include <lights_physical_fragment>'),
			);

			// Preprocessing verification: original uses UE5 single-scattering & Lumen shoulder, metal-only skips dielectric shoulder
			const expanded = expandChunks(fragment);
			const withEnv = preprocessBranch(
				expanded,
				new Set(['STANDARD', 'USE_ENVMAP', 'ENVMAP_TYPE_CUBE_UV', 'USE_LIGHT_PROBES', 'RE_IndirectDiffuse', 'RE_IndirectSpecular']),
			);
			expect(withEnv).toContain('void editorDirectPhysical(');
			expect(withEnv).toContain('vec3 editorCompRad = radiance / ( 1.0 + 0.65 * max3( radiance ) );');

			const metalOnlyEnv = preprocessBranch(
				expanded,
				new Set(['STANDARD', 'USE_ENVMAP', 'ENVMAP_TYPE_CUBE_UV', 'USE_LIGHT_PROBES', 'RE_IndirectDiffuse', 'RE_IndirectSpecular', 'EDITOR_METAL_ONLY_IBL']),
			);
			expect(metalOnlyEnv).not.toContain('void editorDirectPhysical(');
			expect(metalOnlyEnv).not.toContain('vec3 editorCompRad =');

			const withoutEnv = preprocessBranch(
				expanded,
				new Set(['STANDARD', 'USE_LIGHT_PROBES', 'RE_IndirectDiffuse', 'RE_IndirectSpecular']),
			);
			expect(withoutEnv).not.toContain('editorSpecOcc');
			expect(withoutEnv).not.toContain('editorCompRad');
		} finally {
			material.dispose();
		}
	});

	it('keeps Lumen shoulder, shadow tracking, and DistanceTint opaque-only on transparent materials', () => {
		const material = applyEnvironmentLighting(new MeshStandardMaterial({ transparent: true }));
		const shader = {
			uniforms: {} as Record<string, { value: unknown }>,
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
		};

		try {
			material.onBeforeCompile(shader as never, {} as WebGLRenderer);
			expect(shader.fragmentShader).not.toContain('editorCompRad');
			expect(shader.fragmentShader).not.toContain('editorDirectShadowVis');
			expect(shader.fragmentShader).not.toContain('editorDistanceMidColor');
			expect(shader.uniforms.editorDistanceMidColor).toBeUndefined();
			expect(shader.fragmentShader).toContain('material.specularF90 = min( material.specularF90, saturate( 50.0 * material.specularColorBlended.g ) );');
		} finally {
			material.dispose();
		}
	});

	it('lets outputUniforms override default DistanceTint uniforms per renderer', () => {
		const renderer = {} as WebGLRenderer;
		const material = applyEnvironmentLighting(new MeshStandardMaterial());
		const customMidColor = { value: new Vector4(0.9, 0.95, 1.05, 1.0) };
		const customMidParams = { value: new Vector2(1200, 6000) };
		const customFarColor = { value: new Vector4(0.8, 0.9, 1.1, 1.0) };
		const customFarParams = { value: new Vector2(4000, 12000) };
		const shader = {
			uniforms: {} as Record<string, { value: unknown }>,
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
		};
		try {
			// Default fallback values when outputUniforms does not specify DistanceTint
			material.onBeforeCompile(shader as never, renderer);
			expect((shader.uniforms.editorDistanceMidColor!.value as Vector4).toArray()).toEqual([1, 1, 1, 1]);
			expect((shader.uniforms.editorDistanceMidParams!.value as Vector2).toArray()).toEqual([0, 8000]);
			expect((shader.uniforms.editorDistanceFarColor!.value as Vector4).toArray()).toEqual([1, 1, 1, 1]);
			expect((shader.uniforms.editorDistanceFarParams!.value as Vector2).toArray()).toEqual([0, 8000]);

			// Host outputUniforms overrides take precedence
			setOutputUniforms(renderer, {
				editorDistanceMidColor: customMidColor,
				editorDistanceMidParams: customMidParams,
				editorDistanceFarColor: customFarColor,
				editorDistanceFarParams: customFarParams,
			});
			const overridden = {
				uniforms: {} as Record<string, { value: unknown }>,
				vertexShader: ShaderLib.standard.vertexShader,
				fragmentShader: ShaderLib.standard.fragmentShader,
			};
			material.onBeforeCompile(overridden as never, renderer);
			expect(overridden.uniforms.editorDistanceMidColor).toBe(customMidColor);
			expect(overridden.uniforms.editorDistanceMidParams).toBe(customMidParams);
			expect(overridden.uniforms.editorDistanceFarColor).toBe(customFarColor);
			expect(overridden.uniforms.editorDistanceFarParams).toBe(customFarParams);
		} finally {
			releaseOutputUniforms(renderer);
			material.dispose();
		}
	});

	it.each([null, 'single-layer-water', 'translucent-water'] as const)(
		'updates shared draw uniforms without rebuilding the shader (waterFamily=%s)',
		(waterFamily) => {
			const water = waterFamily !== null;
			const renderer = {} as WebGLRenderer;
			const material = new MeshStandardMaterial();
			if (waterFamily) material.userData.water = { family: waterFamily };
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
				setEnvironmentReflection(renderer, [0.3, 0.21, 0.18], [4, 5, 6], [0.5, 1, 2], [0.1, 0.2, 0.3]);
				const skyLuma = 0.2126 * 0.5 + 0.7152 * 1 + 0.0722 * 2;
				expect(shader.uniforms.editorEnvironmentDiffuseWeight!.value).toBe(0.6);
				const specTint = shader.uniforms.editorEnvironmentSpecularTint!.value as { r: number; g: number; b: number };
				if (waterFamily === 'single-layer-water') {
					expect(specTint.r).toBeCloseTo(4 * skyLuma, 5);
					expect(specTint.g).toBeCloseTo(5 * skyLuma, 5);
					expect(specTint.b).toBeCloseTo(6 * skyLuma, 5);
				} else if (waterFamily === 'translucent-water') {
					expect(specTint.r).toBeCloseTo(0.5, 5);
					expect(specTint.g).toBeCloseTo(1, 5);
					expect(specTint.b).toBeCloseTo(2, 5);
				} else {
					expect(specTint.r).toBeCloseTo(skyLuma, 5);
					expect(specTint.g).toBeCloseTo(skyLuma, 5);
					expect(specTint.b).toBeCloseTo(skyLuma, 5);
				}
				const ground = shader.uniforms.editorEnvironmentGround;
				if (water) {
					expect(ground).toBeUndefined();
					expect(shader.fragmentShader).not.toContain('editorEnvironmentGround');
					expect(shader.fragmentShader).not.toContain('editorLookupRoughness');
					expect(shader.fragmentShader).not.toContain('editorCompRad');
					expect(shader.fragmentShader).not.toContain('editorDistanceMidColor');
					if (waterFamily === 'single-layer-water') {
						expect(shader.fragmentShader).toContain('return mix( editorEnvRgb, vec3( editorEnvLuma ), 0.26 );');
						expect(key).toBe('source_environment_lighting_slw_v10');
					} else {
						expect(shader.fragmentShader).toContain('return mix( editorEnvRgb, vec3( editorEnvLuma ), 0.08 );');
						expect(key).toBe('source_environment_lighting_trans_water_v10');
					}
				} else {
					expect(ground!.value).toMatchObject({ r: 0.1, g: 0.2, b: 0.3 });
					setEnvironmentReflection(renderer, [1, 1, 1], [1, 1, 1], [0.5, 1, 2]);
					expect(ground!.value).toMatchObject({ r: 0, g: 0, b: 0 });
					// Studio (zero ground) preserves full RGB sky on specularTint
					expect(specTint).toMatchObject({ r: 0.5, g: 1, b: 2 });
					expect(key).toBe('source_environment_lighting_general_v14');
				}
				expect(applyEnvironmentLighting(material)).toBe(material);
				expect(material.onBeforeCompile).toBe(compile);
				expect(material.customProgramCacheKey()).toBe(key);
				expect(sourceCompile).toHaveBeenCalledOnce();
			} finally {
				material.dispose();
			}
		},
	);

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

	it('exposes live reflection state and normalized unlit tint for day, night, studio, and unbound renderers', () => {
		const renderer = {} as WebGLRenderer;
		const out = new Vector3();

		expect(getEnvironmentReflection(renderer)).toBeNull();
		sampleEnvironmentTint(renderer, { environmentIntensity: 3 }, out);
		expect(out.toArray()).toEqual([1, 1, 1]);

		// Outdoor midday: general [0.3, 0.21, 0.18], sky [0.7, 0.775, 1.0], environmentIntensity 2.46
		// sampleEnvironmentTint reads skyTint alone so unlit daytime glass is not darkened by general.
		setEnvironmentReflection(renderer, [0.3, 0.21, 0.18], [0.162, 0.171, 0.205], [0.7, 0.775, 1], [0.2, 0.2, 0.2]);
		const live = getEnvironmentReflection(renderer)!;
		expect(live.general.value.r).toBeCloseTo(0.21, 5);
		expect(live.general.value.g).toBeCloseTo(0.16275, 5);
		expect(live.general.value.b).toBeCloseTo(0.18, 5);
		expect(live.probeTint.value).toMatchObject({ r: 0.3, g: 0.21, b: 0.18 });
		expect(live.skyTint.value).toMatchObject({ r: 0.7, g: 0.775, b: 1 });
		const middaySkyLuma = 0.2126 * 0.7 + 0.7152 * 0.775 + 0.0722 * 1;
		expect(live.specularTint.value.r).toBeCloseTo(middaySkyLuma, 5);
		expect(live.specularTint.value.g).toBeCloseTo(middaySkyLuma, 5);
		expect(live.specularTint.value.b).toBeCloseTo(middaySkyLuma, 5);
		sampleEnvironmentTint(renderer, { environmentIntensity: 2.46 }, out);
		expect(out.x).toBeCloseTo(0.7 * (2.46 / 2.5), 5);
		expect(out.y).toBeCloseTo(0.775 * (2.46 / 2.5), 5);
		expect(out.z).toBeCloseTo(1 * (2.46 / 2.5), 5);

		// Outdoor midnight: [0.066, 0.071, 0.09], environmentIntensity 2.0
		setEnvironmentReflection(renderer, [0.3, 0.21, 0.18], [0.162, 0.171, 0.205], [0.066, 0.071, 0.09], [0.02, 0.02, 0.02]);
		sampleEnvironmentTint(renderer, { environmentIntensity: 2 }, out);
		expect(out.x).toBeCloseTo(0.0528, 4);
		expect(out.y).toBeCloseTo(0.0568, 4);
		expect(out.z).toBeCloseTo(0.072, 4);

		// Studio mode: zero ground bounce keeps identity tint
		setEnvironmentReflection(renderer, [1, 1, 1], [1, 1, 1], [1, 1, 1], [0, 0, 0]);
		sampleEnvironmentTint(renderer, { environmentIntensity: 1 }, out);
		expect(out.toArray()).toEqual([1, 1, 1]);
	});
});
