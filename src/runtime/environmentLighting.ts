import { Color, MeshStandardMaterial, ShaderChunk, Vector2, Vector4, type Material, type Vector3, type WebGLRenderer } from 'three';
import { outputUniforms } from './lighting.js';

type RGB = readonly [number, number, number];

export interface EnvironmentReflectionState {
	general: { value: Color };
	probeTint: { value: Color };
	skyTint: { value: Color };
	specularTint: { value: Color };
	water: { value: Color };
	ground: { value: Color };
	diffuseWeight: { value: number };
	distanceMidColor: { value: Vector4 };
	distanceMidParams: { value: Vector2 };
	distanceFarColor: { value: Vector4 };
	distanceFarParams: { value: Vector2 };
}

const states = new WeakMap<WebGLRenderer, EnvironmentReflectionState>();
const configured = new WeakSet<Material>();

function uniforms(renderer: WebGLRenderer): EnvironmentReflectionState {
	let state = states.get(renderer);
	if (!state) {
		state = {
			general: { value: new Color(1, 1, 1) },
			probeTint: { value: new Color(1, 1, 1) },
			skyTint: { value: new Color(1, 1, 1) },
			specularTint: { value: new Color(1, 1, 1) },
			water: { value: new Color(1, 1, 1) },
			ground: { value: new Color(0, 0, 0) },
			diffuseWeight: { value: 1 },
			distanceMidColor: { value: new Vector4(1, 1, 1, 1) },
			distanceMidParams: { value: new Vector2(0, 8000) },
			distanceFarColor: { value: new Vector4(1, 1, 1, 1) },
			distanceFarParams: { value: new Vector2(0, 8000) },
		};
		states.set(renderer, state);
	}

	return state;
}

/** Internal helper for unlit materials to inspect live environment reflection state. */
export function getEnvironmentReflection(renderer: WebGLRenderer): EnvironmentReflectionState | null {
	return states.get(renderer) ?? null;
}

/** Compute a normalized linear environment tint for unlit materials (glass, small-prop water). */
export function sampleEnvironmentTint(
	renderer: WebGLRenderer,
	scene: { environmentIntensity?: number } | null | undefined,
	target: Vector3,
): Vector3 {
	const state = states.get(renderer);
	if (!state) return target.set(1, 1, 1);

	const ground = state.ground.value;
	const outdoor = ground.r > 0 || ground.g > 0 || ground.b > 0;
	const intensity =
		typeof scene?.environmentIntensity === 'number' && Number.isFinite(scene.environmentIntensity)
			? scene.environmentIntensity
			: 1;
	const scale = intensity / (outdoor ? 2.5 : 1);
	const sky = state.skyTint.value;
	return target.set(
		Math.min(Math.max(sky.r * scale, 0), 1.15),
		Math.min(Math.max(sky.g * scale, 0), 1.15),
		Math.min(Math.max(sky.b * scale, 0), 1.15),
	);
}

