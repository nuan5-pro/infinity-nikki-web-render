import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	AddEquation,
	BufferGeometry,
	CustomBlending,
	DoubleSide,
	Float32BufferAttribute,
	FrontSide,
	Matrix3,
	Matrix4,
	Mesh,
	MeshStandardMaterial,
	OneFactor,
	OneMinusSrcAlphaFactor,
	PerspectiveCamera,
	RepeatWrapping,
	Scene,
	ShaderLib,
	Texture,
	Vector3,
	type WebGLRenderer,
} from 'three';
import sourceSLW from './fixtures/waterSLWFountain.json';
import { applyGeometryTransform } from '../../src/furniture/geometry.js';
import {
	assertWaterSLWGeometry,
	type WaterSLW,
} from '../../src/materials/water/waterSLW.js';
import {
	createWaterMaterial,
	estimateWaterBedDepth,
	readFurnitureWater,
	type FurnitureWater,
} from '../../src/materials/water/waterShader.js';
import { createMaterialClock, installMaterialClock } from '../../src/runtime/materialClock.js';

const slw = sourceSLW as WaterSLW;

afterEach(() => {
	vi.unstubAllGlobals();
});

function config(): FurnitureWater {
	return {
		core: 'slw',
		family: 'single-layer-water',
		absorption: [0.0027, 0.0022, 0.0019],
		scattering: [0.00002, 0.00004, 0.00004],
		proxyDepth: 20,
		transmittance: 1,
		baseAlpha: 1,
		alphaBlend: 0,
		alphaPower: 1,
		alphaFresnel: [0, 1],
		tint: [1, 1, 1],
		emissive: [0, 0, 0],
		textureSRGB: [false, false, false, false],
		textureMipmaps: [false, true, true, false],
		color: [0.056901, 0.122878, 0.130208],
		baseBrightness: 1,
		basePower: 1,
		opacity: [0.04, 0.04],
		coverage: 0.016,
		metalness: 0,
		roughness: 0.04,
		f0: 0.0204,
		normalStrength: 0,
		uv: [1, 1, 0, 0],
		normalUv: [1, 1, 0, 0],
		flow: [0, 0],
		normalFlow: [0, 0],
		ripple: [0, 0],
		slw,
	};
}

function geometry() {
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 0, 1], 3));
	geometry.setAttribute('normal', new Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
	geometry.setAttribute('tangent', new Float32BufferAttribute([1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1], 4));
	return geometry;
}

