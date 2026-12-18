import { ShaderChunk, Vector2, Vector3, Vector4, type Texture } from 'three';
import type { TextureSlot } from './textureInputs.js';

type Vec3 = [number, number, number];
type Vec4 = [number, number, number, number];

export interface SceneRelief {
	height: number;
	reflectionDark: Vec3;
	reflection: Vec3;
	matcap: [number, number];
	sparkleColor: Vec3;
	sparkleTile: Vec4;
	sparkleShape: Vec4;
	sparkleSpec: Vec3;
	detailStrength: number;
	detailMix: number;
	patternNormal?: number;
	patternTint?: number;
	paletteWidth?: number;
}

export function readSceneRelief(value: unknown): SceneRelief | null {
	if (!value || typeof value !== 'object') return null;

	const r = value as Record<string, unknown>;
	const tuple = (key: string, length: number) =>
		Array.isArray(r[key]) && r[key].length === length && r[key].every(Number.isFinite);
	if (!Number.isFinite(r.height) || !Number.isFinite(r.detailStrength) || !Number.isFinite(r.detailMix) ||
		!tuple('reflectionDark', 3) || !tuple('reflection', 3) || !tuple('matcap', 2) ||
		!tuple('sparkleColor', 3) || !tuple('sparkleTile', 4) || !tuple('sparkleShape', 4) || !tuple('sparkleSpec', 3)) return null;
	if (r.paletteWidth === undefined) {
		if (r.patternNormal !== undefined || r.patternTint !== undefined) return null;
	} else if (r.paletteWidth !== 2 || !Number.isFinite(r.patternNormal) || !Number.isFinite(r.patternTint)) return null;

	return value as SceneRelief;
}

export function sceneReliefSamplers(relief: SceneRelief, slots: Partial<Record<TextureSlot, Texture | null>>) {
	const required = { sceneHeightMap: 'B', sceneMatcapMap: 'C', sceneSparkleMap: 'S' } as const;
	const palette = { scenePatternMap: 'D1', scenePatternNormalMap: 'N2', scenePaletteMap: 'M' } as const;
	return Object.entries(relief.paletteWidth ? { ...required, ...palette } : required).map(([name, slot]) => {
		const texture = slots[slot];
		if (!texture) throw new Error(`Scene relief requires its native ${slot} texture`);

		return [name, texture] as const;
	});
}

export function sceneReliefUniforms(r: SceneRelief, intensity: number, signs: Vector2) {
	const state = {
		sceneHeight: r.height,
		sceneReflectionDark: new Vector3(...r.reflectionDark),
		sceneReflection: new Vector3(...r.reflection),
		sceneMatcap: new Vector2(...r.matcap),
		sceneSparkleColor: new Vector3(...r.sparkleColor),
		sceneSparkleTile: new Vector4(...r.sparkleTile),
		sceneSparkleShape: new Vector4(...r.sparkleShape),
		sceneSparkleSpec: new Vector3(...r.sparkleSpec),
		sceneDetail: new Vector2(r.detailStrength, r.detailMix),
		sceneReliefIntensity: intensity,
		sceneReliefSigns: new Vector2(signs.x, -signs.y),
	};
	if (!r.paletteWidth) return state;

	return {
		...state, scenePattern: new Vector2(r.patternNormal, r.patternTint),
		scenePaletteRaw: 0, scenePaletteWidth: r.paletteWidth,
	};
}

