import { ClampToEdgeWrapping, MeshBasicMaterial, Vector3, Vector4, type Texture } from 'three';
import { getEditorMaterialPreviewContext } from '../jewel/characterJewelPreview.js';
import { nativeWorldFrameGLSL } from '../nativeWorldFrame.js';

type Vec3 = [number, number, number];
type Vec4 = [number, number, number, number];

export interface FurnitureEffectDripping {
	textures: Record<'D' | 'N' | 'O' | 'T' | 'S', { rgbScale: number }>;
	shape: Vec4;
	length: Vec4;
	fall: Vec4;
	paint: Vec4;
	wave: Vec4;
	dayNight: Vec4;
	specularDay: Vec3;
	specularNight: Vec3;
	matcapDay: Vec3;
	matcapNight: Vec3;
	paintTint: Vec3;
	reflectionTint: Vec3;
	lightDirection: Vec3;
	response: Vec4;
}

export function readEffectDripping(value: unknown): FurnitureEffectDripping | null {
	if (!value || typeof value !== 'object') return null;
	const p = value as FurnitureEffectDripping;
	const vector = (v: unknown, n: number) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);
	if (![p.shape, p.length, p.fall, p.paint, p.wave, p.dayNight, p.response].every((v) => vector(v, 4)) ||
		![p.specularDay, p.specularNight, p.matcapDay, p.matcapNight, p.paintTint, p.reflectionTint, p.lightDirection].every((v) => vector(v, 3)) ||
		p.shape[0] <= 0 || p.shape[2] <= 0 || p.shape[3] <= 0 || p.fall[0] <= 0 ||
		!Number.isFinite(p.textures?.S?.rgbScale) || p.textures.S.rgbScale < 1) return null;
	return p;
}

const varyings = 'varying vec2 vDripUv; varying vec3 vDripView, vDripNormal;';
const dripFragment = /* glsl */ `
vec3 dripView = isOrthographic ? vec3(0.0,0.0,1.0) : normalize(vDripView);
vec3 dripN = normalize(vDripNormal) * (gl_FrontFacing ? 1.0 : -1.0);
float dripTime = dripClock * dripResponse.z;
float dripSpacing = max(dripShape.x, 0.02);
float dripColumn = vDripUv.x * dripLength.x / dripSpacing;
float dripCell = floor(dripColumn);
float dripSeed = fract(dripCell * 0.618033989 + dripLength.w * 0.618033989 + 0.37);
float dripHash = fract(dripCell * 0.381966011 + 0.17);
float dripAge = fract((dripTime + dripSeed * 10.0) / dripFall.x);
float dripReach = mix(0.10 + 0.8 * dripSeed, 0.16 + 0.60 * dripSeed * (2.0 - dripSeed), dripLength.z);
float dripBounceT = dripAge * dripFall.x * dripFall.y;
dripReach += (exp(1.0 - dripBounceT) - dripBounceT) * dripFall.z;
float dripStart = 1.0 - clamp(dripReach, 0.0, 1.0);
vec2 dripOffset = vec2((fract(dripColumn) - 0.5) * dripSpacing, max(0.0, dripStart - vDripUv.y));
float dripTipAspect = 1.0 / clamp(dripLength.y, 0.25, 4.0);
float dripDistance = length(dripOffset * vec2(1.0, dripTipAspect));
float dripRadius = min(dripSpacing * 0.48, abs(0.25 - vDripUv.y) * dripShape.z + 0.05);
float dripFeather = max(dripShape.w, fwidth(dripDistance));
float dripStream = 1.0 - smoothstep(max(0.0, dripRadius - dripFeather), dripRadius, dripDistance);
vec2 dripFallingOffset = vec2(dripOffset.x, (vDripUv.y - dripStart + dripAge) * 0.5);
float dripDroplet = 1.0 - smoothstep(dripRadius * 0.24, dripRadius * 0.5, length(dripFallingOffset));
float dripShapeMask = max(dripStream, dripDroplet * dripFall.w) * step(dripHash, dripShape.y);

vec3 dripDx = dFdx(-vDripView), dripDy = dFdy(-vDripView);
vec2 dripTx = dFdx(vDripUv), dripTy = dFdy(vDripUv);
vec3 dripT = cross(dripDy, dripN) * dripTx.x + cross(dripN, dripDx) * dripTy.x;
vec3 dripB = cross(dripDy, dripN) * dripTx.y + cross(dripN, dripDx) * dripTy.y;
float dripBasis = inversesqrt(max(max(dot(dripT, dripT), dot(dripB, dripB)), 0.000001));
vec2 dripWaveUV = vDripUv * dripWave.xy + vec2(0.0, -dripTime * dripWave.w);
vec2 dripWaveRG = (texture2D(dripNMap, dripWaveUV).rg * 2.0 - 1.0) * dripWave.z;
dripWaveRG.x += -dripOffset.x / max(dripRadius, 0.0001) * dripShapeMask * 0.4;
vec3 dripMapped = normalize(dripN + (dripT * dripWaveRG.x + dripB * dripWaveRG.y) * dripBasis);

vec2 dripPaintUV = (vDripUv + dripWaveRG * dripPaint.w * dripShapeMask) * dripPaint.xy;
vec3 dripPaintRGB = texture2D(dripDMap, dripPaintUV).rgb * mix(vec3(1.0), dripPaintTint, dripPaint.z);
vec3 dripMatcap = texture2D(dripOMap, dripMapped.xy * vec2(0.5, -0.5) + 0.5).rgb;
dripMatcap *= mix(dripMatcapNight, dripMatcapDay, dripDay);
vec3 dripRay = furnitureNativeWorld(transpose(mat3(viewMatrix)) * reflect(-dripView, dripMapped));
vec2 dripCubeUv = vec2(fract(atan(-dripRay.x,-dripRay.z) / 6.28318530718), 1.0 - acos(clamp(dripRay.y,-1.0,1.0)) / 3.14159265359);
vec3 dripReflection = texture2D(dripSMap, dripCubeUv).rgb * dripRgbScale;
float dripReflectionPeak = max(max(dripReflection.r, dripReflection.g), dripReflection.b);
dripReflection *= smoothstep(0.0, 1.0, dripReflectionPeak) * mix(dripDayNight.y, dripDayNight.x, dripDay);
float dripSpecular = pow(max(dot(dripMapped, normalize(dripView + dripLightView)), 0.0), dripResponse.x);
diffuseColor.rgb = (dripPaintRGB * dripResponse.w + dripMatcap + dripReflection * dripReflectionTint +
  dripSpecular * mix(dripSpecularNight, dripSpecularDay, dripDay)) * mix(dripDayNight.w, dripDayNight.z, dripDay);
float dripFace = 0.99 * (1.0 - pow(1.0 - clamp(dot(dripN, dripView), 0.0, 1.0), dripResponse.y));
diffuseColor.a = clamp(dripShapeMask * dripFace * texture2D(dripTMap, vDripUv).r, 0.0, 1.0);`;

