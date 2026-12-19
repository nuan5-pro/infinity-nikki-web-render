import { describe, expect, it } from 'vitest';
import { DataTexture, MeshStandardMaterial, ShaderLib, type WebGLRenderer } from 'three';
import { createJewelMaterial, type FurnitureJewel } from '../../src/materials/jewel/jewelShader.js';
import { nativeWorldFrameGLSL } from '../../src/materials/nativeWorldFrame.js';

describe('jewel panorama final world frame', () => {
	it('reflects native Y after view inversion without reapplying source geometry rotation', () => {
		const config: FurnitureJewel = {
			family: 'jewel',
			requiredUv: [0],
			alphaMode: 'constant',
			blend: 'opaque',
			alphaCutoff: 0.3333,
			scalars: {},
			colors: {},
			textures: {},
		};

		const material = createJewelMaterial(config, {});

		const shader = {
			vertexShader: ShaderLib.basic.vertexShader,
			fragmentShader: ShaderLib.basic.fragmentShader,
			uniforms: {},
		} as Parameters<typeof material.onBeforeCompile>[0];

		material.onBeforeCompile(shader, {} as WebGLRenderer);

		expect(shader.fragmentShader).toContain(nativeWorldFrameGLSL);
		expect(shader.fragmentShader).toContain('transpose(mat3(viewMatrix))*normalize(viewDirection)');
		expect(shader.fragmentShader).toContain('normalize(furnitureNativeWorld(worldDirection))');
		expect(shader.fragmentShader).not.toContain('vec3(-worldDirection.y,worldDirection.x,worldDirection.z)');
		expect(shader.fragmentShader).toContain('atan(-nativeDirection.x,-nativeDirection.z)');
		expect(shader.fragmentShader).toContain('1.0-acos(clamp(nativeDirection.y,-1.0,1.0))');
		material.dispose();
	});

	it('keeps each source panorama sampler isolated and its HDR scale uniform intact', () => {
		const source = new DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);

		const config: FurnitureJewel = {
			family: 'jewel',
			requiredUv: [0],
			alphaMode: 'constant',
			blend: 'opaque',
			alphaCutoff: 0.3333,
			scalars: {},
			colors: {},
			textures: {
				O: {
					parameter: 'Ref_HDR',
					sRGB: false,
					rgbScale: 8,
					addressX: 'TA_Wrap',
					addressY: 'TA_Wrap',
					mipmaps: true,
					nearest: false,
					cube: true,
				},
			},
		};

		const material = createJewelMaterial(config, { O: source });

		const shader = {
			vertexShader: ShaderLib.basic.vertexShader,
			fragmentShader: ShaderLib.basic.fragmentShader,
			uniforms: {},
		} as Parameters<typeof material.onBeforeCompile>[0];

		material.onBeforeCompile(shader, {} as WebGLRenderer);

		expect(shader.uniforms.jewelO!.value).not.toBe(source);
		expect(shader.uniforms.jewelO!.value.source).toBe(source.source);
		expect(shader.uniforms.jewelScaleO!.value).toBe(8);
		expect(shader.uniforms.jewelO!.value.flipY).toBe(false);
		material.dispose();
		source.dispose();
	});

	it('keeps both distinct crystal emission layers in one pass and coalesces identical samples', () => {
		const config: FurnitureJewel = {
			family: 'opaque-crystal-cube',
			requiredUv: [0],
			alphaMode: 'constant',
			blend: 'opaque',
			alphaCutoff: 0,
			scalars: {},
			colors: { EmissiveTexTiling: [0.5, 0.5, 0, 0] },
			textures: {},
		};
		const shared = createJewelMaterial(config, {});
		const split = createJewelMaterial({
			...config, colors: { ...config.colors, EmissiveTexTiling_2: [1, 1, 0, 0] },
		}, {});
		const compile = (material: typeof shared) => {
			const shader = {
				vertexShader: ShaderLib.basic.vertexShader,
				fragmentShader: ShaderLib.basic.fragmentShader,
				uniforms: {},
			};
			material.onBeforeCompile(shader, {} as WebGLRenderer);
			return shader.fragmentShader;
		};

		expect(compile(shared).match(/texture2D\(jewelT,emissionUV/g)).toHaveLength(1);
		const fragment = compile(split);
		expect(fragment.match(/texture2D\(jewelT,emissionUV/g)).toHaveLength(2);
		expect(fragment).toContain('emissionUV*jEmissiveTexTiling_2.xy+flowOffset');
		expect(split.forceSinglePass).toBe(true);
		expect(split.customProgramCacheKey()).not.toBe(shared.customProgramCacheKey());
		split.dispose();
		shared.dispose();
	});

	it('keeps DX +dP/dv handedness across derivative and native frames and deduplicates matching samplers', () => {
		const source = new DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
		const tex = (parameter: string, rgbScale = 1) => ({
			parameter,
			sRGB: false,
			rgbScale,
			addressX: 'TA_Wrap',
			addressY: 'TA_Wrap',
			mipmaps: true,
			nearest: false,
			cube: false,
		});
		const config: FurnitureJewel = {
			family: 'opal',
			requiredUv: [0],
			alphaMode: 'constant',
			blend: 'opaque',
			alphaCutoff: 0,
			scalars: {},
			colors: {},
			opal: { parallax: true, heightGradient: false },
			textures: { N: tex('Normal', 1), N1: tex('Detail', 4) },
		};
		const material = createJewelMaterial(config, { N: source, N1: source });
		const shader = {
			vertexShader: ShaderLib.basic.vertexShader,
			fragmentShader: ShaderLib.basic.fragmentShader,
			uniforms: {},
		} as Parameters<typeof material.onBeforeCompile>[0];
		material.onBeforeCompile(shader, {} as WebGLRenderer);

		expect(shader.fragmentShader).toContain('mat3(vJewelTangent, -cross(vJewelNormal,vJewelTangent)*vJewelHandedness, vJewelNormal)');
		expect(shader.fragmentShader).not.toContain('xy.y = -xy.y');
		expect(shader.fragmentShader).toContain('#define jewelN1 jewelN');
		expect(shader.uniforms.jewelScaleN!.value).toBe(1);
		expect(shader.uniforms.jewelScaleN1!.value).toBe(4);
		expect(material.customProgramCacheKey()).toContain('N1=N');
		material.dispose();
		source.dispose();
	});

	it('uses lit PBR with hue-preserving compression for opaque-crystal-cube and jewelry-matcap, and alpha channel for jewelry-r-a', () => {
		const baseConfig: FurnitureJewel = {
			family: 'opaque-crystal-cube',
			requiredUv: [0],
			alphaMode: 'constant',
			blend: 'opaque',
			alphaCutoff: 0,
			scalars: {},
			colors: {},
			textures: {},
		};
		const compileStd = (material: ReturnType<typeof createJewelMaterial>) => {
			const shader = {
				vertexShader: ShaderLib.standard.vertexShader,
				fragmentShader: ShaderLib.standard.fragmentShader,
				uniforms: {},
			} as Parameters<typeof material.onBeforeCompile>[0];
			material.onBeforeCompile(shader, {} as WebGLRenderer);
			return shader.fragmentShader;
		};

		const cube = createJewelMaterial(baseConfig, {});
		const matcap = createJewelMaterial({ ...baseConfig, family: 'jewelry-matcap' }, {});
		const jewelryRA = createJewelMaterial({ ...baseConfig, family: 'jewelry-ornament', alphaMode: 'jewelry-r-a', blend: 'translucent' }, {});
		const blueTrans = createJewelMaterial({ ...baseConfig, family: 'blue-crystal-translucent', blend: 'translucent' }, {});

		try {
			expect(cube).toBeInstanceOf(MeshStandardMaterial);
			expect(matcap).toBeInstanceOf(MeshStandardMaterial);
			expect(cube.customProgramCacheKey()).toContain('jewel-native-6:');

			const cubeFrag = compileStd(cube);
			expect(cubeFrag).toContain('jewelClampPreserveHue');
			expect(cubeFrag).toContain('body *= mix(vec3(0.42),vec3(1.12),cubeMod/(0.65+cubeMod));');
			expect(cubeFrag).toContain('vec3 cubeEm = max(emission,vec3(0.0))*0.28;');

			const matcapFrag = compileStd(matcap);
			expect(matcapFrag).toContain('jJewel_Emissive*0.14');
			expect(matcapFrag).toContain('matcapEm/(1.0+matcapEmPeak*1.15)');

			const raFrag = compileStd(jewelryRA);
			expect(raFrag).toContain('secondSample.a');

			const blueFrag = compileStd(blueTrans);
			expect(blueFrag).toContain('0.22*pow(max(1.0-crystalFacing,0.0),2.8)');
		} finally {
			cube.dispose();
			matcap.dispose();
			jewelryRA.dispose();
			blueTrans.dispose();
		}
	});
});
