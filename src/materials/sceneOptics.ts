import { Vector3, Vector4 } from 'three';
import { nativeWorldFrameGLSL } from './nativeWorldFrame.js';

type Vec3 = [number, number, number];
type Vec4 = [number, number, number, number];

export interface SceneOptics {
	edge: Vec4;
	refraction: Vec4;
	reflection: Vec4;
	strip: Vec4;
	bumpColor: Vec3;
	bumpChannel: Vec3;
	bump: Vec3;
	cubeScale: number;
	emission: number;
}

export function readSceneOptics(value: unknown): SceneOptics | null {
	if (!value || typeof value !== 'object') return null;

	const o = value as Record<string, unknown>;
	const tuple = (key: string, length: number) =>
		Array.isArray(o[key]) && o[key].length === length && o[key].every(Number.isFinite);
	if (!tuple('edge', 4) || !tuple('refraction', 4) || !tuple('reflection', 4) || !tuple('strip', 4) ||
		!tuple('bumpColor', 3) || !tuple('bumpChannel', 3) || !tuple('bump', 3) ||
		typeof o.cubeScale !== 'number' || !Number.isFinite(o.cubeScale) || o.cubeScale < 1 || !Number.isFinite(o.emission)) return null;

	return value as SceneOptics;
}

export function sceneOpticsUniforms(o: SceneOptics) {
	return {
		sceneOpticsEdge: new Vector4(...o.edge),
		sceneOpticsRefraction: new Vector4(...o.refraction),
		sceneOpticsReflection: new Vector4(...o.reflection),
		sceneOpticsStrip: new Vector4(...o.strip),
		sceneOpticsBumpColor: new Vector3(...o.bumpColor),
		sceneOpticsBumpChannel: new Vector3(...o.bumpChannel),
		sceneOpticsBump: new Vector3(...o.bump),
		sceneOpticsCubeScale: o.cubeScale,
		sceneOpticsEmission: o.emission,
	};
}

export const sceneOpticsGLSL = /* glsl */ `
${nativeWorldFrameGLSL}
uniform sampler2D sceneOpticsPanorama;
uniform vec4 sceneOpticsEdge, sceneOpticsRefraction, sceneOpticsReflection, sceneOpticsStrip;
uniform vec3 sceneOpticsBumpColor, sceneOpticsBumpChannel, sceneOpticsBump;
uniform float sceneOpticsCubeScale, sceneOpticsEmission;
vec3 sceneOpticsEmissive;

vec3 sceneOpticsSky(vec3 direction) {
	vec3 world = furnitureNativeWorld(inverseTransformDirection(direction, viewMatrix));
	vec2 uv = vec2(fract(atan(-world.x, -world.z) / 6.28318530718),
		1.0 - acos(clamp(world.y, -1.0, 1.0)) / 3.14159265359);
	return texture2D(sceneOpticsPanorama, uv).rgb * sceneOpticsCubeScale;
}
`;

export const sceneOpticsNormalChunk = /* glsl */ `
vec2 sceneRawRG = texture2D(normalMap, vNormalMapUv).rg * 2.0 - 1.0;
vec3 sceneSourceNormal = vec3(sceneRawRG * vec2(normalScale.x, -normalScale.y),
	sqrt(max(1.0 - dot(sceneRawRG, sceneRawRG), 0.0)));
vec3 sourceView = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
normal = normalize(tbn * sceneSourceNormal);
float sceneFresnel = 1.0 - clamp(dot(normal, sourceView), 0.0, 1.0);
vec3 sceneBase = mix(diffuse, sceneOpticsEdge.rgb, pow(max(sceneFresnel, 0.0001), sceneOpticsEdge.a)) * sceneDiffuse.rgb;
vec3 reflection = reflect(-sourceView, normal);
vec3 refraction = -normalize(sourceView + normal * sceneOpticsRefraction.a);
vec3 sceneDirection = vec3(0.0, 0.0, 1.0);
#if NUM_DIR_LIGHTS > 0
sceneDirection = directionalLights[0].direction;
#endif
vec3 sceneStrip = pow(clamp(1.0 - abs(dot(sceneDirection, reflection)), 0.0, 1.0), sceneOpticsStrip.a)
	* sceneOpticsStrip.rgb;
vec2 sceneTv = vec2(dot(sourceView, normalize(tbn[0])), dot(sourceView, normalize(tbn[1])))
	* vec2(sign(normalScale.x), -sign(normalScale.y));
vec2 sceneDetailUv = (vMapUv + (sceneRawRG - 0.5) * sceneOpticsBump.x) * sceneOpticsBump.y
	- 0.6 * sceneOpticsBump.z * sceneTv;
float sceneBumpMask = dot(texture2D(sceneOrmMap, sceneDetailUv).rgb, sceneOpticsBumpChannel) * sceneDiffuse.a;
vec3 sceneOptical = mix(sceneBase, sceneBase * sceneOpticsSky(refraction) * sceneOpticsRefraction.rgb, sceneDiffuse.a);
sceneOptical += sceneBase * (sceneOpticsSky(reflection) * sceneOpticsReflection.rgb *
	(0.04 + 0.96 * pow(max(sceneFresnel, 0.0001), sceneOpticsReflection.a)) + sceneStrip + sceneBumpMask * sceneOpticsBumpColor);
sceneOpticsEmissive = max(sceneOptical * sceneOpticsEmission, vec3(0.0));
// Both native HBC slices are solid white; the overlay brightens the base.
diffuseColor.rgb = clamp(2.0 * sceneOptical, 0.0, 1.0);
#include <color_fragment>
`;