export function createEffectDrippingMaterial(p: FurnitureEffectDripping, inputs: Partial<Record<string, Texture | null>>): MeshBasicMaterial {
	const { D, N, O, T, S } = inputs;
	if (!D || !N || !O || !T || !S) throw new Error('Dripping surface requires its five authored textures');
	const reflection = S.clone();
	reflection.wrapT = ClampToEdgeWrapping;
	reflection.flipY = false;
	reflection.needsUpdate = true;
	const material = new MeshBasicMaterial({ transparent: true, depthWrite: false, forceSinglePass: true });
	material.addEventListener('dispose', () => reflection.dispose());

	const clock = { value: 0 }, day = { value: 1 }, light = { value: new Vector3() };
	material.onBeforeRender = (renderer, scene, camera, _geometry, object) => {
		const context = getEditorMaterialPreviewContext(renderer, scene);
		clock.value = context.clock();
		day.value = context.lighting().tod.swapLightFactor;
		light.value.set(p.lightDirection[0], -p.lightDirection[1], p.lightDirection[2]).transformDirection(camera.matrixWorldInverse);
		if (p.response[2] !== 0 && !renderer.getRenderTarget() && object.visible) context.draw();
	};
	material.customProgramCacheKey = () => 'furniture-dripping-analytic-v1';
	material.onBeforeCompile = (shader) => {
		Object.assign(shader.uniforms, {
			dripClock: clock, dripDay: day, dripLightView: light,
			dripDMap: { value: D }, dripNMap: { value: N }, dripOMap: { value: O }, dripTMap: { value: T }, dripSMap: { value: reflection },
			dripRgbScale: { value: p.textures.S.rgbScale },
			dripShape: { value: new Vector4(...p.shape) }, dripLength: { value: new Vector4(...p.length) },
			dripFall: { value: new Vector4(...p.fall) }, dripPaint: { value: new Vector4(...p.paint) },
			dripWave: { value: new Vector4(...p.wave) }, dripResponse: { value: new Vector4(...p.response) },
			dripDayNight: { value: new Vector4(...p.dayNight) },
			dripSpecularDay: { value: new Vector3(...p.specularDay) }, dripSpecularNight: { value: new Vector3(...p.specularNight) },
			dripMatcapDay: { value: new Vector3(...p.matcapDay) }, dripMatcapNight: { value: new Vector3(...p.matcapNight) },
			dripPaintTint: { value: new Vector3(...p.paintTint) }, dripReflectionTint: { value: new Vector3(...p.reflectionTint) },
		});
		shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${varyings}`)
			.replace('#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )', '#if 1')
			.replace('#include <project_vertex>', '#include <project_vertex>\nvDripUv=uv; vDripView=-mvPosition.xyz; vDripNormal=transformedNormal;');
		shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
${varyings}
${nativeWorldFrameGLSL}
uniform sampler2D dripDMap, dripNMap, dripOMap, dripTMap, dripSMap;
uniform float dripClock, dripDay, dripRgbScale;
uniform vec3 dripLightView, dripSpecularDay, dripSpecularNight, dripMatcapDay, dripMatcapNight, dripPaintTint, dripReflectionTint;
uniform vec4 dripShape, dripLength, dripFall, dripPaint, dripWave, dripResponse, dripDayNight;`)
			.replace('#include <map_fragment>', dripFragment);
	};
	return material;
}
