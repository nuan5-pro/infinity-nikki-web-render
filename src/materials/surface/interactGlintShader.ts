import { Vector2, Vector3, type MeshStandardMaterial, type Texture } from 'three';
import { nativeWorldFrameGLSL } from '../nativeWorldFrame.js';

export interface SurfaceInteractGlint {
	colors: [[number, number, number], [number, number, number]];
	sizes: [number, number];
	projection: [number, number];
	response: [number, number, number];
	controls: [number, number];
	edge: [number, number, number];
	emission: [number, number, number];
	fresnel: number;
}

export function readInteractGlint(value: unknown): SurfaceInteractGlint | null {
	if (!value || typeof value !== 'object') return null;
	const glint = value as SurfaceInteractGlint;
	const nonnegative = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
	const vector = (v: unknown, n: number) => Array.isArray(v) && v.length === n && v.every(nonnegative);
	if (!Array.isArray(glint.colors) || glint.colors.length !== 2 ||
		!glint.colors.every((rgb) => vector(rgb, 3)) || !vector(glint.sizes, 2) ||
		!vector(glint.projection, 2) || glint.projection[0] <= 0 || glint.projection[1] <= 0 ||
		!vector(glint.response, 3) || !vector(glint.controls, 2) ||
		!vector(glint.edge, 3) || !vector(glint.emission, 3) || !nonnegative(glint.fresnel)) return null;

	return glint;
}

export function installInteractGlint(material: MeshStandardMaterial, glint: SurfaceInteractGlint, map?: Texture | null): void {
	if (!map) throw new Error('Interact glint requires its authored texture');
	const compile = material.onBeforeCompile;
	material.onBeforeCompile = function (shader, renderer) {
		compile.call(this, shader, renderer);
		shader.uniforms.interactGlintMap = { value: map };
		shader.uniforms.interactGlintColors = { value: glint.colors.map((rgb) => new Vector3(...rgb)) };
		shader.uniforms.interactGlintSizes = { value: new Vector2(...glint.sizes) };
		shader.uniforms.interactGlintProjection = { value: new Vector2(...glint.projection) };
		shader.uniforms.interactGlintResponse = { value: new Vector3(...glint.response) };
		shader.uniforms.interactGlintControls = { value: new Vector2(...glint.controls) };
		shader.uniforms.interactEdge = { value: new Vector3(...glint.edge) };
		shader.uniforms.interactEmission = { value: new Vector3(...glint.emission) };
		shader.uniforms.interactFresnel = { value: glint.fresnel };
		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', '#include <common>\nvarying vec3 vInteractWorld;')
			.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
vec4 interactWorld = vec4(transformed, 1.0);
#ifdef USE_BATCHING
interactWorld = batchingMatrix * interactWorld;
#endif
#ifdef USE_INSTANCING
interactWorld = instanceMatrix * interactWorld;
#endif
vInteractWorld = (modelMatrix * interactWorld).xyz;`);
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', `#include <common>
varying vec3 vInteractWorld;
${nativeWorldFrameGLSL}
uniform sampler2D interactGlintMap;
uniform vec3 interactGlintColors[2];
uniform vec2 interactGlintSizes;
uniform vec2 interactGlintProjection;
uniform vec3 interactGlintResponse;
uniform vec2 interactGlintControls;
uniform vec3 interactEdge;
uniform vec3 interactEmission;
uniform float interactFresnel;
float interactNormalSlope = 0.0;`)
			.replace('#include <emissivemap_fragment>', `
vec3 interactView = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
vec3 interactGeometricN = normalize(nonPerturbedNormal);
vec3 interactWorldN = abs(furnitureNativeWorld(transpose(mat3(viewMatrix)) * interactGeometricN));
vec3 interactPosition = furnitureNativeWorld(vInteractWorld);
vec2 interactWeights = clamp(interactWorldN.xz * interactGlintProjection.y, 0.0, 1.0);
vec2 interactUv = mix(mix(interactPosition.xz, interactPosition.yz, interactWeights.x),
  interactPosition.xy, interactWeights.y) * interactGlintProjection.x;
vec2 interactWorldView = furnitureNativeWorld(transpose(mat3(viewMatrix)) * interactView).xy;
// With zero native height, a fixed phase retains the two independent sparkle fields.
vec2 interactFields = texture2D(interactGlintMap, interactUv).rg *
  texture2D(interactGlintMap, interactUv + interactWorldView * 0.15).rg;
vec2 interactSpark = pow(max(interactFields, vec2(0.00001)), interactGlintSizes) * step(vec2(0.00001), interactFields);
vec3 interactKey = normalize(mat3(viewMatrix) * vec3(0.35, -0.45, 0.82));
vec3 interactHalf = normalize(interactKey + interactView);
float interactSpec = pow(max(dot(interactGeometricN, interactHalf), 0.0), interactGlintResponse.x);
float interactFacing = pow(clamp(dot(interactGeometricN, interactView), 0.0, 1.0), interactGlintResponse.y);
float interactFlat = 1.0 - pow(interactNormalSlope, interactGlintResponse.z);
vec3 interactSparkle = (interactGlintColors[0] * interactSpark.x + interactGlintColors[1] * interactSpark.y)
  * interactSpec * interactFacing * interactFlat * 0.12;
float interactRim = pow(1.0 - clamp(abs(dot(normal, interactView)), 0.0, 1.0), interactFresnel);
totalEmissiveRadiance = furniturePreTintBase * (interactEdge * interactRim + interactEmission * furnitureOrm.a)
  + interactSparkle * interactGlintControls.y;
diffuseColor.rgb = min(diffuseColor.rgb + interactSparkle * interactGlintControls.x, vec3(1.0));`);
	};
}
