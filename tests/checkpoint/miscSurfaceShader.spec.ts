import { DataTexture, DoubleSide, MeshStandardMaterial, NoColorSpace, ShaderLib, SRGBColorSpace } from 'three';
import { describe, expect, it } from 'vitest';
import { applyMiscSurfaceShader, readFurnitureMiscSurface, type FurnitureMiscSurface } from '../../src/materials/surface/miscSurfaceShader.js';

function glowContract(): FurnitureMiscSurface {
	return {
		version: 1,
		family: 'misc-surface',
		variant: 'color-glow',
		requiredUv: [0, 1],
		twoSided: true,
		alphaCutoff: .3333,
		scalars: { Specular: .5, 'UV Tiling': 1 },
		colors: { 'Glint_Color1': [10, 0, 4, 2] },
		textures: Object.fromEntries(['D', 'N', 'O', 'O1', 'C', 'B'].map((role) => [role, {
			parameter: role,
			sRGB: role === 'C',
			rgbScale: 1,
			addressX: 'TA_Wrap',
			addressY: 'TA_Wrap',
			mipmaps: true,
			nearest: false,
			cube: false,
		}])),
	};
}

describe('reviewed FPP23 miscellaneous surfaces', () => {
	it('keeps mask alpha and separate glint/AO samples in the existing standard pass', () => {
		const profile = glowContract();
		const shared = new DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
		const textures = Object.fromEntries(Object.keys(profile.textures).map((role) => [role, shared]));
		const material = new MeshStandardMaterial();
		applyMiscSurfaceShader(material, profile, textures);

		const shader = { ...ShaderLib.standard, uniforms: {} as Record<string, { value: unknown }> };
		material.onBeforeCompile(shader as never, {} as never);
		const fragment = shader.fragmentShader;
		expect(fragment.indexOf('diffuseColor *= texture2D(miscD,miscBaseUV)')).toBeLessThan(fragment.indexOf('#include <alphatest_fragment>'));
		expect(fragment).toContain('texture2D(miscB, uv).r');
		expect(fragment).toContain('texture2D(miscC, uv*miscGlint_TextureTiling');
		expect(fragment).toContain('texture2D(miscO1,vMiscUV1/miscUVTilie)');
		expect(fragment).toContain('vec3 miscFrameVector(mat3 tbn, vec3 n) { return normalize(tbn*n); }');
		expect(fragment).toContain('vec2 tangentView = vec2(dot(view,tbn[0]), dot(view,tbn[1]));');
		expect(fragment).toContain('totalEmissiveRadiance += miscEmission');
		expect(fragment).toContain('0.08 * clamp(miscSpecular');
		expect(material).toMatchObject({ alphaTest: .3333, side: DoubleSide, transparent: false });
		expect((shader.uniforms.miscC!.value as DataTexture).colorSpace).toBe(SRGBColorSpace);
		expect((shader.uniforms.miscB!.value as DataTexture).colorSpace).toBe(NoColorSpace);
		expect(shared.colorSpace).toBe(NoColorSpace);
		material.dispose();
		shared.dispose();
	});

	it('rejects missing active material roles and missing UV1', () => {
		const profile = glowContract();
		expect(readFurnitureMiscSurface(profile)).not.toBeNull();
		expect(readFurnitureMiscSurface({ ...profile, requiredUv: [0] })).toBeNull();
		expect(() => applyMiscSurfaceShader(new MeshStandardMaterial(), profile, {})).toThrow('missing native D texture');
		delete profile.textures.O1;
		expect(readFurnitureMiscSurface(profile)).toBeNull();
	});

	it('keeps the static shell gradient and native packed channels without binding glints', () => {
		const role = glowContract().textures.D!;
		const profile: FurnitureMiscSurface = {
			...glowContract(), variant: 'simple-shell-static', requiredUv: [0], alphaCutoff: 0,
			textures: Object.fromEntries(['D', 'N', 'O', 'N1', 'D1'].map((r) => [r, { ...role, parameter: r }])),
		};
		const source = new DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
		const material = new MeshStandardMaterial();
		applyMiscSurfaceShader(material, profile, Object.fromEntries(Object.keys(profile.textures).map((r) => [r, source])));

		const shader = { ...ShaderLib.standard, uniforms: {} };
		material.onBeforeCompile(shader as never, {} as never);
		expect(shader.fragmentShader).toContain('shell *= mix(mix(gradient1,gradient2');
		expect(shader.fragmentShader).toContain('float noH = dot(normal,normalize(miscView+miscKeyDir));');
		expect(shader.fragmentShader).toContain('roughnessFactor = channels.g;');
		expect(shader.fragmentShader).toContain('miscAO = channels.r;');
		expect(shader.fragmentShader).not.toContain('miscGlints(');
		material.dispose();
		source.dispose();
	});
});
