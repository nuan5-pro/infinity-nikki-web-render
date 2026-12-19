import { DataTexture, MeshStandardMaterial, NoColorSpace, ShaderLib, SRGBColorSpace } from 'three';
import { describe, expect, it } from 'vitest';
import { applyMiscSurfaceShader, readFurnitureMiscSurface, type FurnitureMiscSurface } from '../../src/materials/surface/miscSurfaceShader.js';

function profile(): FurnitureMiscSurface {
	return {
		version: 1, family: 'misc-surface', variant: 'gameplay17-panel', requiredUv: [0, 1], alphaCutoff: .3333, twoSided: true,
		scalars: {}, colors: {},
		panelLight: { color: [7, 5, 5.5] },
		textures: Object.fromEntries(['D', 'N', 'O', 'T', 'T1'].map((role) => [role, {
			parameter: role, sRGB: role !== 'N' && role !== 'O', rgbScale: 1, addressX: 'TA_Wrap',
			addressY: 'TA_Wrap', mipmaps: true, nearest: false, cube: false,
		}])),
	};
}

describe('Gameplay17 panel', () => {
	it('lights the print from its sampled color while retaining both native emission layers', () => {
		const p = profile();
		const texture = new DataTexture();
		const material = new MeshStandardMaterial();
		applyMiscSurfaceShader(material, p, Object.fromEntries(Object.keys(p.textures).map((role) => [role, texture])));
		const shader = { ...ShaderLib.standard, uniforms: {} as Record<string, { value: unknown }> };
		material.onBeforeCompile(shader as never, {} as never);

		expect(shader.fragmentShader).toContain('texture2D(miscT,vMiscUV0)');
		expect(shader.fragmentShader).toContain('texture2D(miscT1,vMiscUV1)');
		expect(shader.fragmentShader).toContain('miscEmission += diffuseColor.rgb * panelLightColor * (gl_FrontFacing ? 0.35 : 0.0) * RECIPROCAL_PI;');
		expect(shader.uniforms.panelLightColor?.value).toMatchObject({ x: 7, y: 5, z: 5.5 });
		expect(shader.uniforms.miscT?.value).toHaveProperty('colorSpace', SRGBColorSpace);
		expect(shader.uniforms.miscT1?.value).toHaveProperty('colorSpace', SRGBColorSpace);
		expect(shader.uniforms.miscO?.value).toHaveProperty('colorSpace', NoColorSpace);
		material.dispose();
		texture.dispose();
	});

	it('requires the fill color, emissive transfer and UV1', () => {
		const p = profile();
		expect(readFurnitureMiscSurface(p)).toBe(p);
		expect(readFurnitureMiscSurface({ ...p, panelLight: undefined })).toBeNull();
		expect(readFurnitureMiscSurface({ ...p, requiredUv: [0] })).toBeNull();
		p.textures.T1!.sRGB = false;
		expect(readFurnitureMiscSurface(p)).toBeNull();
	});
});
