import {
	AdditiveBlending,
	NormalBlending,
	Color,
	DoubleSide,
	Matrix3,
	Matrix4,
	MeshStandardMaterial,
	Vector3,
	Vector4,
	type Material,
	type Texture,
	type Camera,
} from 'three';
import {
	waterFxActiveInputs,
	waterFxStaticShader,
	waterFxUniforms,
	type WaterFX,
} from './waterFx.js';
import { materialTime, notifyMaterialAnimated } from '../../runtime/materialClock.js';

export interface WaterFxMaterialOptions {
	lighting: 'editor-standard-preview' | 'source-unlit-proven';
	nativeBitangentSign: 1 | -1;
	emissiveScale: number;
	preExposure: number;
	roughness: number;
	metalness: number;
	primitiveHoldout: number;
	objectCenter: [number, number, number];
	nativePrimitiveSign: 1 | -1;
	geometryProofSlot?: number;
	previewTimeOfDay?: number;
}

function hasWaterFxAnimation(config: WaterFX, activeTextures: Set<string>): boolean {
	const m = config.material;
	const yScale = m[0]![0]!;
	const panSpeeds: Array<[string, number, number]> = [
		['NormalMap', m[0]![2]!, m[0]![1]!],
		['TurbulenceMap', m[3]![0]!, m[2]![3]!],
		['BaseMap', m[5]![3]!, m[5]![2]!],
		['MaskMap', m[9]![1]!, m[9]![0]!],
		['SMaskMap', m[13]![0]!, m[12]![3]!],
		['OccMap', m[16]![1]!, m[16]![0]!],
		['REFMap', m[23]![2]!, m[23]![1]!],
		['DissolveMap', m[28]![0]!, m[27]![3]!],
	];

	return panSpeeds.some(
		([key, sx, sy]) => activeTextures.has(key) && (sx !== 0 || (sy !== 0 && yScale !== 0)),
	);
}