export function sceneReliefGLSL(pattern: boolean) {
	return /* glsl */ `
uniform sampler2D sceneHeightMap, sceneMatcapMap, sceneSparkleMap;
uniform float sceneHeight, sceneReliefIntensity;
uniform vec2 sceneMatcap, sceneDetail, sceneReliefSigns;
uniform vec3 sceneReflectionDark, sceneReflection, sceneSparkleColor, sceneSparkleSpec;
uniform vec4 sceneSparkleTile, sceneSparkleShape;
vec2 sceneMaterialUv;
vec3 sceneSparkle;
${pattern ? /* glsl */ `
uniform sampler2D scenePatternMap, scenePatternNormalMap, scenePaletteMap;
uniform vec2 scenePattern;
uniform float scenePaletteRaw;
uniform float scenePaletteWidth;
vec4 scenePatternSample;

vec3 sceneSourcePalette(vec3 source, float mask) {
	float index = scenePaletteRaw;
	vec2 uv = (vec2(mod(index, scenePaletteWidth), floor(index / scenePaletteWidth)) + 0.5) / scenePaletteWidth;
	vec3 dye = texture2D(scenePaletteMap, uv).rgb;
	float luma = dot(source, vec3(0.299, 0.587, 0.114));
	vec3 colored = mix(2.0 * dye * luma, 1.0 - 2.0 * (1.0 - dye) * (1.0 - luma), step(vec3(0.5), dye));
	return mix(source, colored, clamp(mask * 2.0 - 1.0, 0.0, 1.0));
}
` : ''}

vec2 sceneReliefUV(vec2 uv, mat3 basis, vec3 view) {
	vec3 tv = normalize(vec3(vec2(dot(view, normalize(basis[0])), dot(view, normalize(basis[1]))) * sceneReliefSigns, dot(view, basis[2])));
	float front = abs(tv.z);
	vec2 ray = tv.xy * (-sceneHeight * (1.0 - pow(1.0 - front, 8.0)) / max(front, 1e-3));
	vec2 height = texture2D(sceneHeightMap, uv).rg;
	// Retain R as the native step weight and G as the depth, without the ray march.
	return uv + ray * (1.0 - height.g) * height.r / max(length(ray) + height.r, 1e-3);
}

vec3 sceneReliefRNM(vec3 base, vec2 detail, float scale) {
	vec3 t = base + vec3(0, 0, 1);
	vec2 xy = detail * scale;
	vec2 zxy = detail * clamp(scale, 0.0, 1.0);
	vec3 u = vec3(-xy, sqrt(max(1.0 - dot(zxy, zxy), 0.0)));
	return t * dot(t, u) - u * t.z;
}

vec3 sceneReliefNormal() {
	vec2 rg = texture2D(normalMap, sceneMaterialUv).rg * 2.0 - 1.0;
	vec3 n = vec3(rg * sceneReliefIntensity, sqrt(max(1.0 - dot(rg, rg), 0.0)));
	// Native T_Base_Gray is one linear BGRA texel, 128/128/128/255.
	n = mix(n, sceneReliefRNM(n, vec2(1.0 / 255.0), sceneDetail.x), sceneOrm.a);
	${pattern ? `
	vec2 detail = texture2D(scenePatternNormalMap, vMapUv).rg * 2.0 - 1.0;
	vec3 base = mix(vec3(0, 0, 1), n, sceneDetail.y);
	n = mix(n, sceneReliefRNM(base, detail, scenePattern.x), scenePatternSample.a);
	` : ''}
	n.xy *= sceneReliefSigns;
	return n;
}

vec3 sceneSourceSparkle(vec2 uv, vec3 base, float halfZ) {
	float mask = texture2D(sceneSparkleMap, uv).r;
	vec2 cellUv = uv * sceneSparkleTile.xy;
	vec3 noise = fract(floor(cellUv.xyx) * vec3(0.114286, 0.152381, 0.123810));
	noise += dot(noise.zyx, noise.yzx + 33.33);
	noise = fract(noise * (noise.yxx + noise.zzy));
	float curve = clamp(sceneSparkleSpec.z, 0.0, 1.0);
	vec3 grain = noise * (vec3(0.5, 1.2, 1.5) + curve * vec3(0.5, -0.5, -0.5));
	vec3 saturated = clamp(mix(vec3(dot(grain, vec3(0.3, 0.59, 0.11))), grain, 11.0), 0.0, 1.0);
	vec3 color = mix(vec3(1.0), saturated, sceneSparkleShape.z) * sceneSparkleColor;
	color = mix(color, base * color, sceneSparkleShape.w);

	float radius = 0.5 * mix(sceneSparkleTile.z, sceneSparkleTile.w, noise.y);
	float footprint = step(length(fract(uv) - 0.5), radius);
	float phase = 2.0 * abs(fract((halfZ + noise.y) * sceneSparkleSpec.y) - 0.5);
	float width = pow(max(sceneSparkleSpec.x, 1e-3), 2.0);
	float denominator = 1.0 + phase * phase * (width - 1.0);
	float peak = width / (3.142 * denominator * denominator);
	return color * (peak * peak * peak * peak) * mask * noise.y * sceneSparkleShape.x * footprint;
}
`;
}

export function sceneReliefMapChunk(pattern: boolean) {
	return /* glsl */ `
${ShaderChunk.normal_fragment_begin}
vec3 sceneView = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
sceneMaterialUv = sceneReliefUV(vMapUv, tbn, sceneView);
sceneDiffuse = texture2D(map, sceneMaterialUv);
sceneOrm = texture2D(sceneOrmMap, sceneMaterialUv);
${pattern ? 'scenePatternSample = texture2D(scenePatternMap, vMapUv);' : ''}
diffuseColor.a = 1.0;
`;
}

export function sceneReliefNormalChunk(pattern: boolean) {
	return /* glsl */ `
normal = normalize(tbn * sceneReliefNormal());
vec2 sceneMatcapUv = vec2(sceneView.z * normal.x - sceneView.x * normal.z,
	-sceneView.z * normal.y + sceneView.y * normal.z) * 0.5 + 0.5;
vec3 sceneDirection = vec3(0.0, 0.0, 1.0);
#if NUM_DIR_LIGHTS > 0
sceneDirection = directionalLights[0].direction;
#endif
float sceneLightDot = dot(normal, sceneDirection);
vec3 sceneMatcapColor = texture2D(sceneMatcapMap, sceneMatcapUv).rgb *
	mix(sceneReflectionDark, sceneReflection, clamp(sceneLightDot, 0.0, 1.0));
vec3 sceneBase = sceneDiffuse.rgb * diffuse;
${pattern ? 'sceneBase = sceneSourcePalette(sceneBase, sceneDiffuse.a);' : ''}
sceneBase += sceneMatcapColor * sceneMatcap.x;
${pattern ? `sceneBase = mix(sceneBase, scenePatternSample.rgb + sceneMatcapColor * sceneMatcap.y,
	scenePatternSample.a * scenePattern.y);` : ''}
vec3 sceneHalfVector = sceneView + sceneDirection;
float sceneHalfZ = dot(normalize(sceneHalfVector + vec3(0.0, 0.0, 1e-5)), nonPerturbedNormal);
sceneSparkle = sceneSourceSparkle(vMapUv, sceneBase, sceneHalfZ);
diffuseColor.rgb = clamp(sceneBase, 0.0, 1.0);
#include <color_fragment>
`;
}
