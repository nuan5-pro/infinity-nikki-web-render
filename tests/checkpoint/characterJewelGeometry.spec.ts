import { BufferGeometry, Float32BufferAttribute, Matrix4, ShaderLib, Texture, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import {
	CHARACTER_JEWEL_ATTRIBUTES,
	restoreCharacterJewelGeometry,
	transformCharacterJewelGeometry,
} from '../../src/materials/jewel/characterJewelGeometry.js';
import {
	createCharacterJewelMaterial,
	type CharacterJewelRuntime,
	type FurnitureCharacterJewel,
} from '../../src/materials/jewel/characterJewelShader.js';

describe('current CharacterJewel native carriers', () => {
	it('packs UV pairs and primitive bounds below WebGL2 limits without changing source coordinates', () => {
		const geometry = new BufferGeometry();

		const add = (name: string, values: number[], size: number) => geometry.setAttribute(name, new Float32BufferAttribute(values, size));

		add('position', [1, 2, 3], 3);
		add('_character_native_tangent', [1, 0, 0, -1], 4);
		add('_character_native_normal', [0, 0.8, 0], 3);
		add('_character_native_uv1', [0, 1], 2);
		add('_character_native_uv2', [0.25, 0.5], 2);
		add('_character_native_uv3', [0, 1], 2);
		add('_character_native_local_cm', [100, 300, 200], 3);
		add('_character_native_origin', [1, 2, 3], 3);
		add('_character_native_pivot', [4, 5, 6], 3);
		add('_character_native_radius', [2], 1);
		restoreCharacterJewelGeometry(geometry, {
			version: 1,
			family: 'character-jewel-current',
		} as FurnitureCharacterJewel);
		expect(CHARACTER_JEWEL_ATTRIBUTES).toHaveLength(7);
		expect(Array.from(geometry.getAttribute('characterUV23').array)).toEqual([0.25, 0.5, 0, 1]);
		expect(geometry.hasAttribute('characterPrimitiveRadius')).toBe(false);
		transformCharacterJewelGeometry(geometry, new Matrix4().makeScale(-2, 3, 4));
		expect(Array.from(geometry.getAttribute('characterPrimitiveBounds').array)).toEqual([
			-2, 6, 12, 8,
		]);
		expect(Array.from(geometry.getAttribute('characterDissolvePivot').array)).toEqual([-8, 15, 24]);
		expect(Array.from(geometry.getAttribute('characterLocalCM').array)).toEqual([100, 300, 200]);
		expect(Array.from(geometry.getAttribute('characterNativeTangent').array)).toEqual([-1, 0, 0, 1]);
		expect(geometry.getAttribute('characterNativeNormal').getY(0)).toBeCloseTo(0.8);
	});

	it('strips unused built-in normal attribute/varying and packs scalar varyings into vCJMeta', () => {
		const roles = ['N', 'D1', 'D', 'B', 'T', 'N1', 'T1', 'O'];
		const profile: FurnitureCharacterJewel = {
			version: 1,
			family: 'character-jewel-current',
			uniforms: Array.from({ length: 39 }, () => [0, 0, 0, 0]),
			requiredUV: [0, 1, 2, 3],
			twoSided: true,
			variant: 'surface',
			vertexFactory: 'FLocalVertexFactory',
			collection: {
				ready: 0,
				aaMethod: 0,
				globalFactor: 0,
				fillIntensity: 1,
				fillSkyColor: [1, 1, 1],
				fillGroundColor: [0, 0, 0],
				resolvedSunColor: [1, 1, 1],
				dirLightVectorLimited: [0, 0, 1],
			},
			textures: Object.fromEntries(roles.map((role) => [role, {
				parameter: role,
				sRGB: role === 'D' || role === 'D1',
				rgbScale: 1,
				addressX: 'TA_Wrap',
				addressY: 'TA_Wrap',
				mipmaps: true,
				nearest: false,
				cube: role === 'O',
			}])),
		};
		const runtime: CharacterJewelRuntime = {
			lighting: {
				primaryDirection: [0, 0, 1],
				primaryColor: [1, 1, 1],
				...profile.collection,
			},
			gameTime: 0,
			aaMethod: 0,
			globalFactor: 0,
			swapLightFactor: 0,
			timeOfDayHours: 12,
			materialTextureMipBias: 0,
			preExposure: 1,
			inversePreExposure: 1,
			nativeCullingSign: 1,
			nativePrimitiveDeterminantSign: -1,
			nativeFrontFaceParity: -1,
			normalOverride: [0, 0, 0, 1],
			viewportSize: [1, 1],
			inverseProjectionX: 1,
		};
		const source = new Texture();
		const material = createCharacterJewelMaterial(
			profile,
			Object.fromEntries(roles.map((role) => [role, source])),
			runtime,
			() => {},
		);
		const shader = {
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
			uniforms: {},
		} as Parameters<typeof material.onBeforeCompile>[0];
		material.onBeforeCompile(shader, {} as WebGLRenderer);

		expect(shader.vertexShader).not.toContain('#include <normal_pars_vertex>');
		expect(shader.vertexShader).not.toContain('#include <beginnormal_vertex>');
		expect(shader.vertexShader).not.toContain('#include <normal_vertex>');
		expect(shader.vertexShader).toContain('vec3 transformedNormal=mat3(viewMatrix)*vCJNormal;');
		expect(shader.vertexShader).toContain('vCJMeta=vec3(cjSign,cjInstanceSign,cjPrimitiveRadius);');
		expect(shader.fragmentShader).not.toContain('#include <normal_pars_fragment>');
		expect(shader.fragmentShader).toContain('vCJMeta.x');
		expect(shader.fragmentShader).toContain('vCJMeta.y');
		expect(shader.fragmentShader).toContain('vCJMeta.z');
		material.dispose();
		source.dispose();
	});
});
