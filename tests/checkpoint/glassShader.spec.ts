import { describe, expect, it } from 'vitest';
import {
	Box3,
	BufferGeometry,
	Float32BufferAttribute,
	MeshStandardMaterial,
	Scene,
	ShaderLib,
	Texture,
	Vector3,
	type WebGLRenderer,
} from 'three';
import {
	createGlassMaterial,
	setBottleLiquidCoordinates,
	type FurnitureGlass,
} from '../../src/materials/glass/glassShader.js';
import { setEnvironmentReflection } from '../../src/runtime/environmentLighting.js';

function gazeboGlass(): FurnitureGlass {
	return {
		family: 'glass-lowcost',
		colorMode: 'scene',
		color: [0.27, 0.3, 0.29],
		opacity: 0.1,
		roughnessScale: 0.8,
		roughnessOpacity: -1,
		reflectionOpacity: 0.751405,
		fresnelPower: 0.2,
		baseBlend: 0.3,
		aoIntensity: -1,
		emissive: [0, 0, 0],
		roughnessFresnelIntensity: 0.25,
		roughnessDarken: 0,
		brightness: 1,
		opacityRange: [0, 0],
		opacityFresnel: [0, 0],
		roughnessRange: [0, 0],
		dirtColor: [0, 0, 0],
		dirtIntensity: 0,
	};
}

