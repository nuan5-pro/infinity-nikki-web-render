import { DoubleSide, MeshStandardMaterial, Vector2, type Material } from 'three';

const configured = new WeakSet<Material>();

/** The producer declares canopy normals independently of the leaf card winding.
 * Native foliage shaders own this convention; this is for standard previews. */
export function applyFoliageNormals<T extends Material>(material: T): T {
	if (material.userData.render?.foliageNormals !== 'authored') return material;
	if (configured.has(material)) return material;
	if (!(material instanceof MeshStandardMaterial) || material.side !== DoubleSide || material.flatShading)
		throw new Error('[Furniture] Authored foliage normals require smooth double-sided PBR');
	configured.add(material);

	const rawAo = material.userData.render?.foliageAO;
	const aoRange =
		Array.isArray(rawAo) &&
		rawAo.length === 2 &&
		typeof rawAo[0] === 'number' &&
		typeof rawAo[1] === 'number' &&
		Number.isFinite(rawAo[0]) &&
		Number.isFinite(rawAo[1])
			? ([rawAo[0], rawAo[1]] as const)
			: null;

	const compile = material.onBeforeCompile;
	const key = material.customProgramCacheKey();
	material.onBeforeCompile = function (shader, renderer) {
		compile.call(this, shader, renderer);
		// Cancel Three's face sign after the complete TBN/normal-map evaluation.
		// This also preserves the authored vertex normal when normal maps are disabled.
		shader.fragmentShader = shader.fragmentShader.replace(
			'#include <normal_fragment_maps>',
			'#include <normal_fragment_maps>\nnormal *= faceDirection;',
		);
		if (aoRange) {
			shader.uniforms.foliageVertexAoRange = { value: new Vector2(aoRange[0], aoRange[1]) };
			shader.vertexShader = shader.vertexShader
				.replace('#include <common>', '#include <common>\nattribute float foliageAO;\nvarying float vFoliageVertexAO;')
				.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFoliageVertexAO = foliageAO;');
			shader.fragmentShader = shader.fragmentShader
				.replace('#include <common>', '#include <common>\nuniform vec2 foliageVertexAoRange;\nvarying float vFoliageVertexAO;')
				.replace(
					'#include <aomap_fragment>',
					`#include <aomap_fragment>
{
	float editorFoliageAO = clamp( mix( foliageVertexAoRange.x, foliageVertexAoRange.y, vFoliageVertexAO ), 0.0, 1.0 );
	vec3 editorFoliageAoA = 2.0404 * diffuseColor.rgb - 0.3324;
	vec3 editorFoliageAoB = - 4.7951 * diffuseColor.rgb + 0.6417;
	vec3 editorFoliageAoC = 2.7552 * diffuseColor.rgb + 0.6903;
	vec3 editorFoliageMultiBounce = max( vec3( editorFoliageAO ), ( ( editorFoliageAO * editorFoliageAoA + editorFoliageAoB ) * editorFoliageAO + editorFoliageAoC ) * editorFoliageAO );
	reflectedLight.indirectDiffuse *= editorFoliageMultiBounce;
	#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
	reflectedLight.indirectSpecular *= editorFoliageAO;
	#endif
}`,
				);
		}
	};
	material.customProgramCacheKey = () =>
		`${key}:authored-foliage-normals-v3:${aoRange ? 'vao' : 'plain'}`;
	return material;
}
