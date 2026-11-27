import {
	AdditiveBlending,
	LinearFilter,
	LinearMipmapLinearFilter,
	MeshBasicMaterial,
	NoColorSpace,
	RepeatWrapping,
	SRGBColorSpace,
	Vector2,
	Vector3,
	Vector4,
	type Texture,
} from 'three';

type Vec2 = [number, number];
type Vec3 = [number, number, number];
type Vec4 = [number, number, number, number];

interface Layer {
	uv: [Vec4, Vec4, Vec4];
	noise: Vec3;
	refine: Vec4;
	source: Vec4;
	layerMask: Vec4;
	mask: Vec4;
	base: Vec2;
	second: Vec3;
	tint: Vec3;
	strength: number;
}

const layerRoles = [['D', 'O', 'T'], ['D1', 'O1', 'N1'], ['D2', 'O2', 'N2']] as const;
const roles = [...layerRoles.flat(), 'B', 'M'] as const;

export interface FurnitureEffectMulti {
	layers: [Layer, Layer, Layer];
	textures: Record<(typeof roles)[number], { srgb: boolean; mipmaps: boolean }>;
	noise: Vec3;
	maskUv: Vec4;
	opacity: number;
	viewFade: Vec3;
	radial?: { origin: Vec3; range: Vec2 };
}

function finiteVector(value: unknown, size: number): boolean {
	return Array.isArray(value) && value.length === size && value.every(Number.isFinite);
}

export function readFurnitureEffectMulti(value: unknown): FurnitureEffectMulti | null {
	if (!value || typeof value !== 'object') return null;

	const multi = value as FurnitureEffectMulti;
	if (!Array.isArray(multi.layers) || multi.layers.length !== 3 ||
		!finiteVector(multi.noise, 3) || !finiteVector(multi.maskUv, 4) || !finiteVector(multi.viewFade, 3) ||
		!Number.isFinite(multi.opacity) || multi.opacity < 0) return null;
	if (multi.radial !== undefined && (!multi.radial || !finiteVector(multi.radial.origin, 3) ||
		!finiteVector(multi.radial.range, 2) || multi.radial.range[1] <= multi.radial.range[0])) return null;
	for (const layer of multi.layers) {
		if (!layer || !Array.isArray(layer.uv) || layer.uv.length !== 3 || !layer.uv.every((uv) => finiteVector(uv, 4)) ||
			!finiteVector(layer.noise, 3) || !finiteVector(layer.refine, 4) || !finiteVector(layer.source, 4) ||
			!finiteVector(layer.layerMask, 4) || !finiteVector(layer.mask, 4) || !finiteVector(layer.base, 2) ||
			!finiteVector(layer.second, 3) || !finiteVector(layer.tint, 3) ||
			!Number.isFinite(layer.strength) || layer.refine[0] < 0 || layer.mask[0] < 0) return null;
	}
	for (const role of roles) {
		const texture = multi.textures?.[role];
		if (!texture || typeof texture.srgb !== 'boolean' || typeof texture.mipmaps !== 'boolean') return null;
	}

	return multi;
}

const varyings = `
varying vec2 vFxUv;
varying vec3 vFxViewPosition;
varying vec3 vFxViewNormal;
`;

