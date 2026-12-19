import { describe, expect, it } from 'vitest';
import { DataTexture, MeshStandardMaterial, ShaderLib, type WebGLRenderer } from 'three';
import {
	createLayeredMaterial,
	readFurnitureLayered,
	type FurnitureLayered,
} from '../../src/materials/layered/layeredShader.js';

describe('single-layer terrain', () => {
	it('projects the three native slices in world space with no vertex-colour gate or extra pass', () => {
		const base: Omit<FurnitureLayered['layers'][number], 'normalEncoding'> = {
			uv: [1, 0, 0, 0], normalUv: [1, 0, 0, 0], transform: [2, 2, 0, 0],
			color: [0.7, 0.8, 0.6], albedo: [1.1, 1, 0.75], normalIntensity: 0.5,
			roughness: [0, 1], ao: 1,
		};
		const config: FurnitureLayered = {
			family: 'layered-static', mode: 'terrain-single', version: 1,
			terrain: { uvWeight: 0 }, requiredUv: [0], uvFallback: 'none',
			colorMask: false, blend: [0, 0, 0, 0], edge: [0, 0, 0],
			vertexChannel: [0, 0, 0, 0], metalness: [0, 0], ao: [0, 0],
			specular: 0.3, useOrm: 0, emissive: [[0, 0, 0], [0, 0, 0]],
			layers: [
				{ ...base, normalEncoding: 'native-rgb' },
				{ ...base, normalEncoding: 'rg' },
			],
			textures: Object.fromEntries(['D', 'N', 'O'].map((role, slice) => [role, {
				key: 'Layer 01 Terrain T2DArray', slice, srgb: false, mipmaps: true,
				filter: 'TF_Default', addressX: 'TA_Wrap', addressY: 'TA_Wrap', sampler: 'view-world-wrap',
			}])),
		};
		expect(readFurnitureLayered(config)).toBe(config);
		expect(readFurnitureLayered({ ...config, colorMask: true })).toBeNull();
		const source = new MeshStandardMaterial();
		const texture = new DataTexture();
		const material = createLayeredMaterial(config, { D: texture, N: texture, O: texture }, source);
		const shader = { ...ShaderLib.standard, uniforms: {} };
		material.onBeforeCompile(shader, {} as WebGLRenderer);
		expect(shader.vertexShader).toContain('vTerrainWorld = furnitureNativeWorld((modelMatrix * terrainPosition).xyz);');
		expect(shader.fragmentShader.match(/texture2D\(layered[DNO], terrainUV\)/g)).toHaveLength(3);
		expect(shader.fragmentShader).toContain('layeredRoughness = max(clamp(mix(layerRoughness[0].x, layerRoughness[0].y, texture2D(layeredO, terrainUV).g), 0.0, 1.0), 0.94);');
		expect(shader.fragmentShader).toContain('layeredSpecularValue = min(layeredSpecularValue, 0.08);');
		expect(material.customProgramCacheKey()).toContain('furniture_layered_v6_');
		expect(shader.fragmentShader).not.toContain('ueLayerColor');
		expect(material.map!.anisotropy).toBe(4);
		expect(material.forceSinglePass).toBe(true);

		const nearestConfig: FurnitureLayered = {
			...config,
			textures: Object.fromEntries(
				Object.entries(config.textures).map(([role, desc]) => [role, { ...desc!, filter: 'TF_Nearest' as const }]),
			),
		};
		const nearestMat = createLayeredMaterial(nearestConfig, { D: texture, N: texture, O: texture }, source);
		expect(nearestMat.map!.anisotropy).toBe(1);
		nearestMat.dispose();

		const farConfig: FurnitureLayered = {
			...config,
			textures: { ...config.textures, D1: { ...config.textures.D!, key: 'Top Layer Tex', slice: -1, srgb: true } },
			terrain: { uvWeight: 1, far: { scale: 0.001, fade: [6000, 1 / 500], palette: [0.4, 0.6, 0.3] } },
		};
		expect(readFurnitureLayered(farConfig)).toBe(farConfig);
		const farMaterial = createLayeredMaterial(farConfig, { D: texture, N: texture, O: texture, D1: texture }, source);
		const farShader = { ...ShaderLib.standard, uniforms: {} };
		farMaterial.onBeforeCompile(farShader, {} as WebGLRenderer);
		expect(farShader.fragmentShader).toContain('vec2 terrainUV = vLayerUv0 * layerTransform[0].x;');
		expect(farShader.fragmentShader).toContain('#ifndef EDITOR_SIMPLE_LAYERS\n vec2 farUV = vTerrainWorld.yx * terrainFarScale;');
		expect(farShader.fragmentShader).toContain('textureGrad(layeredD1, farUV, farDx, farDy)');
		expect(farMaterial.customProgramCacheKey()).not.toBe(material.customProgramCacheKey());
		expect(farMaterial.forceSinglePass).toBe(true);
		farMaterial.dispose();
		material.dispose();
		source.dispose();
		texture.dispose();
	});
});