describe('glassShader environment scaling and haze attenuation', () => {
	it('scales unlit glass ambient/Fresnel terms by live environment tint while leaving emissive unscaled', () => {
		const renderer = {} as WebGLRenderer;
		const scene = new Scene();
		const geometry = new BufferGeometry();
		const material = createGlassMaterial(gazeboGlass(), null, null);
		const shader = {
			uniforms: {} as Record<string, { value: unknown }>,
			vertexShader: ShaderLib.basic.vertexShader,
			fragmentShader: ShaderLib.basic.fragmentShader,
		};

		try {
			material.onBeforeCompile(shader as never, renderer);
			expect(material.customProgramCacheKey()).toContain('furniture_glass_v11_');
			expect(shader.fragmentShader).toContain('vec3 glassMix = diffuseColor.rgb * glassBaseBlend;');
			expect(shader.fragmentShader).toContain('vec3 glassBase = diffuseColor.rgb * glassMix;');
			expect(shader.fragmentShader).toContain('glassRefl * (glassMix + vec3(0.12 * (1.0 - glassBaseBlend)))');
			expect(shader.fragmentShader).toContain('uniform vec3 glassEnvScale;');
			expect(shader.fragmentShader).toContain('glassColor *= glassEnvScale;');
			expect(shader.fragmentShader).toContain(
				'glassColor += glassRoughness * glassRoughnessFresnelIntensity * (glassColor + 0.19 * vec3(glassFresnel) * glassEnvScale);',
			);
			expect(shader.fragmentShader.indexOf('glassColor *= glassEnvScale;')).toBeLessThan(
				shader.fragmentShader.indexOf('glassAlbedoAlpha * glassEmissive'),
			);

			const scale = shader.uniforms.glassEnvScale!.value as Vector3;
			expect(scale.toArray()).toEqual([1, 1, 1]);

			// Unbound renderer stays identity [1, 1, 1]
			material.onBeforeRender(renderer, scene, {} as never, geometry, {} as never, null as never);
			expect(scale.toArray()).toEqual([1, 1, 1]);

			// Midday outdoor
			setEnvironmentReflection(renderer, [1, 1, 1], [1, 1, 1], [0.7, 0.775, 1], [0.2, 0.2, 0.2]);
			scene.environmentIntensity = 3;
			material.onBeforeRender(renderer, scene, {} as never, geometry, {} as never, null as never);
			expect(scale.x).toBeCloseTo(0.84, 5);
			expect(scale.y).toBeCloseTo(0.93, 5);
			expect(scale.z).toBeCloseTo(1.15, 5);

			// Midnight outdoor dims dome reflection instead of glowing cyan
			setEnvironmentReflection(renderer, [1, 1, 1], [1, 1, 1], [0.0656, 0.0708, 0.09], [0.02, 0.02, 0.02]);
			scene.environmentIntensity = 4.5;
			material.onBeforeRender(renderer, scene, {} as never, geometry, {} as never, null as never);
			expect(scale.x).toBeCloseTo(0.11808, 4);
			expect(scale.y).toBeCloseTo(0.12744, 4);
			expect(scale.z).toBeCloseTo(0.162, 4);

			// Studio (zero ground) restores identity
			setEnvironmentReflection(renderer, [1, 1, 1], [1, 1, 1], [1, 1, 1], [0, 0, 0]);
			scene.environmentIntensity = 1;
			material.onBeforeRender(renderer, scene, {} as never, geometry, {} as never, null as never);
			expect(scale.toArray()).toEqual([1, 1, 1]);
		} finally {
			material.dispose();
			geometry.dispose();
		}
	});

	it('applies glassEnvScale across translucency, stained, and closed-liquid modes without breaking bottle validation', () => {
		const tex = new Texture();
		const renderer = {} as WebGLRenderer;
		const scene = new Scene();
		setEnvironmentReflection(renderer, [1, 1, 1], [1, 1, 1], [0.0656, 0.0708, 0.09], [0.02, 0.02, 0.02]);
		scene.environmentIntensity = 4.5;

		const variants: FurnitureGlass[] = [
			{ ...gazeboGlass(), family: 'glass-translucency', colorMode: 'lit-preview' },
			{ ...gazeboGlass(), family: 'glass-stained-translucent', colorMode: 'stained-preview' },
			{
				...gazeboGlass(),
				family: 'glass-stained-home-opaque',
				colorMode: 'stained-home-opaque',
				opacity: 1,
				textureSRGB: [true, false, true, false],
				stainedHome: { uvScale: [1, 1], baseLerp: 0.5 },
			},
			{
				...gazeboGlass(),
				family: 'bottle-liquid-closed',
				colorMode: 'closed-liquid',
				textureSRGB: [true, false, false, false],
				bottleLiquid: { surfaceColor: [0.5, 0.7, 1], level: 0, softEdge: 1, wave: [0, 0] },
			},
		];

		const geometry = new BufferGeometry();
		geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 0, 1, 0, 1, 0, 0], 3));
		setBottleLiquidCoordinates(geometry, new Box3(new Vector3(0, 0, 0), new Vector3(1, 1, 1)));

		try {
			for (const spec of variants) {
				const mat = createGlassMaterial(spec, tex, tex);
				const baseShader = mat instanceof MeshStandardMaterial ? ShaderLib.standard : ShaderLib.basic;
				const shader = {
					uniforms: {} as Record<string, { value: unknown }>,
					vertexShader: baseShader.vertexShader,
					fragmentShader: baseShader.fragmentShader,
				};
				mat.onBeforeCompile(shader as never, renderer);
				expect(shader.fragmentShader).toContain('glassEnvScale');
				if (spec.family === 'glass-translucency' || spec.family === 'glass-stained-home-opaque') {
					expect(mat).toBeInstanceOf(MeshStandardMaterial);
				}
				if (spec.family === 'glass-translucency') {
					expect(shader.fragmentShader).toContain('glassRoughnessRange.y > glassRoughnessRange.x');
				}
				mat.onBeforeRender(renderer, scene, {} as never, geometry, {} as never, null as never);
				const scale = shader.uniforms.glassEnvScale!.value as Vector3;
				expect(scale.x).toBeCloseTo(0.11808, 4);
				if (spec.colorMode === 'closed-liquid') {
					expect(shader.uniforms.bottleCoordinatesReady!.value).toBe(true);
				}
				mat.dispose();
			}
		} finally {
			geometry.dispose();
			tex.dispose();
		}
	});
});