export function createEffectMultiMaterial(config: FurnitureEffectMulti, inputs: Partial<Record<string, Texture | null>>): MeshBasicMaterial {
	if (roles.some((role) => !inputs[role])) throw new Error('Additive effect requires its original layer textures');

	const material = new MeshBasicMaterial({
		transparent: true, depthWrite: false, blending: AdditiveBlending, forceSinglePass: true,
	});
	const textures = roles.map((role) => {
		const texture = inputs[role]!.clone();
		const { srgb, mipmaps } = config.textures[role];
		texture.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
		texture.wrapS = texture.wrapT = RepeatWrapping;
		texture.magFilter = LinearFilter;
		texture.minFilter = mipmaps ? LinearMipmapLinearFilter : LinearFilter;
		texture.generateMipmaps = mipmaps;
		texture.needsUpdate = true;
		return texture;
	});
	material.addEventListener('dispose', () => textures.forEach((texture) => texture.dispose()));

	material.onBeforeCompile = (shader) => {
		let declarations = '';
		const uniform = (type: string, name: string, value: unknown) => {
			declarations += `uniform ${type} ${name};\n`;
			shader.uniforms[name] = { value };
		};
		roles.forEach((role, index) => uniform('sampler2D', `fx${role}`, textures[index]));
		uniform('vec3', 'fxNoise', new Vector3(...config.noise));
		uniform('vec4', 'fxMaskUv', new Vector4(...config.maskUv));
		uniform('float', 'fxOpacity', config.opacity);
		uniform('vec3', 'fxViewFade', new Vector3(...config.viewFade));
		if (config.radial) {
			const [x, y, z] = config.radial.origin;
			uniform('vec3', 'fxOrigin', new Vector3(x, -y, z));
			uniform('vec2', 'fxRadialRange', new Vector2(...config.radial.range));
		}
		const layers = config.layers.map((layer, index) => {
			const [base, second, mask] = layerRoles[index]!;
			const name = (suffix: string) => `fxLayer${index}${suffix}`;
			for (const [i, field] of ['BaseUv', 'SecondUv', 'MaskUv'].entries()) uniform('vec4', name(field), new Vector4(...layer.uv[i]!));
			uniform('vec4', name('Channels'), new Vector4(...layer.source));
			uniform('vec4', name('MaskChannels'), new Vector4(...layer.layerMask));
			uniform('vec4', name('Refine'), new Vector4(...layer.refine));
			uniform('vec4', name('Mask'), new Vector4(...layer.mask));
			uniform('vec3', name('Noise'), new Vector3(...layer.noise));
			uniform('vec3', name('Tint'), new Vector3(...layer.tint));
			uniform('vec3', name('Second'), new Vector3(...layer.second));
			uniform('vec2', name('Base'), new Vector2(...layer.base));
			uniform('float', name('Strength'), layer.strength);

			return `{
vec4 base = texture2D(fx${base}, fxUv(${name('BaseUv')}, noise * ${name('Noise')}.x));
vec3 tint = texture2D(fx${second}, fxUv(${name('SecondUv')}, noise * ${name('Noise')}.y)).rgb;
vec4 mask = texture2D(fx${mask}, fxUv(${name('MaskUv')}, noise * ${name('Noise')}.z));
vec3 shaped = pow(max(base.rgb, vec3(0.000001)), vec3(${name('Refine')}.x)) * sign(base.rgb) * ${name('Refine')}.y;
shaped = mix(shaped, base.rgb * ${name('Refine')}.z, ${name('Refine')}.w) + ${name('Base')}.x;
float alpha = clamp((clamp(dot(base, ${name('Channels')}), 0.0, 1.0) + ${name('Mask')}.w) * ${name('Base')}.y, 0.0, 1.0);
float maskValue = clamp(dot(mask, ${name('MaskChannels')}), 0.0, 1.0);
float extra = mix(alpha, 1.0, ${name('Mask')}.z);
alpha = pow(max(maskValue, 0.000001), ${name('Mask')}.x) * sign(maskValue) * ${name('Mask')}.y * extra * globalMask[${index}];
tint = mix(tint, vec3(dot(tint, vec3(0.3, 0.59, 0.11))), ${name('Second')}.x) * ${name('Second')}.y + ${name('Second')}.z;
float weight = alpha * ${name('Strength')};
result += shaped * tint * ${name('Tint')} * weight;
coverage += weight;
}`;
		});

		shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${varyings}`)
			.replace('#include <begin_vertex>', `
#if !defined(USE_ENVMAP) && !defined(USE_SKINNING)
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <defaultnormal_vertex>
#endif
#include <begin_vertex>`)
			.replace('#include <project_vertex>', `#include <project_vertex>
vFxUv = uv;
vFxViewPosition = -mvPosition.xyz;
vFxViewNormal = transformedNormal;`);
		shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
${varyings}
${declarations}
vec2 fxUv(vec4 transform, float offset) { return vFxUv * transform.xy + transform.zw + vec2(offset); }
`).replace('#include <map_fragment>', `
float noise = texture2D(fxB, vFxUv * fxNoise.xy).r * fxNoise.z;
vec3 globalMask = texture2D(fxM, fxUv(fxMaskUv, 0.0)).rgb;
vec3 result = vec3(0.0);
float coverage = 0.0;
${layers.join('\n')}
vec3 viewDir = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vFxViewPosition);
float fadePhase = clamp((vFxViewPosition.z + fxViewFade.z) * 0.002, 0.0, 1.0);
float fade = pow(max(abs(dot(viewDir, normalize(vFxViewNormal))), 0.0001), mix(fxViewFade.y, fxViewFade.x, fadePhase));
${config.radial ? `
vec3 eye = cameraPosition - fxOrigin;
vec2 surface = eye.xy - vec2(dot(viewMatrix[0].xyz, vFxViewPosition), dot(viewMatrix[1].xyz, vFxViewPosition));
float facing = dot(surface / max(length(surface), 0.000001), eye.xy / max(length(eye), 0.000001));
fade *= 2.0 * clamp((facing - fxRadialRange.x) / (fxRadialRange.y - fxRadialRange.x), 0.0, 1.0);` : ''}
diffuseColor.rgb *= max(result, vec3(0.0));
diffuseColor.a *= clamp(coverage * fxOpacity * fade, 0.0, 1.0);`);
	};
	material.customProgramCacheKey = () => `furniture-additive-multilayer-static-1${config.radial ? '-radial' : ''}`;
	return material;
}
