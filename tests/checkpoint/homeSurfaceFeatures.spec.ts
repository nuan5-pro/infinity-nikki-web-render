import { describe, expect, it } from 'vitest';
import { Euler, Matrix4, MeshStandardMaterial, Quaternion, ShaderLib, Texture, Vector3 } from 'three';
import {
	applyHomeSurfaceFeatures,
	homeWallBasis,
} from '../../src/materials/surface/homeSurfaceFeatures.js';
import {
	applySurfaceExtraShader,
	type FurnitureSurfaceExtra,
} from '../../src/materials/surface/surfaceExtraShader.js';
import {
	applySurfaceShader,
	type FurnitureSurface,
} from '../../src/materials/surface/surfaceShader.js';

const surface: FurnitureSurface = {
	family: 'home-hbc',
	color: [1, 1, 1],
	roughness: [0, 1],
	metalness: [0, 1],
	ao: [0, 1],
	uvScale: 1,
	uvOffset: [0, 0],
	normalUvScale: 1,
	tintUvBlend: 1,
	tintMaskBias: 0,
	textureSRGB: [true, false, false, true],
	homeUv: { isWall: 1, mirror: 0, transform: [1, 1, 0, 0] },
};

describe('HomeWallUV primitive transform inputs', () => {
	it('uses native X/Z, not source UV3 or centimeter-converted geometry dimensions', () => {
		homeWallBasis(new Matrix4()).forEach((axis, i) => {
			axis.forEach((value, j) =>
				expect(value).toBeCloseTo(
					[
						[0, -1, 0],
						[0, 0, 1],
					][i]![j]!,
					12,
				),
			);
		});

		const component = new Matrix4().compose(
			new Vector3(20, 30, 40),
			new Quaternion().setFromEuler(new Euler(0.4, -0.7, 0.2)),
			new Vector3(2, 3, 4),
		);
		const frame = new Matrix4()
			.makeRotationX(Math.PI / 2)
			.multiply(new Matrix4().makeRotationY(Math.PI / 2))
			.multiply(new Matrix4().makeScale(-1, 1, 1));
		const transformed = frame.multiply(component);
		homeWallBasis(component).forEach((axis, i) => {
			const expected = new Vector3().setFromMatrixColumn(transformed, i);
			axis.forEach((value, j) => expect(value).toBeCloseTo(expected.getComponent(j), 12));
		});
	});

	it('retains component rotation/scale under nonuniform, mirrored instance transforms', () => {
		const component = new Matrix4().makeRotationZ(Math.PI / 2).scale(new Vector3(2, 3, 4));
		const instance = new Matrix4().makeRotationZ(0.6).scale(new Vector3(-5, 7, 11));
		const axes = homeWallBasis(component).map((axis) => new Vector3().fromArray(axis).applyMatrix4(instance));
		expect(axes[0]!.length()).toBeCloseTo(22);
		expect(axes[1]!.length()).toBeCloseTo(21);
	});

	it('requires the per-component basis and compiles the instance-aware scale, independently of UV3', () => {
		const material = new MeshStandardMaterial();
		applySurfaceShader(material, surface, null, null);
		expect(() => applyHomeSurfaceFeatures(material, surface, null, 0)).toThrow('component X/Z transform basis');
		material.userData.homeWallBasis = homeWallBasis(new Matrix4());
		applyHomeSurfaceFeatures(material, surface, null, 0);

		const shader = {
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
			uniforms: {},
		};

		material.onBeforeCompile(shader, {} as never);
		expect(shader.vertexShader).toContain('homeWallWorld * mat3(instanceMatrix)');
		expect(shader.vertexShader).toContain('length(homeWallWorld * homeWallBasisX)');
		expect(shader.vertexShader).not.toContain('vec2(uv3.x');
		expect(material.customProgramCacheKey()).toContain('_home_v2_');
		material.dispose();
	});

	it('only declares active secondary UV attributes in surfaceExtraShader', () => {
		const tex = new Texture();
		const desc = (key: string, normalEncoding?: 'gltf' | 'native-rg') => ({
			key,
			path: `/Game/${key}`,
			sRGB: key === 'D',
			mipmaps: true,
			...(normalEncoding ? { normalEncoding } : {}),
		});
		const extra: FurnitureSurfaceExtra = {
			core: { ...surface, family: 'opaque-standard', tintUvBlend: 0, homeUv: undefined },
			textures: {
				D: desc('D'),
				N: desc('N', 'gltf'),
				O: desc('O'),
				N1: desc('N1', 'native-rg'),
			},
			detail: {
				key: 'N1',
				uvWeights: [1, 0, 0, 0],
				uvScale: [2, 2],
				intensity: 1,
			},
		};
		const material = new MeshStandardMaterial({ map: tex, normalMap: tex });
		applySurfaceExtraShader(material, extra, tex, null, tex, null, null);
		const shader = {
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
			uniforms: {},
		};
		material.onBeforeCompile(shader, {} as never);
		expect(shader.vertexShader).not.toContain('attribute vec2 uv1');
		expect(shader.vertexShader).not.toContain('attribute vec2 uv2');
		expect(shader.vertexShader).not.toContain('attribute vec2 uv3');
		expect(shader.vertexShader).not.toContain('uv2');
		expect(material.customProgramCacheKey()).toContain('_uv0');
		expect(shader.fragmentShader).toContain('vec2 extraNativeNormalXY = vec2(0.0);');
		material.dispose();
		tex.dispose();
	});

	it('uses native -extraView right basis with pole guard for surfaceExtra rainbow matcap', () => {
		const tex = new Texture();
		const desc = (key: string, normalEncoding?: 'gltf' | 'native-rg') => ({
			key,
			path: `/Game/${key}`,
			sRGB: key === 'D' || key === 'T1',
			mipmaps: true,
			...(normalEncoding ? { normalEncoding } : {}),
		});
		const extra: FurnitureSurfaceExtra = {
			core: { ...surface, family: 'opaque-standard', tintUvBlend: 0, homeUv: undefined },
			textures: {
				D: desc('D'),
				N: desc('N', 'gltf'),
				O: desc('O'),
				T1: desc('T1'),
			},
			rainbow: {
				key: 'T1',
				color: [0.7, 0.7, 0.7],
				tiling: 1,
				distortion: 2.2,
				intensity: 0.1,
				threshold: 0.7,
				reverse: 0,
			},
		};
		const material = new MeshStandardMaterial({ map: tex, normalMap: tex });
		applySurfaceExtraShader(material, extra, tex, null, null, tex, null);
		const shader = {
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
			uniforms: {},
		};
		material.onBeforeCompile(shader, {} as never);
		expect(shader.fragmentShader).toContain('vec3 extraRightRaw = cross(-extraView, vec3(0.0, 1.0, 0.0));');
		expect(shader.fragmentShader).toContain('dot(extraRightRaw, extraRightRaw) > 1e-8');
		expect(material.customProgramCacheKey()).toContain('_extra_v3_');
		material.dispose();
		tex.dispose();
	});
});
