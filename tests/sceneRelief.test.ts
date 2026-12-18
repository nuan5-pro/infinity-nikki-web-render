import { MeshStandardMaterial, ShaderLib, Texture, UniformsUtils, type WebGLRenderer } from 'three';
import { expect, it } from 'vitest';
import { installPaperMaterial } from '../src/furniture/paperMaterial.js';
import { createSceneMaterial, readFurnitureScene, type FurnitureScene } from '../src/materials/sceneShader.js';

const studio: FurnitureScene = {
	family: 'scene-single-layer', version: 1,
	color: [0.500325, 0.506427, 0.552083], roughness: [0, 0.2], metalness: [0.3, 1], ao: [1, 1],
	normalIntensity: 0.2, specular: 0.2, textureSRGB: [true, false, false, false], textureMipmaps: [true, true, true, false],
	emissiveSource: '', emissive: [0, 0, 0],
	relief: {
		height: 0.5, reflectionDark: [0, 0, 0], reflection: [0.432292, 0.452742, 0.5],
		matcap: [1, 1], sparkleColor: [0.0051179, 0.0153536, 0.0359375],
		sparkleTile: [100, 200, 0, 0.42], sparkleShape: [20, 0, 0.7, 0], sparkleSpec: [0.2, 8, 1],
		detailStrength: 1, detailMix: 1,
	},
};
const fireplace: FurnitureScene = {
	...studio, color: [1.2, 1.2, 1.2], emissiveSource: 'D', emissive: [0.5, 0.5, 0.5],
	relief: { ...studio.relief!, paletteWidth: 2, patternNormal: 3, patternTint: 1 },
};

function compile(material: MeshStandardMaterial) {
	const shader = {
		vertexShader: ShaderLib.standard.vertexShader,
		fragmentShader: ShaderLib.standard.fragmentShader,
		uniforms: UniformsUtils.clone(ShaderLib.standard.uniforms),
	};
	material.onBeforeCompile(shader, {} as WebGLRenderer);
	return shader;
}

it('binds both audited opaque Scene permutations in one pass with source RG height and gloss', () => {
	const texture = new Texture();
	const source = new MeshStandardMaterial();
	const studioSlots = { B: texture, C: texture, S: texture };
	const fireplaceSlots = { ...studioSlots, D1: texture, N2: texture, M: texture };
	const studioMaterial = createSceneMaterial(studio, texture, texture, texture, source, null, null, studioSlots);
	const fireplaceMaterial = createSceneMaterial(fireplace, texture, texture, texture, source, null, null, fireplaceSlots);

	expect(studioMaterial.transparent).toBe(false);
	expect(fireplaceMaterial.alphaTest).toBe(0);
	expect(fireplaceMaterial.depthWrite).toBe(true);
	expect(fireplaceMaterial.forceSinglePass).toBe(true);
	expect(fireplaceMaterial.customProgramCacheKey()).not.toBe(studioMaterial.customProgramCacheKey());

	const studioShader = compile(studioMaterial);
	const fireplaceShader = compile(fireplaceMaterial);
	expect(studioShader.fragmentShader).toContain('texture2D(sceneHeightMap, uv).rg');
	expect(studioShader.fragmentShader).toContain('vec2(dot(view, normalize(basis[0])), dot(view, normalize(basis[1]))) * sceneReliefSigns');
	expect(studioShader.fragmentShader).toContain('1.0 - mix(sceneRoughness.x, sceneRoughness.y, sceneOrm.g)');
	expect(studioShader.fragmentShader).not.toContain('scenePatternMap');
	expect(fireplaceShader.fragmentShader).toContain('scenePatternSample.a');
	expect(fireplaceShader.fragmentShader).toContain('texture2D(scenePaletteMap, uv).rgb');
	expect(fireplaceShader.fragmentShader).toContain('sceneDiffuse.rgb * sceneDiffuse.a * sceneEmissive');
	expect(fireplaceShader.fragmentShader.match(/mat3 tbn = getTangentFrame/g)).toHaveLength(1);
	expect(fireplaceShader.uniforms.scenePaletteMap!.value).toBe(texture);
	expect(fireplaceShader.uniforms.sceneHeight!.value).toBe(0.5);
});

it('rejects masked relief or missing active native resources', () => {
	const texture = new Texture();
	expect(readFurnitureScene(studio)).toBe(studio);
	expect(readFurnitureScene(fireplace)).toBe(fireplace);
	expect(readFurnitureScene({ ...fireplace, coverage: 'diffuse-alpha', cutoff: 0.3333 })).toBeNull();
	expect(readFurnitureScene({ ...fireplace, relief: { ...fireplace.relief, patternTint: undefined } })).toBeNull();
	expect(() => createSceneMaterial(fireplace, texture, texture, texture, new MeshStandardMaterial(), null, null, {
		B: texture, S: texture, C: texture, D1: texture, N2: texture,
	})).toThrow('native M texture');
});

it('reads the low PaperCustomData byte on the 2D relief palette', () => {
	const t = new Texture();
	const material = createSceneMaterial(fireplace, t, t, t, new MeshStandardMaterial(), null, null, {
		B: t, C: t, S: t, D1: t, N2: t, M: t,
	});
	installPaperMaterial(material);
	const shader = compile(material);

	expect(shader.fragmentShader).toContain('float(nuanPaperCustomData & 255u)');
	expect(shader.fragmentShader).toContain('sampler2D scenePatternMap, scenePatternNormalMap, scenePaletteMap');
	expect(shader.fragmentShader).not.toContain('uniform float scenePaletteRaw;');
});

it('samples the Studio optics bump and real panorama; diffuse alpha is not opacity', () => {
	const t = new Texture();
	const source = new MeshStandardMaterial({ alphaTest: 0.3333 });
	const optics: FurnitureScene = {
		...studio, relief: undefined,
		optics: {
			edge: [1.79, 1.58, 2, 33], refraction: [0.49, 0.45, 0.5, 1], reflection: [2, 2, 2, 2],
			strip: [1, 1, 1, 20], bumpColor: [12.1875, 12.20526, 15], bumpChannel: [0.4, 0.7, 0],
			bump: [0.2, 0.3, -0.5], cubeScale: 1, emission: 1.2,
		},
	};
	expect(readFurnitureScene(optics)).toBe(optics);
	expect(() => createSceneMaterial(optics, t, t, t, source)).toThrow('native panorama');
	const material = createSceneMaterial(optics, t, t, t, source, null, null, { S: t });
	expect(material.alphaTest).toBe(0);
	expect(material.transparent).toBe(false);
	const shader = compile(material);
	expect(shader.fragmentShader).toContain('sceneOpticsSky(refraction)');
	expect(shader.fragmentShader).toContain('sceneOpticsSky(reflection)');
	expect(shader.fragmentShader).toContain('* vec2(sign(normalScale.x), -sign(normalScale.y));');
	expect(shader.fragmentShader).toContain('dot(texture2D(sceneOrmMap, sceneDetailUv).rgb, sceneOpticsBumpChannel) * sceneDiffuse.a');
	expect(shader.uniforms.sceneOpticsPanorama!.value).toBe(t);
});
