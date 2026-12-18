import { Color, MeshStandardMaterial, ShaderChunk, type Material, type WebGLRenderer } from 'three';
import { outputUniforms } from './lighting.js';

type RGB = readonly [number, number, number];

const states = new WeakMap<
	WebGLRenderer,
	{
		general: { value: Color };
		water: { value: Color };
		ground: { value: Color };
		diffuseWeight: { value: number };
	}
>();
const configured = new WeakSet<Material>();

function uniforms(renderer: WebGLRenderer) {
	let state = states.get(renderer);
	if (!state) {
		state = {
			general: { value: new Color(1, 1, 1) },
			water: { value: new Color(1, 1, 1) },
			ground: { value: new Color(0, 0, 0) },
			diffuseWeight: { value: 1 },
		};
		states.set(renderer, state);
	}

	return state;
}

export function setEnvironmentReflection(
	renderer: WebGLRenderer,
	general: RGB,
	water: RGB,
	sky: RGB = [1, 1, 1],
	ground: RGB = [0, 0, 0],
): void {
	const state = uniforms(renderer);
	state.general.value.setRGB(general[0] * sky[0], general[1] * sky[1], general[2] * sky[2]);
	state.water.value.setRGB(water[0] * sky[0], water[1] * sky[1], water[2] * sky[2]);
	state.ground.value.setRGB(ground[0], ground[1], ground[2]);
}

/** The light rig supplies outdoor diffuse fill. */
export function setEnvironmentDiffuseWeight(renderer: WebGLRenderer, weight: number): void {
	uniforms(renderer).diffuseWeight.value = weight;
}