export function setEnvironmentReflection(
	renderer: WebGLRenderer,
	general: RGB,
	water: RGB,
	sky: RGB = [1, 1, 1],
	ground: RGB = [0, 0, 0],
): void {
	const state = uniforms(renderer);
	const outdoor = ground[0] > 0 || ground[1] > 0 || ground[2] > 0;
	// The outdoor HDRI (T_WorldBase_Midday) already bakes Midday blue sky color into its upper
	// hemisphere. Scale PMREM reflections by sky luminance outdoors instead of multiplying by blue
	// skyColor a second time, preventing double-blue tinting on metals, porcelain, and water.
	const skyLuma = 0.2126 * sky[0] + 0.7152 * sky[1] + 0.0722 * sky[2];
	const specR = outdoor ? skyLuma : sky[0];
	const specG = outdoor ? skyLuma : sky[1];
	const specB = outdoor ? skyLuma : sky[2];
	state.general.value.setRGB(general[0] * sky[0], general[1] * sky[1], general[2] * sky[2]);
	state.probeTint.value.setRGB(general[0], general[1], general[2]);
	state.skyTint.value.setRGB(sky[0], sky[1], sky[2]);
	state.specularTint.value.setRGB(specR, specG, specB);
	state.water.value.setRGB(water[0] * specR, water[1] * specG, water[2] * specB);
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

	const waterFamily = material.userData.water?.family;
	const singleLayerWater = waterFamily === 'single-layer-water';
	const translucentWater = waterFamily === 'translucent-water';
	const water = singleLayerWater || translucentWater;
	material.onBeforeCompile = function (shader, renderer) {
		compile.call(this, shader, renderer);
		const state = uniforms(renderer);
		const opaqueStandard = !water && !material.transparent;
		if (opaqueStandard) {
			shader.uniforms.editorDistanceMidColor = state.distanceMidColor;
			shader.uniforms.editorDistanceMidParams = state.distanceMidParams;
			shader.uniforms.editorDistanceFarColor = state.distanceFarColor;
			shader.uniforms.editorDistanceFarParams = state.distanceFarParams;
		}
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

		shader.uniforms.editorEnvironmentSpecularTint =
			state[singleLayerWater ? 'water' : translucentWater ? 'skyTint' : 'specularTint'];
		shader.uniforms.editorEnvironmentDiffuseWeight = state.diffuseWeight;
		if (!water) {
			shader.uniforms.editorEnvironmentGround = state.ground;
		}

		const offSpecularPeak = `float editorEnvRoughSq = roughness * roughness;
			reflectVec = normalize( mix( normal, reflectVec, ( 1.0 - editorEnvRoughSq ) * ( sqrt( max( 1.0 - editorEnvRoughSq, 0.0 ) ) + editorEnvRoughSq ) ) );`;
		const waterDesat = singleLayerWater ? '0.26' : '0.08';
		const radiance = `vec3 editorEnvRgb = envMapColor.rgb * envMapIntensity * editorEnvironmentSpecularTint;
			float editorEnvLuma = dot( editorEnvRgb, vec3( 0.2126, 0.7152, 0.0722 ) );
			return mix( editorEnvRgb, vec3( editorEnvLuma ), ${waterDesat} );`;
		const groundBounce = `
			vec3 editorEnvRgb = envMapColor.rgb * envMapIntensity * editorEnvironmentSpecularTint;
			if ( any( greaterThan( editorEnvironmentGround, vec3( 0.0 ) ) ) ) {
				// Soften T_WorldBase_Midday's cobalt zenith chroma toward neutral sky atmosphere
				// and restore Lumen's warm-neutral sunlit bounce energy on metals.
				float editorEnvLuma = dot( editorEnvRgb, vec3( 0.2126, 0.7152, 0.0722 ) );
				editorEnvRgb = mix( editorEnvRgb, vec3( editorEnvLuma ), mix( 0.45, 0.58, editorEnvMetalness ) );
				editorEnvRgb *= mix( vec3( 1.0 ), vec3( 1.52, 1.40, 1.12 ), editorEnvMetalness );
			}
			// Smooth the ground horizon over the approximate GGX lobe width.
			// Distant horizon reflections carry sunlit terrain and aerial haze, while
			// nadir (reflectVec.z -> -1) falls into the object's own ground shadow.
			float groundWidth = max( 0.5 * roughness, 0.08 );
			float groundWeight = 1.0 - smoothstep( - groundWidth, groundWidth, reflectVec.z );
			if ( groundWeight > 0.0 && any( greaterThan( editorEnvironmentGround, vec3( 0.0 ) ) ) ) {
				float horizonLift = 1.0 + 0.65 * pow2( 1.0 - saturate( - reflectVec.z ) );
				float editorGroundLuma = dot( editorEnvironmentGround, vec3( 0.2126, 0.7152, 0.0722 ) );
				vec3 editorBounceRgb = mix( editorEnvironmentGround, vec3( editorGroundLuma ) * vec3( 1.60, 1.42, 1.10 ), 0.72 * editorEnvMetalness );
				return editorEnvRgb + groundWeight * editorBounceRgb * horizonLift;
			}
			return editorEnvRgb;`;
		const aoMultiBounceHelper = `vec3 editorAOMultiBounce( const in vec3 baseColor, const in float ao ) {
	vec3 a = 2.0404 * baseColor - 0.3324;
	vec3 b = - 4.7951 * baseColor + 0.6417;
	vec3 c = 2.7552 * baseColor + 0.6903;
	return max( vec3( ao ), ( ( ao * a + b ) * ao + c ) * ao );
}
`;
		const distanceTintUniforms = opaqueStandard
			? 'uniform vec4 editorDistanceMidColor;\nuniform vec2 editorDistanceMidParams;\nuniform vec4 editorDistanceFarColor;\nuniform vec2 editorDistanceFarParams;\n'
			: '';
		let envPars = ShaderChunk.envmap_physical_pars_fragment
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
			);
		if (!water) {
			envPars = envPars.replace(
				'vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );',
				'float editorLookupRoughness = mix( max( roughness, 0.28 ), roughness, editorEnvMetalness );\n\t\t\tvec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, editorLookupRoughness );',
			);
		}
		shader.fragmentShader = shader.fragmentShader.replace(
			marker,
			'uniform vec3 editorEnvironmentSpecularTint;\nuniform float editorEnvironmentDiffuseWeight;\n' +
				(water
					? ''
					: '#define EDITOR_HAS_SKY_TINT\nuniform vec3 editorEnvironmentGround;\nfloat editorEnvMetalness = 0.0;\n') +
				distanceTintUniforms +
				aoMultiBounceHelper +
				envPars,
		);

		const physicalParsMarker = '#include <lights_physical_pars_fragment>';
		if (shader.fragmentShader.includes(physicalParsMarker)) {
			// UE5-X6 Shipping uses USE_ENERGY_CONSERVATION = 0 (single-scattering GGX + EnvironmentBRDF,
			// DiffuseWeight = 1.0, zero dfgLUT multiscatter taps). Guard with !EDITOR_METAL_ONLY_IBL so
			// shadingQuality's performance/economy lighting keeps precedence when active.
			const singleScatter = `${physicalParsMarker}
#ifndef EDITOR_METAL_ONLY_IBL
void editorDirectPhysical( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	#ifdef USE_CLEARCOAT
		float dotNLcc = saturate( dot( geometryClearcoatNormal, directLight.direction ) );
		vec3 ccIrradiance = dotNLcc * directLight.color;
		clearcoatSpecularDirect += ccIrradiance * BRDF_GGX_Clearcoat( directLight.direction, geometryViewDir, geometryClearcoatNormal, material );
	#endif
	#ifdef USE_SHEEN
		sheenSpecularDirect += irradiance * BRDF_Sheen( directLight.direction, geometryViewDir, geometryNormal, material.sheenColor, material.sheenRoughness );
		float sheenAlbedoV = IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness );
		float sheenAlbedoL = IBLSheenBRDF( geometryNormal, directLight.direction, material.sheenRoughness );
		float sheenEnergyComp = 1.0 - max3( material.sheenColor ) * max( sheenAlbedoV, sheenAlbedoL );
		irradiance *= sheenEnergyComp;
	#endif
	reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution );
}
void editorIndirectSpecularPhysical( const in vec3 radiance, const in vec3 irradiance, const in vec3 clearcoatRadiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	#ifdef USE_CLEARCOAT
		clearcoatSpecularIndirect += clearcoatRadiance * EnvironmentBRDF( geometryClearcoatNormal, geometryViewDir, material.clearcoatF0, material.clearcoatF90, material.clearcoatRoughness );
	#endif
	#ifdef USE_SHEEN
		sheenSpecularIndirect += irradiance * material.sheenColor * IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness ) * RECIPROCAL_PI;
	#endif
	vec3 f0 = material.specularColorBlended;
	#ifdef USE_IRIDESCENCE
		f0 = mix( f0, material.iridescenceF0, material.iridescence );
	#endif
	vec3 indirectSpecular = radiance * EnvironmentBRDF( geometryNormal, geometryViewDir, f0, material.specularF90, material.roughness );
	vec3 indirectDiffuse = irradiance * BRDF_Lambert( material.diffuseContribution );
	#ifdef USE_SHEEN
		float sheenAlbedo = IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness );
		float sheenEnergyComp = 1.0 - max3( material.sheenColor ) * sheenAlbedo;
		indirectSpecular *= sheenEnergyComp;
		indirectDiffuse *= sheenEnergyComp;
	#endif
	reflectedLight.indirectSpecular += indirectSpecular;
	reflectedLight.indirectDiffuse += indirectDiffuse;
}
#undef RE_Direct
#define RE_Direct editorDirectPhysical
#undef RE_IndirectSpecular
#define RE_IndirectSpecular editorIndirectSpecularPhysical
#endif`;
			shader.fragmentShader = shader.fragmentShader.replace(physicalParsMarker, singleScatter);
		}

		const physicalFragMarker = '#include <lights_physical_fragment>';
		if (!water && shader.fragmentShader.includes(physicalFragMarker)) {
			const distanceTint = opaqueStandard
				? `if ( any( notEqual( editorDistanceMidColor, vec4( 1.0 ) ) ) || any( notEqual( editorDistanceFarColor, vec4( 1.0 ) ) ) ) {
	float editorViewDepth = max( vViewPosition.z, 0.0 );
	float editorWMid = clamp( ( editorViewDepth - editorDistanceMidParams.x ) / max( editorDistanceMidParams.y, 1.0 ), 0.0, 1.0 );
	vec3 editorMidRgb = mix( vec3( 1.0 ), editorDistanceMidColor.rgb * editorDistanceMidColor.w, editorWMid ) * diffuseColor.rgb;
	float editorWFar = editorWMid * clamp( ( editorViewDepth - editorDistanceFarParams.x ) / max( editorDistanceFarParams.y, 1.0 ), 0.0, 1.0 );
	diffuseColor.rgb = mix( editorMidRgb, diffuseColor.rgb * editorDistanceFarColor.rgb * editorDistanceFarColor.w, editorWFar );
}
`
				: '';
			shader.fragmentShader = shader.fragmentShader.replace(
				physicalFragMarker,
				`${distanceTint}${physicalFragMarker}
material.specularF90 = min( material.specularF90, saturate( 50.0 * material.specularColorBlended.g ) );
editorEnvMetalness = material.metalness;`,
			);
		}

		const hasLightsMaps = shader.fragmentShader.includes('#include <lights_fragment_maps>');
		if (opaqueStandard && hasLightsMaps) {
			if (shader.fragmentShader.includes('#include <lights_fragment_begin>')) {
				shader.fragmentShader = shader.fragmentShader.replace(
					'#include <lights_fragment_begin>',
					`float editorDirectShadowVis = 1.0;\n${ShaderChunk.lights_fragment_begin}`,
				);
			} else if (shader.fragmentShader.includes('IncidentLight directLight;')) {
				shader.fragmentShader = shader.fragmentShader.replace(
					'IncidentLight directLight;',
					'float editorDirectShadowVis = 1.0;\nIncidentLight directLight;',
				);
			}

			const dirShadowMarker =
				'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;\n\t\t#endif';
			if (shader.fragmentShader.includes(dirShadowMarker)) {
				shader.fragmentShader = shader.fragmentShader.replace(
					dirShadowMarker,
					`${dirShadowMarker}
		#if UNROLLED_LOOP_INDEX == 0
		float editorSunFull = max3( directionalLights[ 0 ].color );
		if ( editorSunFull > 1e-4 ) editorDirectShadowVis = clamp( max3( directLight.color ) / editorSunFull, 0.0, 1.0 );
		#endif`,
				);
			}

			shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV) && defined(RE_IndirectSpecular) && !defined(EDITOR_METAL_ONLY_IBL)
if ( any( greaterThan( editorEnvironmentGround, vec3( 0.0 ) ) ) ) {
	float editorMatRoughSq = material.roughness * material.roughness;
	vec3 editorCompRad = radiance / ( 1.0 + 0.65 * max3( radiance ) );
	radiance = mix( editorCompRad, radiance, material.metalness );
	float editorDotNV = saturate( dot( geometryNormal, geometryViewDir ) );
	float editorSceneAO = mix( ( 0.76 - 0.16 * material.roughness ) * mix( 0.35, 1.0, editorDirectShadowVis ), 1.0, material.metalness );
	float editorSpecOcc = mix( saturate( pow( editorDotNV + editorSceneAO, editorMatRoughSq + 0.10 ) - 1.0 + editorSceneAO ), 1.0, material.metalness );
	radiance *= editorSpecOcc;
}
#endif`);
		}

		if (shader.fragmentShader.includes('#include <aomap_fragment>')) {
			shader.fragmentShader = shader.fragmentShader.replace('#include <aomap_fragment>', ShaderChunk.aomap_fragment);
		}
		if (shader.fragmentShader.includes('reflectedLight.indirectDiffuse *= ambientOcclusion;')) {
			shader.fragmentShader = shader.fragmentShader.replace(
				'reflectedLight.indirectDiffuse *= ambientOcclusion;',
				'reflectedLight.indirectDiffuse *= editorAOMultiBounce( diffuseColor.rgb, ambientOcclusion );',
			);
		}
	};
	material.customProgramCacheKey = () =>
		`${cacheKey}_environment_lighting_${singleLayerWater ? 'slw_v10' : translucentWater ? 'trans_water_v10' : 'general_v14'}`;
	return material;
}
