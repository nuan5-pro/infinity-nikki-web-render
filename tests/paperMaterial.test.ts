import { describe, expect, it } from 'vitest';
import { MeshBasicMaterial, MeshStandardMaterial, ShaderLib, Texture } from 'three';
import { arraySampler, bindPaperMaterial } from '../src/furniture/paperMaterial.js';
import { CustomDataBuffer } from '../src/furniture/customData.js';
import { materialBindingRevision, registerMaterialDependencies } from '../src/runtime/materialPreparation.js';
import { resolveCustomData } from '../src/furniture/colorings.js';
import type { FurnitureModelConfig } from '../src/furniture/types.js';
import { applySurfaceShader, readFurnitureSurface, type FurnitureSurface } from '../src/materials/surface/surfaceShader.js';

describe('native array shader consumers', () => {
	it('indexes a regular Scene palette by the low byte of the component custom data', () => {
		const material = new MeshStandardMaterial();
		const palette = new Texture();
		material.userData.scene = { relief: { paletteWidth: 2 } };
		material.onBeforeCompile = shader => {
			shader.uniforms.scenePaletteMap = { value: palette };
			shader.fragmentShader = `uniform sampler2D scenePaletteMap;
				uniform float scenePaletteRaw;
				void main() { gl_FragColor = texture2D(scenePaletteMap, vec2(scenePaletteRaw)); }`;
		};

		const buffer = new CustomDataBuffer([0x102], 1, 64);
		bindPaperMaterial(material, buffer);
		const shader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: '' };
		material.onBeforeCompile(shader as Parameters<typeof material.onBeforeCompile>[0], undefined as never);
		expect(shader.vertexShader).toContain('nuanPaperCustomData = nuanReadPaperCustomData()');
		expect(shader.fragmentShader).toContain('texture2D(scenePaletteMap, vec2(float(nuanPaperCustomData & 255u)))');
		expect(shader.fragmentShader).not.toContain('scenePaletteRaw');
		expect(shader.fragmentShader).not.toContain('sampler2DArray');
		buffer.dispose();
		material.dispose();
		palette.dispose();
	});

	it('selects the authored diffuse atlas cell without moving the normal or packed UVs', () => {
		const texture = new Texture();
		const material = new MeshStandardMaterial({ map: texture });
		const surface: FurnitureSurface = {
			family: 'interact-atlas', diffuseAtlas: [2, 2],
			color: [1, 1, 1], roughness: [0, 1], metalness: [0, 1], ao: [1, 1],
			uvScale: 1, uvOffset: [0, 0], normalUvScale: 1, tintUvBlend: 0, tintMaskBias: 0,
			textureSRGB: [true, false, false, false],
		};
		expect(readFurnitureSurface(surface)).toBe(surface);
		material.userData.surface = surface;
		applySurfaceShader(material, surface, texture, null);
		const buffer = new CustomDataBuffer([3], 1, 64);
		bindPaperMaterial(material, buffer);
		const shader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
		material.onBeforeCompile(shader as Parameters<typeof material.onBeforeCompile>[0], undefined as never);
		expect(shader.fragmentShader).toContain('floor(float(nuanPaperCustomData & 255u) / homeDiffuseAtlas.x)');
		expect(shader.fragmentShader).toContain('texture2D( map, surfaceAtlasUV )');
		expect(shader.fragmentShader).toContain('texture2D(homeOrmMap, vSurfaceUv)');
		expect(shader.fragmentShader).not.toContain('sampler2DArray map');
		buffer.dispose();
		material.dispose();
		texture.dispose();
	});

	it('adds two glint fields and edge emission to the existing opaque pass', () => {
		const texture = new Texture();
		const material = new MeshStandardMaterial({ map: texture, normalMap: texture });
		const surface: FurnitureSurface = {
			family: 'interact-glint', color: [0.1875, 0.1875, 0.1875],
			roughness: [1, 1], metalness: [0, 1], ao: [1, 1],
			uvScale: 1, uvOffset: [0, 0], normalUvScale: 1, tintUvBlend: 0, tintMaskBias: 0,
			textureSRGB: [true, false, false, false],
			interactGlint: {
				colors: [[200, 163, 145], [94, 143, 200]], sizes: [2, 2], projection: [0.02, 80],
				response: [2, 3, 1], controls: [1, 1], edge: [1.47, 1.73, 2], emission: [0.79, 0.79, 0.79], fresnel: 1.5,
			},
		};
		expect(readFurnitureSurface(surface)).toBe(surface);
		applySurfaceShader(material, surface, texture, null, texture);
		const shader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
		material.onBeforeCompile(shader as Parameters<typeof material.onBeforeCompile>[0], undefined as never);
		expect(shader.vertexShader).toContain('instanceMatrix * interactWorld');
		expect(shader.fragmentShader.match(/texture2D\(interactGlintMap,/g)).toHaveLength(2);
		expect(shader.fragmentShader).toContain('interactEmission * furnitureOrm.a');
		expect(shader.fragmentShader).toContain('interactNormalSlope = clamp(dot(normalRG, normalRG)');
		expect(material.transparent).toBe(false);
		expect(material.depthWrite).toBe(true);
		material.dispose();
		texture.dispose();
	});

	it('changes binding revisions only when the owned texture changes, including shadow dependencies', () => {
		const material = new MeshBasicMaterial();
		const shadow = new MeshBasicMaterial();
		material.userData.foliage = shadow.userData.foliage = { home: true };
		registerMaterialDependencies(material, [shadow]);
		const first = new CustomDataBuffer([1], 1, 64);
		const second = new CustomDataBuffer([1], 16, 64);
		try {
			for (const owner of [material, shadow]) expect(materialBindingRevision(owner)).toBe(0);
			bindPaperMaterial(material, first);
			for (const owner of [material, shadow]) expect(materialBindingRevision(owner)).toBe(1);
			const compile = material.onBeforeCompile;
			const key = material.customProgramCacheKey();
			bindPaperMaterial(material, first);
			first.set(0, [2]);
			first.flush();
			bindPaperMaterial(material, first);
			for (const owner of [material, shadow]) expect(materialBindingRevision(owner)).toBe(1);
			bindPaperMaterial(material, second);
			for (const owner of [material, shadow]) expect(materialBindingRevision(owner)).toBe(2);
			expect(material.onBeforeCompile).toBe(compile);
			expect(material.customProgramCacheKey()).toBe(key);
		} finally {
			first.dispose();
			second.dispose();
			material.dispose();
			shadow.dispose();
		}
	});

	it('preserves unrelated samplers, nested coordinates and explicit gradients', () => {
		const source = `uniform sampler2D diffuse, normal;
      vec4 a = texture2D(diffuse, mix(uv, vec2(1., 2.), 0.5));
      vec4 b = textureGrad(diffuse, uv, dFdx(uv), dFdy(uv));
      vec4 c = texture2D(normal, uv);`;
		const output = arraySampler(source, 'diffuse', 'layer');
		expect(output).toContain('uniform highp sampler2DArray diffuse;');
		expect(output).toContain('uniform sampler2D normal;');
		expect(output).toContain('texture(diffuse, vec3( mix(uv, vec2(1., 2.), 0.5), layer))');
		expect(output).toContain('textureGrad(diffuse, vec3( uv, layer), dFdx(uv), dFdy(uv))');
		expect(output).toContain('texture2D(normal, uv)');
	});
	it('preserves raw integers and original component indices across UI choices', () => {
		const config = { customData: [0, 0, 158], colorings: { '0': { '0': [[2, 158]], '1': [[2, 26]] } } };
		expect([...resolveCustomData(config as never, new Map([[0, 1]]))]).toEqual([0, 0, 26]);
		expect(config.customData).toEqual([0, 0, 158]);
		expect([...resolveCustomData(config as never, { '0': 2 })]).toEqual([0, 0, 158]);
	});
	it.each(['map', 'record'])('ignores unknown areas and schemes while preserving valid %s selections', (format) => {
		const config: Pick<FurnitureModelConfig, 'customData' | 'colorings'> = {
			customData: [158, 7, 9],
			colorings: { '0': { '1': [[0, 26]] }, '1': { '2': [[1, 88]] }, '2': { '0': [[2, 77]] } },
		};

		const entries: [number, number][] = [[0, 1], [1, 5], [9, 5], [2, 0]];
		const selections = format === 'map' ? new Map(entries) : Object.fromEntries(entries);
		const originalConfig = structuredClone(config);
		const originalSelections = structuredClone(selections);

		expect([...resolveCustomData(config, selections)]).toEqual([26, 7, 77]);
		expect(config).toEqual(originalConfig);
		expect(selections).toEqual(originalSelections);
	});
});