/** Apply host tone-mapping uniforms and the source SLW/home environment lighting. */
export function applyEnvironmentLighting<T extends Material>(material: T): T {
	if (configured.has(material)) return material;

	configured.add(material);

	const compile = material.onBeforeCompile;
	// Capture the source program key before replacing its compile hook.
	const cacheKey = material.customProgramCacheKey();
	if (!(material instanceof MeshStandardMaterial)) {
		material.onBeforeCompile = function (shader, renderer) {
			compile.call(this, shader, renderer);
			Object.assign(shader.uniforms, outputUniforms(renderer));
		};
		material.customProgramCacheKey = () => cacheKey;
		return material;
	}

	const water = material.userData.water?.family === 'single-layer-water';
	material.onBeforeCompile = function (shader, renderer) {
		compile.call(this, shader, renderer);
		Object.assign(shader.uniforms, outputUniforms(renderer));

		const normalVertexMarker = '#include <normal_vertex>';
		if (shader.vertexShader.includes(normalVertexMarker)) {
			const parityBitangent = `float editorTangentParity = sign( determinant( mat3( modelViewMatrix ) ) );
		#ifdef USE_INSTANCING
			editorTangentParity *= sign( determinant( mat3( instanceMatrix ) ) );
		#endif
		#ifdef USE_BATCHING
			editorTangentParity *= sign( determinant( mat3( batchingMatrix ) ) );
		#endif
		vBitangent = normalize( cross( vNormal, vTangent ) * ( tangent.w * editorTangentParity ) );`;
			shader.vertexShader = shader.vertexShader.replace(
				normalVertexMarker,
				ShaderChunk.normal_vertex.replace(
					'vBitangent = normalize( cross( vNormal, vTangent ) * tangent.w );',
					parityBitangent,
				),
			);
		}

		const marker = '#include <envmap_physical_pars_fragment>';
		if (!shader.fragmentShader.includes(marker)) return;

		const state = uniforms(renderer);
		shader.uniforms.editorEnvironmentSpecularTint = state[water ? 'water' : 'general'];
		shader.uniforms.editorEnvironmentDiffuseWeight = state.diffuseWeight;
		if (!water) shader.uniforms.editorEnvironmentGround = state.ground;

		const offSpecularPeak = `float editorEnvRoughSq = roughness * roughness;
			reflectVec = normalize( mix( normal, reflectVec, ( 1.0 - editorEnvRoughSq ) * ( sqrt( max( 1.0 - editorEnvRoughSq, 0.0 ) ) + editorEnvRoughSq ) ) );`;
		const radiance = 'return envMapColor.rgb * envMapIntensity * editorEnvironmentSpecularTint;';
		const groundBounce = `
			// Smooth the ground horizon over the approximate GGX lobe width.
			// Distant horizon reflections carry sunlit terrain and aerial haze, while
			// nadir (reflectVec.z -> -1) falls into the object's own ground shadow.
			float groundWidth = max( 0.5 * roughness, 0.08 );
			float groundWeight = 1.0 - smoothstep( - groundWidth, groundWidth, reflectVec.z );
			if ( groundWeight > 0.0 && any( greaterThan( editorEnvironmentGround, vec3( 0.0 ) ) ) ) {
				float horizonLift = 1.0 + 0.65 * pow2( 1.0 - saturate( - reflectVec.z ) );
				return envMapColor.rgb * envMapIntensity * editorEnvironmentSpecularTint + groundWeight * editorEnvironmentGround * horizonLift;
			}
			${radiance}`;
		shader.fragmentShader = shader.fragmentShader.replace(
			marker,
			'uniform vec3 editorEnvironmentSpecularTint;\nuniform float editorEnvironmentDiffuseWeight;\n' +
				(water ? '' : 'uniform vec3 editorEnvironmentGround;\n') +
				ShaderChunk.envmap_physical_pars_fragment
					.replace(
						'vec3 getIBLIrradiance( const in vec3 normal ) {',
						'$&\n\n\t\tif ( editorEnvironmentDiffuseWeight == 0.0 ) return vec3( 0.0 );',
					)
					.replace(
						'return PI * envMapColor.rgb * envMapIntensity;',
						'return PI * envMapColor.rgb * envMapIntensity * editorEnvironmentDiffuseWeight;',
					)
					.replace(
						'reflectVec = normalize( mix( reflectVec, normal, pow4( roughness ) ) );',
						offSpecularPeak,
					)
					.replace(
						'return envMapColor.rgb * envMapIntensity;',
						water ? radiance : groundBounce,
					),
		);
		const hasLightsMaps = shader.fragmentShader.includes('#include <lights_fragment_maps>');
		if (!water && !material.transparent && hasLightsMaps) {
			shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV) && defined(RE_IndirectSpecular)
float editorSpecOcc = 1.0;
if ( any( greaterThan( editorEnvironmentGround, vec3( 0.0 ) ) ) ) {
	float editorMatRoughSq = material.roughness * material.roughness;
	#ifdef USE_LIGHT_PROBES
	vec3 editorReflectView = reflect( - geometryViewDir, geometryNormal );
	vec3 editorPeakView = normalize( mix( geometryNormal, editorReflectView, ( 1.0 - editorMatRoughSq ) * ( sqrt( max( 1.0 - editorMatRoughSq, 0.0 ) ) + editorMatRoughSq ) ) );
	vec3 probeRadiance = max( getLightProbeIrradiance( lightProbe, editorPeakView ), vec3( 0.0 ) ) * RECIPROCAL_PI;
	float metalProbe = 0.45 * smoothstep( 0.15, 0.50, material.roughness );
	#ifndef EDITOR_METAL_ONLY_IBL
	vec3 editorWorldReflect = inverseTransformDirection( editorPeakView, viewMatrix );
	float dielectricProbe = max(
		smoothstep( 0.04, 0.28, material.roughness ),
		0.78 * ( 1.0 - smoothstep( 0.02, 0.40 + 0.35 * material.roughness, editorWorldReflect.z ) )
	);
	radiance = mix( radiance, probeRadiance, mix( dielectricProbe, metalProbe, material.metalness ) );
	#else
	if ( material.metalness > 0.01 ) {
		radiance = mix( radiance, probeRadiance, metalProbe );
	}
	#endif
	#endif
	#ifndef EDITOR_METAL_ONLY_IBL
	if ( material.metalness < 1.0 ) {
	#else
	if ( material.metalness > 0.01 && material.metalness < 1.0 ) {
	#endif
		float editorDotNV = saturate( dot( geometryNormal, geometryViewDir ) );
		float editorSceneAO = mix( 0.72 - 0.18 * material.roughness, 1.0, material.metalness );
		editorSpecOcc = mix( saturate( pow( editorDotNV + editorSceneAO, editorMatRoughSq + 0.15 ) - 1.0 + editorSceneAO ), 1.0, material.metalness );
		radiance *= editorSpecOcc;
	}
}
#endif`);
		}
		if (!water && !material.transparent && hasLightsMaps && shader.fragmentShader.includes('#include <lights_fragment_end>')) {
			shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV) && defined(RE_IndirectDiffuse) && defined(RE_IndirectSpecular) && !defined(EDITOR_METAL_ONLY_IBL)
if ( editorEnvironmentDiffuseWeight == 0.0 && material.metalness < 1.0 ) {
	vec3 editorDielectricF0 = min( material.specularColor, vec3( 0.08 ) );
	float editorDielectricBrdf = EnvironmentBRDF( geometryNormal, geometryViewDir, editorDielectricF0, material.specularF90, material.roughness ).g;
	reflectedLight.indirectDiffuse *= 1.0 - saturate( editorDielectricBrdf * editorSpecOcc ) * ( 1.0 - material.metalness );
}
#endif`);
		}
	};
	material.customProgramCacheKey = () => `${cacheKey}_environment_lighting_${water ? 'slw_v5' : 'general_v9'}`;
	return material;
}
