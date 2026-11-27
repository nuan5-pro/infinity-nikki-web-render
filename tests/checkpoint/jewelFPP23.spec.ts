import { BufferGeometry, DataTexture, Float32BufferAttribute, ShaderLib, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { restoreJewelFPP23OpalHeight } from '../../src/materials/jewel/jewelGeometry.js';
import { createJewelMaterial, readFurnitureJewel, type FurnitureJewel } from '../../src/materials/jewel/jewelShader.js';

function shaderFor(
	family: FurnitureJewel['family'],
	blend: FurnitureJewel['blend'],
	alphaMode: FurnitureJewel['alphaMode'],
	roles: string[],
	requiredUv = [0],
) {
	const source = new DataTexture();
	const profile: FurnitureJewel = {
		family, blend, alphaMode, requiredUv, alphaCutoff: 0.3333, colors: {}, scalars: {},
		textures: Object.fromEntries(roles.map((role) => [role, {
			parameter: role, cube: role === 'S' || (role === 'O' && family.startsWith('blue-crystal')),
			sRGB: false, rgbScale: 1, addressX: 'TA_Wrap', addressY: 'TA_Wrap', mipmaps: true, nearest: false,
		}])),
	};
	const material = createJewelMaterial(profile, Object.fromEntries(roles.map((role) => [role, source])));
	const shader = {
		vertexShader: ShaderLib.basic.vertexShader, fragmentShader: ShaderLib.basic.fragmentShader, uniforms: {},
	};
	material.onBeforeCompile(shader, {} as WebGLRenderer);
	source.dispose();
	material.dispose();

	return { profile, material, ...shader };
}

describe('FPP23 native Jewel permutations', () => {
	it('keeps FakeTransparentGlass opaque with an interior and independent mask and flow bindings', () => {
		const { material, profile, fragmentShader } = shaderFor(
			'fake-transparent-glass', 'opaque', 'constant', ['D', 'D1', 'N', 'N1', 'O', 'S'],
		);
		expect(readFurnitureJewel(profile)).toBe(profile);
		expect(material.transparent).toBe(false);
		expect(material.depthWrite).toBe(true);
		expect(fragmentShader).toContain('jewelCube(jewelS,bent,jewelScaleS,jFakeTransSharpness)');
		expect(fragmentShader).toContain('texture2D(jewelD,clamp(interiorUV');
		expect(fragmentShader).toContain('texture2D(jewelO,vJewelUV0)');
		expect(fragmentShader).toContain('texture2D(jewelN1,vJewelUV0*jFlowTexTiling.xy)');
	});

	it('blends the BlueCrystal Fresnel coverage with independent glint and mask samples in one pass', () => {
		const { material, profile, fragmentShader } = shaderFor(
			'blue-crystal-translucent', 'translucent', 'blue-crystal-fresnel', ['D', 'N', 'O', 'T', 'D1', 'B'],
		);
		expect(readFurnitureJewel(profile)).toBe(profile);
		expect(readFurnitureJewel({ ...profile, blend: 'opaque' })).toBeNull();
		expect(material.transparent).toBe(true);
		expect(material.depthWrite).toBe(false);
		expect(material.forceSinglePass).toBe(true);
		expect(fragmentShader.match(/texture2D\(jewelD1,/g)).toHaveLength(2);
		expect(fragmentShader).toContain('texture2D(jewelB,vJewelUV0).r');
		expect(fragmentShader).toContain('diffuseColor.a = clamp(jewelOpacity,0.0,1.0)');
	});

	it('keeps Ornament Lines SRMA, caustics, UV2 line mask and alpha testing independent', () => {
		const { material, profile, fragmentShader } = shaderFor('jewelry-ornament-lines', 'masked', 'jewelry-r-a',
			['D', 'N', 'O', 'T', 'D1', 'N1', 'O1', 'D2', 'N2', 'O2', 'B', 'S', 'C', 'M'], [0, 1, 2]);
		expect(readFurnitureJewel(profile)).toBe(profile);
		expect(readFurnitureJewel({ ...profile, requiredUv: [0, 1] })).toBeNull();
		expect(material.alphaTest).toBe(0.3333);
		expect(fragmentShader).toContain('texture2D(jewelB,vJewelUV2).r');
		expect(fragmentShader).toContain('texture2D(jewelO1,lineUV)');
		expect(fragmentShader.match(/texture2D\(jewelD2,/g)).toHaveLength(2);
		expect(fragmentShader).toContain('bodySample.a*clamp(secondSample.r+step(jJewel_2UColor_A_Usage,0.5)');
	});

	it('keeps separate caustics-only color/depth coverage without line samplers or a forced UV2', () => {
		const { material, profile, fragmentShader } = shaderFor('jewelry-ornament-caustics', 'masked', 'jewelry-r-a',
			['D', 'N', 'O', 'T', 'N1', 'D2', 'O2', 'S', 'C', 'M'], [0, 1]);
		expect(readFurnitureJewel(profile)).toBe(profile);
		expect(readFurnitureJewel({ ...profile, requiredUv: [0] })).toBeNull();
		expect(readFurnitureJewel({ ...profile, textures: { ...profile.textures, B: profile.textures.O } })).toBeNull();
		expect(material.alphaTest).toBe(0.3333);
		expect(material.forceSinglePass).toBe(true);
		expect(fragmentShader).toContain('two*dot(two,bodyDetail)-bodyDetail*two.z');
		expect(fragmentShader.match(/texture2D\(jewelD2,/g)).toHaveLength(2);
		expect(fragmentShader).toContain('texture2D(jewelO2,');
		expect(fragmentShader).toContain('bodySample.a*clamp(secondSample.r+step(jJewel_2UColor_A_Usage,0.5)');
		expect(fragmentShader).not.toMatch(/jewel(?:N2|B|D1|O1)\b/);
	});

	it('uses a single parallax sample and source height for both Opal appearance and mask UV', () => {
		const { material, profile, fragmentShader, vertexShader } = shaderFor(
			'opal-skin-parallax', 'masked', 'opal-parallax-a', ['D', 'N', 'O', 'T', 'B', 'C', 'D1'],
		);
		expect(readFurnitureJewel(profile)).toBe(profile);
		expect(material.alphaTest).toBe(0.3333);
		expect(fragmentShader.match(/texture2D\(jewelD1,/g)).toHaveLength(1);
		expect(fragmentShader).toContain('vec4 bodySample = texture2D(jewelD,uv)');
		expect(fragmentShader).toContain('diffuseColor.a = clamp(bodySample.a,0.0,1.0)');
		expect(vertexShader).toContain('vJewelObjectHeight = _jewel_object_height');

		const geometry = new BufferGeometry();
		geometry.setAttribute('position', new Float32BufferAttribute([2, 1.25, -6, 4, -0.5, 7], 3));
		restoreJewelFPP23OpalHeight(geometry);
		geometry.translate(0, 100, 0);
		expect(Array.from(geometry.getAttribute('_jewel_object_height').array)).toEqual([125, -50]);
	});
});