/** Local transparent preview: authored flow/masks/TBN, without depth intersection or native HDR transport. */
export function createLightweightWaterFxMaterial(
	config: WaterFX,
	textures: Record<string, Texture>,
	options: WaterFxMaterialOptions,
	source?: Material,
): MeshStandardMaterial {
	if (
		!options.objectCenter.every(Number.isFinite) ||
		![
			options.emissiveScale,
			options.preExposure,
			options.roughness,
			options.metalness,
			options.primitiveHoldout,
		].every(Number.isFinite) ||
		options.preExposure <= 0 ||
		options.emissiveScale < 0 ||
		![1, -1].includes(options.nativeBitangentSign) ||
		![1, -1].includes(options.nativePrimitiveSign) ||
		options.primitiveHoldout < 0 ||
		options.primitiveHoldout > 1
	) throw new Error('X6FX factory requires valid basis signs and finite preview parameters');

	const active = waterFxActiveInputs(config, options.lighting === 'editor-standard-preview');
	const animated = hasWaterFxAnimation(config, active.textures);
	if (
		options.previewTimeOfDay !== undefined &&
		(!Number.isFinite(options.previewTimeOfDay) ||
			options.previewTimeOfDay < 0 ||
			options.previewTimeOfDay > 1)
	) throw new Error('X6FX local preview TOD must be a normalized static selection');

	const uniforms = {
		...waterFxUniforms(config, textures, active.textures),
		fxTime: { value: 0 },
		fxMipBias: { value: 0 },
		fxTimeOfDay: { value: options.previewTimeOfDay ?? 0.5 },
		fxNormalBiasScale: { value: new Vector4(0, 0, 0, 1) },
		fxInverseView: { value: new Matrix4() },
		fxSceneOrthographic: { value: false },
		fxSceneUnits: { value: 1 },
		fxWorldToNative: { value: new Matrix3().set(0, -1, 0, 1, 0, 0, 0, 0, 1) },
		fxBitangentSign: { value: options.nativeBitangentSign },
		fxPrimitiveSign: { value: options.nativePrimitiveSign },
		fxEmissiveScale: { value: options.emissiveScale },
		fxPreExposure: { value: options.preExposure },
		fxHoldout: { value: options.primitiveHoldout },
		fxObjectCenter: { value: new Vector3(...options.objectCenter) },
	};

	const material = new MeshStandardMaterial({
		color: new Color(1, 1, 1),
		roughness: options.roughness,
		metalness: options.metalness,
		side: source?.side ?? DoubleSide,
		forceSinglePass: true,
	});
	material.defines = { USE_TANGENT: '' };
	if (config.material[13]![1] !== 0) material.defines.USE_UV1 = '';
	material.name = source?.name ?? 'Local flow preview';
	material.userData = {
		...source?.userData,
		waterFx: config,
	};
	if (source) {
		material.depthTest = source.depthTest;
		material.colorWrite = source.colorWrite;
		material.visible = source.visible;
	}

	material.transparent = true;
	material.depthWrite = false;
	material.alphaTest = 0;
	material.premultipliedAlpha = false;
	material.toneMapped = true;
	material.blending = config.blend === 'additive' ? AdditiveBlending : NormalBlending;

	material.onBeforeRender = (renderer, scene, camera, _geometry, object) => {
		uniforms.fxTime.value = materialTime(renderer);
		if (options.previewTimeOfDay === undefined) {
			const rawDay = (scene as { userData?: { homeDayWeight?: unknown } } | null)?.userData?.homeDayWeight;
			uniforms.fxTimeOfDay.value =
				typeof rawDay === 'number' && Number.isFinite(rawDay)
					? 0.5 * Math.max(0, Math.min(1, rawDay))
					: 0.5;
		}
		uniforms.fxInverseView.value.copy(camera.matrixWorld);
		uniforms.fxSceneOrthographic.value = (camera as Camera & { isOrthographicCamera?: boolean }).isOrthographicCamera === true;
		if (animated && object.visible && !renderer.getRenderTarget()) notifyMaterialAnimated(renderer);
	};

	const programKey = `local_flow_v1_${config.shader}_${options.lighting}_${JSON.stringify(config.material)}`;
	material.customProgramCacheKey = () => programKey;
	material.onBeforeCompile = (shader) => {
		Object.assign(shader.uniforms, uniforms);
		shader.vertexShader = shader.vertexShader
			.replace(
				'#include <common>',
				`#include <common>
attribute vec4 ueWaterFxColor;
varying vec4 vFxColor;
varying vec2 vFxUv0, vFxUv1;
varying float vFxDeterminant, vFxInstanceDeterminant, vFxTangentSign;
uniform vec3 fxObjectCenter;
varying float vFxObjectWorldZ;`,
			)
			.replace(
				'#include <begin_vertex>',
				`#include <begin_vertex>
vFxColor=ueWaterFxColor;
vFxTangentSign=tangent.w;
vFxUv0=uv;
vFxUv1=${config.material[13]![1] !== 0 ? 'uv1' : 'uv'};
mat3 fxLocalBasis=mat3(1.0);
#ifdef USE_BATCHING
fxLocalBasis=fxLocalBasis*mat3(batchingMatrix);
#endif
#ifdef USE_INSTANCING
fxLocalBasis=fxLocalBasis*mat3(instanceMatrix);
#endif
vFxInstanceDeterminant=determinant(fxLocalBasis) < 0.0 ? -1.0 : 1.0;
vFxDeterminant=determinant(mat3(modelMatrix)*fxLocalBasis) < 0.0 ? -1.0 : 1.0;`,
			)
			.replace(
				'#include <worldpos_vertex>',
				`#include <worldpos_vertex>
vec4 fxCenterWorld=vec4(fxObjectCenter,1.0);
#ifdef USE_BATCHING
fxCenterWorld=batchingMatrix*fxCenterWorld;
#endif
#ifdef USE_INSTANCING
fxCenterWorld=instanceMatrix*fxCenterWorld;
#endif
vFxObjectWorldZ=(modelMatrix*fxCenterWorld).z;`,
			);
		shader.fragmentShader = shader.fragmentShader
			.replace(
				'#include <common>',
				`#include <common>
varying vec4 vFxColor;
varying vec2 vFxUv0, vFxUv1;
varying float vFxDeterminant, vFxInstanceDeterminant, vFxTangentSign;
varying float vFxObjectWorldZ;
uniform float fxTime, fxTimeOfDay, fxBitangentSign, fxPrimitiveSign;
uniform float fxEmissiveScale, fxPreExposure, fxHoldout;
uniform mat4 fxInverseView;
uniform mat3 fxWorldToNative;
uniform vec4 fxNormalBiasScale;
uniform bool fxSceneOrthographic; uniform float fxSceneUnits;
${waterFxStaticShader(config).replace('coverage*=clamp(depthDeltaCm*fxM[32].w,0.0,1.0);', '')}`,
			)
			.replace(
				'#include <normal_fragment_maps>',
				`
mat3 fxViewToNative=fxWorldToNative*mat3(fxInverseView);
vec3 fxNativeT=fxViewToNative*vTangent;
vec3 fxNativeN=fxViewToNative*vNormal;
mat3 fxNativeFrame=mat3(fxNativeT,cross(fxNativeN,fxNativeT)*vFxTangentSign*fxBitangentSign*vFxDeterminant,fxNativeN);
vec3 fxViewDir=fxSceneOrthographic ? vec3(0.0,0.0,1.0) : normalize(vViewPosition);
float fxFaceSign=(gl_FrontFacing ? 1.0 : -1.0)*vFxInstanceDeterminant*fxPrimitiveSign;
WaterFxSample fxValue=sampleWaterFx(vFxUv0,vFxUv1,vFxColor,fxNativeFrame,normalize(fxViewToNative*fxViewDir),fxFaceSign,
  fxNormalBiasScale,fxTime,0.0,length(vViewPosition)*fxSceneUnits,
  clamp((cameraPosition.z-vFxObjectWorldZ)*fxSceneUnits,0.0,1.0),
  fxTimeOfDay,fxEmissiveScale,fxPreExposure);
normal=normalize(transpose(fxViewToNative)*fxValue.normal);
diffuseColor.rgb=fxValue.baseColor;
diffuseColor.a=fxValue.coverage;`,
			)
			.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance=fxValue.emission;')
			.replace(
				'#include <opaque_fragment>',
				`${options.lighting === 'source-unlit-proven' ? '' : '\n#ifndef USE_SHADOWMAP\noutgoingLight*=0.72;\n#endif'}
gl_FragColor=vec4(${options.lighting === 'source-unlit-proven' ? 'fxValue.emission' : 'outgoingLight'},fxValue.coverage*(1.0-fxHoldout));`,
			);
	};
	return material;
}