describe('production SLW integration', () => {
	it('applies UE5 depth-attenuated nature-pool dust mask, dielectric surface Fresnel, and single-ray Beer-Lambert optical path', () => {
		const source: FurnitureWater = {
			...config(),
			core: 'nature-pool',
			metalness: 0.2,
			slw: undefined,
			nature: {
				dustUv: [0.5, 0.5, 0.25, 0.25],
				dustSpeed: [0, 0],
				dustBrightness: 3,
				noise: [5, 0.1, 2],
				nebulaUv: [1, 1, 0.259204, 0.80936],
				nebulaBrightness: 0.2,
				flowUv: [1.5, 1.5, 0, 0],
				flow: [0.23, -0.3, 1.4, 7],
				hue: 69.115038,
				circle: [0.990118, 1.519165, 0.76923077, 1.3],
				depth: [0.000985821, 2, 0.002, 0.032769],
				opacity: 0.2,
				surfaceOpacity: [-9.885799, 0.85],
				anisotropy: 0,
			},
		};

		const texture = new Texture();
		const material = createWaterMaterial(source, texture, texture, undefined, texture, texture);

		const shader = {
			uniforms: {} as Record<string, { value: unknown }>,
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
		};

		material.onBeforeCompile(shader as never, undefined as never);
		expect(material.metalness).toBe(0);
		expect(shader.uniforms.waterSourceMetalness!.value).toBe(0.2);
		expect(shader.fragmentShader).toContain('material.specularColorBlended = vec3(waterEffF0);');
		expect(shader.fragmentShader).toContain('material.specularF90 = clamp(waterEffF0 / 0.0204, 0.25, 1.0);');
		expect(shader.fragmentShader).toContain('(1.0 - waterSourceMetalness)');
		expect(shader.fragmentShader).toContain('float waterDepthVert = max(waterSampleBedDepth(vWaterLocalXY, waterEffectiveDepth), 0.0);');
		expect(shader.fragmentShader).toContain('float waterDepthRay = waterDepthVert / max(waterCos, 0.45);');
		expect(shader.fragmentShader).toContain('vec3 waterTransEye = exp(-waterDepthRay * waterExtinction);');
		expect(shader.fragmentShader).toContain('vec3 waterTransmission = waterTransEye;');
		expect(shader.fragmentShader).toContain(
			'float waterDustDepthFade = min(waterSafePow(waterDepthVert * waterDustDepth.x, waterDustDepth.y), 1.0);',
		);
		expect(shader.fragmentShader).toContain('float waterDustMask = waterCircleMask * waterDustDepthFade * waterNatureEdge;');
		expect(shader.fragmentShader).toContain(
			'waterSourceCoverage = clamp(mix(waterSurfaceOpacity.x, waterSurfaceOpacity.y, waterNatureEdge), 0.0, 1.0);',
		);
		expect(shader.fragmentShader).toContain('waterCoverage = 1.0 - waterTransmissionScalar;');
		expect(shader.fragmentShader).not.toContain('waterCoverage = clamp(waterSurfaceOpacity.y');
		expect(shader.fragmentShader).not.toContain('waterRimDepth');
		expect(shader.fragmentShader).toContain('(waterHueRgb + waterFlowRgb) * (waterDustRgb + waterFlowRgb) * waterDustMask * waterDustOpacity');
		expect(shader.fragmentShader).toContain('waterSecondPhase');
		expect(shader.fragmentShader).not.toMatch(/waterSceneDepth|waterHasScene/);
		expect(material.normalMap).toBeNull();
		material.dispose();
	});

	it('uses premultiplied SLW blending and Fresnel-preserving body scatter for core=default single-layer-water', () => {
		const source: FurnitureWater = {
			...config(),
			core: 'default',
			slw: undefined,
			absorption: [0, 0, 0],
			scattering: [0, 0, 0],
			color: [0.045, 0.095, 0.13],
			opacity: [0.16, 0.64],
			coverage: 1,
			transmittance: 0,
		};
		const material = createWaterMaterial(source, null, null);
		const shader = {
			uniforms: {} as Record<string, { value: unknown }>,
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
		};
		material.onBeforeCompile(shader as never, undefined as never);
		expect(material.blending).toBe(CustomBlending);
		expect(material.blendSrc).toBe(OneFactor);
		expect(material.blendDst).toBe(OneMinusSrcAlphaFactor);
		expect(material.premultipliedAlpha).toBe(true);
		expect(material.metalness).toBe(0);
		expect(shader.fragmentShader).toContain('material.specularF90 = clamp(waterEffF0 / 0.0204, 0.25, 1.0);');
		expect(shader.fragmentShader).toContain('float waterDefaultBodyAlpha = waterOpacity.x * 0.30;');
		expect(shader.fragmentShader).toContain('vec3 waterDefaultPremult = waterDefaultBody + waterDefaultReflection;');
		expect(shader.fragmentShader).toContain('#ifndef USE_SHADOWMAP');
		expect(shader.fragmentShader).toContain('outgoingLight = waterDefaultPremult;');
		expect(shader.fragmentShader).not.toContain('#include <premultiplied_alpha_fragment>');
		material.dispose();
	});

	it('uses premultiplied alpha blending without double premultiplication to preserve SLW specular highlights', () => {
		const texture = new Texture();
		const material = createWaterMaterial(config(), null, texture, undefined, texture);

		const shader = {
			uniforms: {} as Record<string, { value: unknown }>,
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
		};

		material.onBeforeCompile(shader as Parameters<typeof material.onBeforeCompile>[0], undefined as never);
		expect(material.blending).toBe(CustomBlending);
		expect(material.blendEquation).toBe(AddEquation);
		expect(material.blendSrc).toBe(OneFactor);
		expect(material.blendDst).toBe(OneMinusSrcAlphaFactor);
		expect(material.blendEquationAlpha).toBe(AddEquation);
		expect(material.blendSrcAlpha).toBe(OneFactor);
		expect(material.blendDstAlpha).toBe(OneMinusSrcAlphaFactor);
		expect(material.premultipliedAlpha).toBe(true);

		expect(shader.uniforms.waterHasScene).toBeUndefined();
		expect(shader.fragmentShader).not.toMatch(/waterSceneColor|waterSceneDepth|waterHasScene/);
		expect(shader.fragmentShader).toContain('waterDestination = waterVisibility * waterTransmission;');
		expect(shader.fragmentShader).toContain('waterVolumeIncoming * waterScatter * (1.0 - waterFresnel) * waterVisibility');
		expect(shader.fragmentShader).not.toContain('waterReflection *= waterNativeAlpha;');
		expect(shader.fragmentShader).toContain('outgoingLight = waterPremultiplied;');
		expect(shader.fragmentShader).not.toContain('waterPremultiplied / waterCoverage');
		expect(shader.fragmentShader).not.toContain('#include <premultiplied_alpha_fragment>');
		expect(shader.fragmentShader).toContain('fogColor * gl_FragColor.a');
		expect(shader.fragmentShader).toContain('waterDirectionalScatter += directLight.color * waterSchlickPhase(');
		expect(shader.fragmentShader).toContain('#include <tonemapping_fragment>');
		expect(material.visible).toBe(true);
		material.dispose();
	});

	it('schedules next-frame invalidation in demand-render mode when water animation is active', () => {
		const callbacks: Array<() => void> = [];
		vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
			callbacks.push(cb);
			return callbacks.length;
		});
		vi.stubGlobal('cancelAnimationFrame', vi.fn());

		const texture = new Texture();
		const material = createWaterMaterial(config(), null, texture, undefined, texture);
		const renderer = { getRenderTarget: () => null } as unknown as WebGLRenderer;
		const onAnimate = vi.fn();
		const clock = createMaterialClock(() => 1, true);
		const cleanup = installMaterialClock(renderer, clock, onAnimate);
		const mesh = new Mesh(geometry(), material);

		try {
			material.onBeforeRender(renderer, new Scene(), new PerspectiveCamera(), mesh.geometry, mesh, null as never);
			expect(callbacks).toHaveLength(1);
			callbacks[0]!();
			expect(onAnimate).toHaveBeenCalledTimes(1);

			clock.setEnabled(false);
			material.onBeforeRender(renderer, new Scene(), new PerspectiveCamera(), mesh.geometry, mesh, null as never);
			expect(callbacks).toHaveLength(1);
		} finally {
			cleanup();
			material.dispose();
			mesh.geometry.dispose();
			texture.dispose();
		}
	});

	it('validates the optional SLW domain without changing other water programs', () => {
		expect(readFurnitureWater(config())).not.toBeNull();
		expect(readFurnitureWater({ ...config(), core: 'common-trans' })).toBeNull();
		expect(() => createWaterMaterial(config(), null, new Texture(), undefined, null)).toThrow(/both captured/);

		const basic = { ...config(), slw: undefined };
		const flat = createWaterMaterial(basic, null, null);
		expect(flat.customProgramCacheKey()).toContain('furniture_water_v9_slw');
		flat.dispose();
	});

	it('routes real wave samplers into lighting rather than normalMap/ORM material fields', () => {
		const texture = new Texture();
		const material = createWaterMaterial(config(), null, texture, new MeshStandardMaterial(), texture);

		const shader = {
			uniforms: {} as Record<string, { value: unknown }>,
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
		};

		material.onBeforeCompile(shader as Parameters<typeof material.onBeforeCompile>[0], undefined as never);
		expect(material.normalMap).toBeNull();
		expect(material.roughnessMap).toBeNull();
		expect(material.customProgramCacheKey()).toBe(
			'local_optics_v27_wave_false_caustics_false_furniture_water_slw_v2_slw_true_true_localvf-frame-v1',
		);
		expect(shader.fragmentShader).toContain('vec3 waterReflection = waterDirectSpec * waterHorizonVis + reflectedLight.indirectSpecular * waterSkyReflectScale;');
		expect(shader.uniforms.waterSLWDetailIntensity!.value).toEqual([11, 1]);
		expect((shader.uniforms.waterSLWBaseNormal!.value as Texture).wrapS).toBe(RepeatWrapping);
		expect(shader.vertexShader).toContain('waterSLWWorldMatrix * instanceMatrix');
		expect(shader.vertexShader).toContain('waterSLWWorldMatrix * batchingMatrix');
		expect(shader.vertexShader).toContain('cross(cross(objectNormal, tangent.xyz), objectNormal)');
		expect(shader.vertexShader).toContain('max(length(waterSLWWorldMatrix[0].xyz), 0.00001)');
		expect(shader.vertexShader).not.toContain('transpose(inverse(waterSLWLinear))');
		expect(shader.vertexShader).toContain('-waterSLWParity * tangent.w');
		expect(shader.fragmentShader).toContain('-cross(vWaterSLWNormalUE, vWaterSLWTangentUE) * vWaterSLWBitangentSign');
		expect(shader.fragmentShader).not.toContain('normalize(vWaterSLWTangentUE)');
		expect(shader.fragmentShader).toContain('waterSLWWaveNormal(vWaterWorldCm, waterCameraUE, waterViewUE, waterSourceTBN, waterTime)');
		expect(shader.fragmentShader).not.toContain('waterCommonWaveNormal');
		expect(shader.vertexShader).not.toContain('waterCenterPosition');
		material.dispose();
	});

	it('checks source position, normal and tangent stream existence and shape in O(1)', () => {
		const mesh = geometry();
		expect(() => assertWaterSLWGeometry(mesh)).not.toThrow();

		mesh.deleteAttribute('tangent');
		expect(() => assertWaterSLWGeometry(mesh)).toThrow(/source tangent/);

		const wrongSize = geometry();
		wrongSize.setAttribute('tangent', new Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0], 3));
		expect(() => assertWaterSLWGeometry(wrongSize)).toThrow(/source tangent/);

		const missingNormal = geometry();
		missingNormal.deleteAttribute('normal');
		expect(() => assertWaterSLWGeometry(missingNormal)).toThrow(/source normal/);
	});

	it('honors captured SLW culling without changing other water sides', () => {
		const source = new MeshStandardMaterial({ side: DoubleSide });
		source.userData.render = { twoSided: false };

		const texture = new Texture();
		const native = createWaterMaterial(config(), null, texture, source, texture);
		expect(native.side).toBe(FrontSide);

		const basic = createWaterMaterial({ ...config(), slw: undefined }, null, null, source);
		expect(basic.side).toBe(DoubleSide);
		source.userData.render.twoSided = true;

		const twoSided = createWaterMaterial(config(), null, texture, source, texture);
		expect(twoSided.side).toBe(DoubleSide);
		for (const material of [native, basic, twoSided, source]) material.dispose();
	});

	it('wires caustics into SLW while omitting unavailable depth transport', () => {
		const texture = new Texture();
		const source = config();
		source.opticalDepth = { edgeScale: 33.231506, edgePower: 1.748281, waterTrans: 0.3 };
		source.caustics = {
			causticsProject: [0, 0, 1 / 180],
			causticsAtlas: [4, 4, 0.5, 1 / 70],
			brightness: 15,
		};
		expect(readFurnitureWater(source)).not.toBeNull();
		expect(readFurnitureWater({ ...source, slw: undefined })).toBeNull();
		expect(readFurnitureWater({ ...source, core: 'common-trans' })).toBeNull();
		expect(readFurnitureWater({ ...source, opticalDepth: { ...source.opticalDepth, waterTrans: 1.5 } })).not.toBeNull();
		expect(
			readFurnitureWater({
				...source,
				opticalDepth: { ...source.opticalDepth, edgePower: -0.16638 },
			}),
		).not.toBeNull();

		const material = createWaterMaterial(source, null, texture, undefined, texture, undefined, texture);

		const shader = {
			uniforms: {} as Record<string, { value: unknown }>,
			vertexShader: ShaderLib.standard.vertexShader,
			fragmentShader: ShaderLib.standard.fragmentShader,
		};

		material.onBeforeCompile(shader as Parameters<typeof material.onBeforeCompile>[0], undefined as never);
		expect(material.customProgramCacheKey()).toContain('local_optics_v27_wave_false_caustics_true_furniture_water_slw_v3_');
		expect(shader.fragmentShader).not.toContain('waterLocalBehind');
		expect(shader.fragmentShader).not.toContain('waterRayDepth');
		expect(shader.fragmentShader).toContain('waterDepthRay');
		expect(shader.fragmentShader).toContain('waterSpecEdge');
		expect(shader.fragmentShader).toContain('waterCoverage = 1.0 - waterTransmissionScalar;');
		expect(shader.fragmentShader).toContain('waterNatureColorScaleBehindWater(');
		expect(shader.fragmentShader).not.toContain('waterCommonCausticsEmission(');
		expect(shader.uniforms.waterNatureCausticsBrightness!.value).toBe(15);
		expect(shader.uniforms.waterDepthTrans!.value).toBe(0.3);
		material.dispose();
	});

	it('retains original handedness under baked mirrors and remaining instance/model reflection', () => {
		const mesh = geometry();
		// Original native frame T=+X,N=+Z,B=+Y; CUE stores SwapYZ(T/N), w=+1.
		const mirror = new Matrix4().makeScale(-1, 1, 1);
		applyGeometryTransform(mesh, mirror);
		expect(mesh.getAttribute('tangent').getW(0)).toBe(-1);

		const instance = new Matrix4().makeRotationZ(0.4).scale(new Vector3(2, 3, 4));
		const model = new Matrix4().makeScale(1, -1, 1);
		const world = model.clone().multiply(instance);
		const rotation = new Matrix3().setFromMatrix4(world);
		for (let column = 0; column < 3; column++) {
			const offset = column * 3;
			const length = Math.max(Math.hypot(...rotation.elements.slice(offset, offset + 3)), 0.00001);
			for (let row = 0; row < 3; row++) rotation.elements[offset + row] /= length;
		}

		const localN = new Vector3().fromBufferAttribute(mesh.getAttribute('normal'), 0);
		const localT = new Vector3().fromBufferAttribute(mesh.getAttribute('tangent'), 0);
		const repairedT = new Vector3().crossVectors(new Vector3().crossVectors(localN, localT), localN);
		const n = localN.applyMatrix3(rotation);
		const t = repairedT.applyMatrix3(rotation);
		const b = new Vector3()
			.crossVectors(n, t)
			.multiplyScalar(-Math.sign(world.determinant()) * mesh.getAttribute('tangent').getW(0))
			.normalize();
		const nativeSwappedB = new Vector3(0, 0, 1).transformDirection(world.clone().multiply(mirror));
		expect(b.distanceTo(nativeSwappedB)).toBeLessThan(1e-6);
		expect(Math.abs(n.dot(t))).toBeLessThan(1e-6);
		expect(Math.abs(n.dot(b))).toBeLessThan(1e-6);
	});

	it('removes positive column scales before local cross-cross transport without normalizing its magnitudes', () => {
		const n = new Vector3(0.2, 0.3, 0.9);
		const t = new Vector3(0.7, -0.1, 0.25);
		const repaired = new Vector3().crossVectors(new Vector3().crossVectors(n, t), n);
		const rotation = new Matrix4().makeRotationZ(0.4);
		const scaled = rotation.clone().scale(new Vector3(2, 3, 4));
		const unscaled = new Matrix3().setFromMatrix4(scaled);
		for (let column = 0; column < 3; column++) {
			const offset = column * 3;
			const length = Math.max(Math.hypot(...unscaled.elements.slice(offset, offset + 3)), 0.00001);
			for (let row = 0; row < 3; row++) unscaled.elements[offset + row] /= length;
		}

		const expectedN = n.clone().applyMatrix4(rotation);
		const expectedT = repaired.clone().applyMatrix4(rotation);
		expect(n.clone().applyMatrix3(unscaled).distanceTo(expectedN)).toBeLessThan(1e-12);
		expect(repaired.clone().applyMatrix3(unscaled).distanceTo(expectedT)).toBeLessThan(1e-12);
		expect(expectedN.length()).toBeCloseTo(n.length(), 12);
		expect(expectedT.length()).toBeCloseTo(repaired.length(), 12);

		const incorrectN = n.clone().applyMatrix3(new Matrix3().getNormalMatrix(scaled)).normalize();
		expect(incorrectN.distanceTo(expectedN.clone().normalize())).toBeGreaterThan(0.1);
	});

	it('estimates real vertical bed depth from solid geometry under the water footprint while ignoring pedestals and vertical waterfalls', () => {
		const pool = new BufferGeometry();
		pool.setAttribute(
			'position',
			new Float32BufferAttribute(
				[
					0, 0, 100, 200, 0, 100, 200, 200, 100,
					0, 0, 100, 200, 200, 100, 0, 200, 100,
					0, 0, 70, 200, 0, 70, 200, 200, 70,
					0, 0, 70, 200, 200, 70, 0, 200, 70,
					0, 0, 0, 200, 0, 0, 200, 200, 0,
					0, 0, 0, 200, 200, 0, 0, 200, 0,
				],
				3,
			),
		);
		pool.addGroup(0, 6, 0);
		pool.addGroup(6, 12, 1);
		expect(estimateWaterBedDepth(pool, 0, 20)).toBeCloseTo(30, 3);
		expect(estimateWaterBedDepth(pool, 0, 99)).toBeCloseTo(30, 3);
		pool.dispose();

		const waterfall = new BufferGeometry();
		waterfall.setAttribute(
			'position',
			new Float32BufferAttribute(
				[
					0, 0, 0, 100, 0, 0, 100, 100, 120,
					0, 0, -20, 100, 0, -20, 100, 100, -20,
				],
				3,
			),
		);
		waterfall.addGroup(0, 3, 0);
		waterfall.addGroup(3, 3, 1);
		expect(estimateWaterBedDepth(waterfall, 0, 20)).toBe(20);
		waterfall.dispose();
	});
});
