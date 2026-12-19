import { MeshPhysicalMaterial, MeshStandardMaterial, ShaderChunk, type Material } from 'three';

export type ShadingQuality = 'original' | 'performance' | 'economy';
export type ShadingFamily = 'standard' | 'foliage' | 'surface' | 'layered';

const configured = new WeakMap<Material, ShadingQuality>();

// Reuse Three's material inputs, Lambert, single-scattering GGX and environment BRDF.
// Colour, coverage and dye continue through the source material's shader.
// Economy foliage also opts out of its source's surface details and emission.
const lighting = /* glsl */ `
#include <bsdfs>
void editorDirectLight(const in IncidentLight directLight, const in vec3 geometryPosition,
  const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal,
  const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  vec3 irradiance = saturate(dot(geometryNormal, directLight.direction)) * directLight.color;
  reflectedLight.directDiffuse += irradiance * BRDF_Lambert(material.diffuseContribution);
  reflectedLight.directSpecular += irradiance * BRDF_GGX(
    directLight.direction, geometryViewDir, geometryNormal, material);
}
void editorIndirectLight(const in vec3 radiance, const in vec3 irradiance,
  const in vec3 clearcoatRadiance, const in vec3 geometryPosition, const in vec3 geometryNormal,
  const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal,
  const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert(material.diffuseContribution);
  if (material.metalness > 0.01)
    reflectedLight.indirectSpecular += material.metalness * radiance * EnvironmentBRDF(geometryNormal, geometryViewDir,
      material.specularColorBlended, material.specularF90, material.roughness);
  #ifdef USE_LIGHT_PROBES
  if (material.metalness < 0.99 && material.roughness < 0.92) {
    float editorRoughSq = material.roughness * material.roughness;
    vec3 editorShReflect = reflect(-geometryViewDir, geometryNormal);
    vec3 editorShPeak = normalize(mix(geometryNormal, editorShReflect,
      (1.0 - editorRoughSq) * (sqrt(max(1.0 - editorRoughSq, 0.0)) + editorRoughSq)));
    vec3 editorShRadiance = max(getLightProbeIrradiance(lightProbe, editorShPeak), vec3(0.0)) * RECIPROCAL_PI;
    #ifdef EDITOR_HAS_SKY_TINT
    editorShRadiance *= editorEnvironmentSpecularTint;
    #endif
    float editorShLuma = dot(editorShRadiance, vec3(0.2126, 0.7152, 0.0722));
    editorShRadiance = mix(editorShRadiance, vec3(editorShLuma), 0.45);
    editorShRadiance = editorShRadiance * (0.75 / (1.0 + 0.70 * max3(editorShRadiance)));
    float editorDotNV = saturate(dot(geometryNormal, geometryViewDir));
    float editorSceneAO = 0.74 - 0.14 * material.roughness;
    float editorSpecOcc = saturate(pow(editorDotNV + editorSceneAO, editorRoughSq + 0.10) - 1.0 + editorSceneAO);
    float editorRoughFade = 1.0 - smoothstep(0.72, 0.92, material.roughness);
    float editorDielectricWeight = (1.0 - material.metalness) * editorRoughFade * editorSpecOcc;
    reflectedLight.indirectSpecular += editorDielectricWeight * editorShRadiance * EnvironmentBRDF(
      geometryNormal, geometryViewDir, material.specularColorBlended, material.specularF90, material.roughness);
  }
  #endif
}
#undef RE_Direct
#define RE_Direct editorDirectLight
#undef RE_IndirectSpecular
#define RE_IndirectSpecular editorIndirectLight
`;

/** Apply once to a final, owned material, before GPU preparation.
 * The caller selects a supported shader family before Paper expands its chunks. */
export function applyShadingQuality<T extends Material>(
	material: T,
	quality: ShadingQuality,
	family: ShadingFamily,
): T {
	if (!(material instanceof MeshStandardMaterial) || material instanceof MeshPhysicalMaterial ||
		material.transparent || Boolean(material.userData.water) || Boolean(material.userData.jewel)) return material;
	const previous = configured.get(material);
	if (previous !== undefined) {
		if (previous !== quality) throw new Error('Recreate the material to change shading quality');
		return material;
	}
	configured.set(material, quality);
	if (quality === 'original') return material;

	const compile = material.onBeforeCompile;
	const key = material.customProgramCacheKey();
	const plainNormals = quality === 'economy' || family === 'foliage';
	material.onBeforeCompile = function (shader, renderer) {
		compile.call(this, shader, renderer);
		// Keep normalMap/tangent defines in the vertex stage: native layer
		// coordinates and colour blends may depend on those inputs.
		const defines = (plainNormals
			? '#undef USE_NORMALMAP_TANGENTSPACE\n#undef USE_NORMALMAP_OBJECTSPACE\n#undef USE_BUMPMAP\n'
			: '') + (quality === 'economy' ? '#define EDITOR_SUPER_PERFORMANCE\n' : '') +
			(quality === 'economy' && family === 'foliage' ? '#define EDITOR_SIMPLE_FOLIAGE\n' : '') +
			(quality === 'economy' && family === 'layered' ? '#define EDITOR_SIMPLE_LAYERS\n' : '');
		const maps = ShaderChunk.lights_fragment_maps.replace(
			'radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );',
			`if (material.metalness > 0.01) radiance += getIBLRadiance(geometryViewDir, geometryNormal, ${quality === 'economy' ? 'max(material.roughness, 0.35)' : 'material.roughness'});`,
		);
		shader.fragmentShader = '#define EDITOR_METAL_ONLY_IBL\n' + defines + shader.fragmentShader
			.replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${lighting}`)
			.replace('#include <lights_fragment_maps>', maps);
	};
	material.customProgramCacheKey = () => `${key}:shading-${quality}-${plainNormals ? 'flat' : 'normal'}-${family}-v10`;
	material.needsUpdate = true;
	return material;
}
