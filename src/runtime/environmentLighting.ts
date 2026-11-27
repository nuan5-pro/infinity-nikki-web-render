import { Color, MeshStandardMaterial, ShaderChunk, type Material, type WebGLRenderer } from 'three';
import { outputUniforms } from './lighting.js';

type RGB = readonly [number, number, number];

const states = new WeakMap<
	WebGLRenderer,
	{
		general: { value: Color };
		water: { value: Color };
		ground: { value: Color };
		diffuseWeight: { value: number };
	}
>();
const configured = new WeakSet<Material>();

function uniforms(renderer: WebGLRenderer) {
	let state = states.get(renderer);
	if (!state) {
		state = {
			general: { value: new Color(1, 1, 1) },
			water: { value: new Color(1, 1, 1) },
			ground: { value: new Color(0, 0, 0) },
			diffuseWeight: { value: 1 },
		};
		states.set(renderer, state);
	}

	return state;
}

export function setEnvironmentReflection(
	renderer: WebGLRenderer,
	general: RGB,
	water: RGB,
	sky: RGB = [1, 1, 1],
	ground: RGB = [0, 0, 0],
): void {
	const state = uniforms(renderer);
	state.general.value.setRGB(general[0] * sky[0], general[1] * sky[1], general[2] * sky[2]);
	state.water.value.setRGB(water[0] * sky[0], water[1] * sky[1], water[2] * sky[2]);
	state.ground.value.setRGB(ground[0], ground[1], ground[2]);
}

/** The light rig supplies outdoor diffuse fill. */
export function setEnvironmentDiffuseWeight(renderer: WebGLRenderer, weight: number): void {
	uniforms(renderer).diffuseWeight.value = weight;
}

/** Apply the source SLW tint to environment reflections. */
export function applyEnvironmentLighting<T extends Material>(material: T): T {
	if (!(material instanceof MeshStandardMaterial) || configured.has(material)) return material;

	configured.add(material);

	const compile = material.onBeforeCompile;
	// Capture the source program key before replacing its compile hook.
	const cacheKey = material.customProgramCacheKey();
	const water = material.userData.water?.family === 'single-layer-water';
	material.onBeforeCompile = function (shader, renderer) {
		compile.call(this, shader, renderer);
		Object.assign(shader.uniforms, outputUniforms(renderer));

		const marker = '#include <envmap_physical_pars_fragment>';
		if (!shader.fragmentShader.includes(marker)) return;

		const state = uniforms(renderer);
		shader.uniforms.editorEnvironmentSpecularTint = state[water ? 'water' : 'general'];
		shader.uniforms.editorEnvironmentDiffuseWeight = state.diffuseWeight;
		if (!water) shader.uniforms.editorEnvironmentGround = state.ground;

		const radiance = 'return envMapColor.rgb * envMapIntensity * editorEnvironmentSpecularTint;';
		const groundBounce = `
			// Smooth the ground horizon over the approximate GGX lobe width.
			float groundWidth = max(roughness * roughness, 1e-4);
			float groundWeight = 1.0 - smoothstep(-groundWidth, groundWidth, reflectVec.z);
			if (groundWeight > 0.0 && any(greaterThan(editorEnvironmentGround, vec3(0.0)))) {
				// Home probes use diffuse irradiance / PI for the untraced rough
				// specular lobe. Here the sky PMREM's diffuse mip stands in for
				// traced scene irradiance, only over the missing lower hemisphere.
				float roughProbeWeight = saturate((roughness - 0.15) / 0.10);
				vec3 localRadiance = editorEnvironmentGround;
				if (roughProbeWeight > 0.0) {
					vec3 worldNormal = inverseTransformDirection(normal, viewMatrix);
					vec3 skyIrradianceOverPi = textureCubeUV(envMap, envMapRotation * worldNormal, 1.0).rgb;
					localRadiance += skyIrradianceOverPi * envMapIntensity * editorEnvironmentSpecularTint * roughProbeWeight;
				}
				return envMapColor.rgb * envMapIntensity * editorEnvironmentSpecularTint + groundWeight * localRadiance;
			}
			${radiance}`;
		shader.fragmentShader = shader.fragmentShader.replace(
			marker,
			'uniform vec3 editorEnvironmentSpecularTint;\nuniform float editorEnvironmentDiffuseWeight;\n' +
				(water ? '' : 'uniform vec3 editorEnvironmentGround;\n') +
				ShaderChunk.envmap_physical_pars_fragment
					.replace(
						'vec3 getIBLIrradiance( const in vec3 normal ) {',
						'$&\n\n\t\tif ( editorEnvironmentDiffuseWeight == 0.0 ) return vec3( 0.0 );',
					)
					.replace(
						'return PI * envMapColor.rgb * envMapIntensity;',
						'return PI * envMapColor.rgb * envMapIntensity * editorEnvironmentDiffuseWeight;',
					)
					.replace(
						'return envMapColor.rgb * envMapIntensity;',
						water ? radiance : groundBounce,
					),
		);
		if (!water && !material.transparent) {
			// Home's wide rough-specular lobe uses local irradiance / PI.
			// Without scene tracing the home's existing SH probe is a better
			// incident field for rough dielectrics than the unobstructed sky.
			shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
#if defined(USE_LIGHT_PROBES) && defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV) && defined(RE_IndirectSpecular) && !defined(EDITOR_METAL_ONLY_IBL)
if (any(greaterThan(editorEnvironmentGround, vec3(0.0))) && material.metalness < 1.0 && material.roughness > 0.15) {
	float probeWeight = (1.0 - material.metalness) * saturate((material.roughness - 0.15) / 0.10);
	vec3 probeRadiance = max(getLightProbeIrradiance(lightProbe, geometryNormal), vec3(0.0)) * RECIPROCAL_PI;
	radiance = mix(radiance, probeRadiance, probeWeight);
}
#endif`);
		}
	};
	material.customProgramCacheKey = () => `${cacheKey}_environment_lighting_${water ? 'slw_v4' : 'general_v6'}`;
	return material;
}
