import {
	ClampToEdgeWrapping,
	DoubleSide,
	FrontSide,
	Vector3,
	Vector4,
	type MeshStandardMaterial,
	type Texture,
} from 'three';
import { getEditorMaterialPreviewContext } from '../jewel/characterJewelPreview.js';
import { nativeWorldFrameGLSL } from '../nativeWorldFrame.js';
import { nativeSpecular } from '../nativeSpecular.js';
import { cloneTextureInput } from '../textureInputs.js';

const roles = {
	'simple-shell': ['D', 'N', 'O', 'N1', 'D1', 'C', 'B'],
	'simple-shell-static': ['D', 'N', 'O', 'N1', 'D1'],
	'painted-carpet': ['D', 'N', 'O', 'D1', 'N1', 'O1', 'N2'],
	'mineral-crystal': ['D', 'N', 'O', 'N1', 'D1', 'B', 'C', 'O1', 'O2', 'S'],
	'color-glow': ['D', 'N', 'O', 'O1', 'C', 'B'],
	'blue-crystal': ['D', 'N', 'D1', 'C', 'B', 'S'],
	'scene-masked': ['D', 'N', 'N1', 'O'],
	'interact-srme': ['D', 'N', 'O'],
	'gameplay17-panel': ['D', 'N', 'O', 'T', 'T1'],
} as const;

type MiscVariant = keyof typeof roles;
type Address = 'TA_Wrap' | 'TA_Clamp' | 'TA_Mirror';

export interface FurnitureMiscSurface {
	version: 1;
	family: 'misc-surface';
	variant: MiscVariant;
	requiredUv: number[];
	alphaCutoff: number;
	twoSided: boolean;
	panelLight?: { color: [number, number, number] };
	scalars: Record<string, number>;
	colors: Record<string, [number, number, number, number]>;
	textures: Record<string, {
		parameter: string;
		sRGB: boolean;
		rgbScale: number;
		addressX: Address;
		addressY: Address;
		mipmaps: boolean;
		nearest: boolean;
		cube: boolean;
	}>;
}

const uniformName = (key: string) => `misc${key.replace(/[^a-zA-Z0-9]+/g, '_')}`;

export function readFurnitureMiscSurface(value: unknown): FurnitureMiscSurface | null {
	if (!value || typeof value !== 'object') return null;

	const p = value as FurnitureMiscSurface;
	if (p.version !== 1 || p.family !== 'misc-surface' || !Object.hasOwn(roles, p.variant) ||
		typeof p.twoSided !== 'boolean' || p.alphaCutoff !== (p.variant === 'interact-srme' ? .05 :
		['color-glow', 'blue-crystal', 'scene-masked', 'gameplay17-panel'].includes(p.variant) ? .3333 : 0) ||
		!Array.isArray(p.requiredUv) || !p.requiredUv.includes(0) ||
		(['painted-carpet', 'color-glow', 'gameplay17-panel'].includes(p.variant) && !p.requiredUv.includes(1)) ||
		!p.requiredUv.every((v) => v === 0 || v === 1) ||
		!p.scalars || !p.colors || !p.textures ||
		!Object.values(p.scalars).every(Number.isFinite) ||
		!Object.values(p.colors).every((c) => Array.isArray(c) && c.length === 4 && c.every(Number.isFinite))) return null;

	if (p.variant === 'gameplay17-panel') {
		const color = p.panelLight?.color;
		if (!Array.isArray(color) || color.length !== 3 || !color.every(Number.isFinite) ||
			p.textures.D?.sRGB !== true || p.textures.T?.sRGB !== true || p.textures.T1?.sRGB !== true ||
			p.textures.N?.sRGB !== false || p.textures.O?.sRGB !== false) return null;
	}

	for (const role of roles[p.variant]) {
		const t = p.textures[role];
		if (!t?.parameter || typeof t.sRGB !== 'boolean' || typeof t.nearest !== 'boolean' ||
			typeof t.mipmaps !== 'boolean' || t.cube !== (role === 'S') ||
			!Number.isFinite(t.rgbScale) || t.rgbScale < 1 ||
			![t.addressX, t.addressY].every((a) => ['TA_Wrap', 'TA_Clamp', 'TA_Mirror'].includes(a))) return null;
	}

	return p;
}

const common = /* glsl */ `
${nativeWorldFrameGLSL}
varying vec2 vMiscUV0, vMiscUV1;
uniform vec3 miscKeyDir, miscKeyColor;
vec3 miscNormal(vec2 rg, float strength) {
  vec2 xy = rg*2.0-1.0;
  return mix(vec3(0,0,1), vec3(xy, sqrt(max(1.0-dot(xy,xy),0.0))), strength);
}
vec3 miscBlendNormal(vec3 a, vec3 b) {
  vec3 t = a+vec3(0,0,1);
  vec3 u = b*vec3(-1,-1,1);
  return normalize(t*dot(t,u)-u*t.z);
}
vec3 miscOverlay(vec3 a, vec3 b) {
  return mix(2.0*a*b, 1.0-2.0*(1.0-a)*(1.0-b), step(vec3(.5),a));
}
float miscPow(float a, float b) { return a>0.0 ? pow(a,b) : 0.0; }
vec3 miscPow(vec3 a, float b) {
  return vec3(miscPow(a.r,b), miscPow(a.g,b), miscPow(a.b,b));
}
vec3 miscFrameVector(mat3 tbn, vec3 n) { return normalize(tbn*n); }
mat3 miscTangentFrame(vec3 position, vec3 n, vec2 uv) {
  vec3 dx = dFdx(position), dy = dFdy(position);
  vec2 ux = dFdx(uv), uy = dFdy(uv);
  vec3 t = cross(dy,n)*ux.x+cross(n,dx)*uy.x;
  vec3 b = cross(dy,n)*ux.y+cross(n,dx)*uy.y;
  float size = max(dot(t,t),dot(b,b));
  if(size<1e-12) {
    t = normalize(cross(abs(n.z)<.9 ? vec3(0,0,1) : vec3(0,1,0),n));
    return mat3(t,cross(n,t),n);
  }
  return mat3(t*inversesqrt(size),b*inversesqrt(size),n);
}
`;

const glints = /* glsl */ `
vec3 miscGlints(vec2 uv, vec3 view, mat3 tbn, vec3 tangentNormal) {
  // Fixed time: only the authored view/shining offsets remain.
  vec2 tangentView = vec2(dot(view,tbn[0]), dot(view,tbn[1]));
  float depth = miscGlint_HeightRatio*(miscGlint_TextureDepth-.5);
  vec2 cellA = texture2D(miscC, uv*miscGlint_TextureTiling+tangentView*depth).rg;
  vec2 nativeView = furnitureNativeWorld(transpose(mat3(viewMatrix))*view).xy;
  vec2 cellB = texture2D(miscC, uv*miscGlint_TextureTiling+nativeView*miscGlint_ShiningSpeed).rg;
  vec2 field = cellA*cellB;
  float authoredMask = texture2D(miscB, uv).r;
  float mask = miscUseFixedGlintMask>=.5 ? 1.0 : authoredMask;
  vec3 color = miscGlint_Color1.rgb*miscGlint_Color1.a*miscPow(field.r,miscGlint_Size1)
             + miscGlint_Color2.rgb*miscGlint_Color2.a*miscPow(field.g,miscGlint_Size2);
  vec3 n = miscFrameVector(tbn, mix(tangentNormal,vec3(0,0,1),miscGlint_NormalFlatten));
  float spec = clamp(dot(n,normalize(view+miscKeyDir)),0.0,1.0);
  spec = miscPow(mix(spec,1.0-spec,miscGlint_FlipSpecRange),miscGlint_SpecRange);
  float facing = miscPow(clamp(dot(n,view),0.0,1.0),miscGlint_ViewRange);
  facing = mix(facing,1.0-facing,miscGlint_InverseViewRange);
  float slope = 1.0-miscPow(dot(tangentNormal.xy,tangentNormal.xy),miscGlint_NormalWeight);
  vec3 keyColor = clamp(miscKeyColor,vec3(.12),vec3(1.5));
  return color*mask*keyColor*clamp(miscGlintIntensityInShadow,0.5,1.0)*spec*facing*slope;
}
`;

const shellBody = (withGlints: boolean) => /* glsl */ `
vec2 uv = vMiscUV0;
vec3 base = miscNormal(texture2D(miscN,uv*miscBaseNormal_UV_Tiling).rg,miscBase_Normal_Intensity);
vec3 detail = miscNormal(texture2D(miscN1,uv*miscDetailNormal_UV_Tiling).rg,miscDetail_Normal_Intensity);
vec3 tangentNormal = vec3(base.xy+detail.xy,base.z*detail.z);
normal = miscFrameVector(miscTBN,tangentNormal);

vec4 channels = texture2D(miscO,uv);
vec4 shellBase = texture2D(miscD,uv*miscBase_Tiling.xy);
vec3 reflected = reflect(-miscView,normal);
vec3 right = cross(-miscView,vec3(0,1,0));
right = dot(right,right)>1e-8 ? normalize(right) : vec3(1,0,0);
vec3 up = normalize(cross(-miscView,right));
vec2 matcapUV = vec2(dot(reflected,right),-dot(reflected,up))*.5*miscRainbow_Tiling+.5;
float noH = dot(normal,normalize(miscView+miscKeyDir));
float spec = min(miscPow(noH,miscNoH_Falloff),1.0);
vec3 shell = mix(shellBase.rgb,texture2D(miscD1,matcapUV).rgb,spec*shellBase.a);
float along = clamp(uv.x-.5,0.0,1.0);
vec3 gradient1 = mix(miscGradientColor1A.rgb,miscGradientColor1B.rgb,along);
vec3 gradient2 = mix(miscGradientColor2A.rgb,miscGradientColor2B.rgb,along);
vec3 gradient3 = mix(miscGradientColor3A.rgb,miscGradientColor3B.rgb,along);
float ramp = channels.a;
shell *= mix(mix(gradient1,gradient2,min(2.0*ramp,1.0)),
             mix(gradient2,gradient3,clamp(2.0*ramp-1.0,0.0,1.0)),ramp);
miscEmission = miscEmissiveColor.rgb*ramp;
${withGlints ? `
vec3 spark = miscGlints(uv,miscView,miscTBN,tangentNormal);
shell += spark*miscGlint_TotalBaseColorControl;
miscEmission += spark*miscGlint_TotalEmissiveControl;
` : ''}
diffuseColor.rgb = clamp(shell,0.0,1.0);
metalnessFactor = channels.b;
roughnessFactor = channels.g;
miscAO = channels.r;
miscSpecular = miscSpecularValue;
`;

const bodies: Record<MiscVariant, string> = {
	'simple-shell': shellBody(true),
	'simple-shell-static': shellBody(false),
	'painted-carpet': /* glsl */ `
vec2 baseUV = vMiscUV0*miscBaseLayer_UV_Tilling.xy;
vec2 detailUV = vMiscUV1*miscDetailLayer_01_UV_Tilling.xy;
vec3 baseN = miscNormal(texture2D(miscN,vMiscUV0*miscBaseLayer_UV_Tilling.zw).rg,miscBaseLayer_NormalIntensity);
vec3 detailN = miscNormal(texture2D(miscN1,vMiscUV1*miscDetailLayer_01_UV_Tilling.zw).rg,miscDetailLayer_01_NormalIntensity);
// The native Detail02 mip chain is constant, so the absent UV2 equivalent to
// LocalVF's clamped UV1 is never synthesized.
vec3 detail02 = texture2D(miscN2,vMiscUV1).rgb;
normal = miscFrameVector(miscTBN,miscBlendNormal(miscBlendNormal(baseN,
  miscNormal(detail02.rg,miscDetailLayer_02_NormalIntensity)),detailN));
vec4 detailMask = texture2D(miscO1,detailUV);
vec3 channels = mix(texture2D(miscO,baseUV).rgb,detailMask.rgb,detailMask.a);
diffuseColor.rgb = mix(texture2D(miscD,baseUV).rgb,texture2D(miscD1,detailUV).rgb,detailMask.a);
metalnessFactor = channels.b;
roughnessFactor = clamp(miscOverlay(vec3(channels.r),vec3(detail02.b)).r,0.0,1.0);
miscSpecular = miscSpecularValue;
`,
	'mineral-crystal': /* glsl */ `
vec2 uv = vMiscUV0;
vec3 mask = texture2D(miscB,uv*miscBlend_Mask_Tiling).rgb;
vec3 baseN = miscNormal(texture2D(miscN,uv*miscBlend_Mask_Tiling).rg,miscBase_Normal_Intensity);
vec3 detailN = miscNormal(texture2D(miscN1,uv*miscDetail_UV_Tiling).rg,miscDetail_Normal_Intensity);
vec3 axis = vec3(0,0,1);
normal = miscFrameVector(miscTBN,miscBlendNormal(normalize(vec3(baseN.xy+detailN.xy,baseN.z*detailN.z)),axis));
vec3 reflectionNormal = miscFrameVector(miscTBN,detailN);

vec2 parallax = vec2(dot(miscView,miscTBN[0]),dot(miscView,miscTBN[1]));
float depth = texture2D(miscC,uv*miscHeight_Tiling).r*miscHeight_Intensity;
vec3 inner3 = texture2D(miscO1,uv*4.0*miscTile_2.xy+parallax*miscHeight_3*(depth-.5)).rgb;
vec3 inner4 = texture2D(miscO2,uv*4.0*miscTile_2.zw+parallax*miscHeight_4*(depth-.5)).rgb;
vec3 inner = miscPow(inner3*inner4,miscInner_Noise_2_Power)*miscInner_Noise_2_Mult*miscInner_Color_2.rgb;
float gradient = clamp(miscPow(uv.y,miscVertical_Gradient_Power)*miscVertical_Gradient_Mult,0.0,1.0);
vec3 glow = mix(miscGradient_Color_Low.rgb,miscGradient_Color_High.rgb,gradient)+inner;
float glowMask = clamp(mix(1.0-min(miscEmissive_Mask_Blend_Power,1.0),
  max(miscEmissive_Mask_Blend_Power,1.0),mask.g),0.0,1.0);
glow = miscPow(glow*glowMask*miscClearNoonCurveR*miscEmissive_Intensity,miscEmissive_Power);
vec3 reflected = normalize(furnitureNativeWorld(transpose(mat3(viewMatrix))*reflect(-miscView,reflectionNormal)));
vec2 panorama = vec2(fract(atan(-reflected.x,-reflected.z)/6.28318530718),
  1.0-acos(clamp(reflected.y,-1.0,1.0))/3.14159265359);
vec3 cube = texture2D(miscS,panorama).rgb*miscCubeScale*miscReflectionMipIntensity;
miscEmission = glow+mask.r*cube;

vec2 baseUV = uv*miscBase_UV_Tiling;
vec3 body = texture2D(miscD,baseUV).rgb*miscTintColor.rgb;
vec3 crystal = texture2D(miscD1,uv*miscCrystal_Basecolor_UV_Tiling).rgb*miscCrystal_TintColor.rgb;
float facing = abs(dot(miscFrameVector(miscTBN,baseN),miscView));
crystal += (miscFresnel_Color.rgb*miscPow(1.0-facing,miscFresnel_Power)+
  miscFresnel_InnerColor.rgb*miscPow(facing,miscFresnel_InnerColor_Power))*miscFresnel_Mult;
crystal *= mix(vec3(1),miscEdge_Color.rgb,miscPow(mask.b,miscEdgePower));
diffuseColor.rgb = clamp(mix(body,crystal,mask.r),0.0,1.0);
vec3 channels = texture2D(miscO,baseUV).rgb;
metalnessFactor = (1.0-mask.r)*mix(miscMetallic,channels.b,miscUse_ORM_Tex);
roughnessFactor = mix(mix(miscBase_Roughness,channels.g,miscUse_ORM_Tex),miscCrystal_Roughness,mask.r);
miscAO = mix(mix(1.0,channels.r,miscUse_ORM_Tex),1.0,mask.r);
miscSpecular = mix(miscSpecularValue,.5,mask.r);
`,
	'color-glow': /* glsl */ `
vec3 tangentNormal = miscNormal(texture2D(miscN,miscBaseUV*miscNormalUVTiling).rg,miscNormal_Intensity);
normal = miscFrameVector(miscTBN,tangentNormal);
vec4 channels = texture2D(miscO,miscBaseUV);
vec3 spark = miscGlints(vMiscUV1,miscView,miscTBN,tangentNormal);
vec3 tint = diffuseColor.rgb*miscTint_Color.rgb;
diffuseColor.rgb = clamp(tint+spark*miscGlint_TotalBaseColorControl,0.0,1.0);
vec3 emissionColor = mix(miscEmissive_Color_Outer_A_Intensity_.rgb*miscEmissive_Color_Outer_A_Intensity_.a,
  miscEmissive_Color_Core_A_Intensity_.rgb*miscEmissive_Color_Core_A_Intensity_.a,
  clamp(channels.a+miscEmissive_Color_Blend_Offset,0.0,1.0));
miscEmission = (mix(vec3(.5),tint*channels.a*emissionColor,miscEmissive_Contrast)
  +spark*miscGlint_TotalEmissiveControl)*miscHomeEmissiveToggle;
metalnessFactor = clamp(mix(miscMetallic_Min,miscMetallic_Max,channels.b),0.0,1.0);
roughnessFactor = clamp(mix(miscRoughness_Min,miscRoughness_Max,channels.g),0.0,1.0);
miscAO = clamp(mix(miscAO_Min,miscAO_Max,channels.r)*dot(miscAoMapChannel,
  texture2D(miscO1,vMiscUV1/miscUVTilie)),0.0,1.0);
miscSpecular = clamp(mix(miscSpecularValue,dot(diffuseColor.rgb,vec3(.5)),miscAlbedoSpecularIntensity),0.0,1.0);
`,
	'blue-crystal': /* glsl */ `
vec2 uv = vMiscUV0;
vec3 tangentNormal = miscNormal(texture2D(miscN,uv*miscNormalTiling).rg,1.0);
normal = miscFrameVector(miscTBN,tangentNormal);
vec2 tangentView = vec2(dot(miscView,miscTBN[0]),dot(miscView,miscTBN[1]));
vec4 detail = texture2D(miscD1,uv-.5*miscDepth*tangentView);
vec3 refracted = normalize(furnitureNativeWorld(transpose(mat3(viewMatrix))*(-miscView-normal*miscNormalDistortion)));
vec2 panorama = vec2(fract(atan(-refracted.x,-refracted.z)/6.28318530718),
  1.0-acos(clamp(refracted.y,-1.0,1.0))/3.14159265359);
vec3 refractColor = texture2D(miscS,panorama).rgb*miscCubeScale*miscRefractColor.rgb*miscRefractLumi;
vec3 inner = miscInnerColor2.rgb*miscInnerColor2.a;
vec3 inside = mix(mix(refractColor,inner,1.0-miscRefracAmount),inner,detail.b);
float detailMask = detail.r*mix(miscDetailAmount,1.0,detail.b);
inside = mix(inside,miscInnerDetailColorLight.rgb*miscInnerDetailColorLight.a,detailMask);
inside *= mix(miscInneEmissiveIntensityMin,miscInnerEmissiveIntensityMax,detail.b);

vec3 base = diffuseColor.rgb*miscSurfaceDetailColorTint.rgb*miscSurfaceEmissiveIntensity;
float coverage = diffuseColor.a;
vec3 body = mix(mix(inside,base,coverage),inside*base,miscUseBaseColorEmissiveLerp);
float fresnel = min(miscPow(1.0-abs(dot(miscView,normal)),miscFresnelPower),1.0)*detail.g;
body = mix(body,miscReflectionColor1.rgb*miscReflectionIntensity,fresnel);
float spec = miscPow(clamp(dot(normal,normalize(miscView+miscKeyDir)),0.0,1.0),miscSpecularRange);
float shine = miscPow(1.0-abs(dot(miscKeyDir,reflect(-miscView,normal))),miscSpecularWidth);
shine *= mix(.2,1.0,detail.b)*miscShinningPointIntensity*detail.a;
body += (vec3(spec+shine)+clamp(miscKeyColor,vec3(.12),vec3(1.5))*shine)*miscBlueCrystalSpecularColor.rgb*miscSpecularIntensity;
vec3 spark = miscGlints(uv,miscView,miscTBN,tangentNormal);
miscEmission = body*miscTotalEmissiveIntensity*mix(1.0,1.0-coverage,miscUseBaseColorEmissiveLerp)
  + spark*miscGlint_TotalEmissiveControl;
diffuseColor.rgb = clamp(mix(body,base,coverage*miscUseBaseColorEmissiveLerp)+spark*miscGlint_TotalBaseColorControl,0.0,1.0);
metalnessFactor = clamp(coverage*miscMetallic,0.0,1.0);
roughnessFactor = clamp(mix(miscRoughness,miscBase_Layer_Roughness,coverage),0.0,1.0);
`,
	'scene-masked': /* glsl */ `
vec4 channels = texture2D(miscO,vMiscUV0);
vec3 baseN = miscNormal(texture2D(miscN,vMiscUV0).rg,miscNormal_Intensity);
vec3 detailN = miscNormal(texture2D(miscN1,vMiscUV0*miscDetail_Normal_Adjust.yz).rg,miscDetail_Normal_Adjust.w);
normal = miscFrameVector(miscTBN,normalize(mix(baseN,miscBlendNormal(baseN,detailN),channels.a)));
diffuseColor.rgb *= miscBaseColor_Tint.rgb;
metalnessFactor = clamp(mix(miscMetallic_Min,miscMetallic_Max,channels.b),0.0,1.0);
roughnessFactor = clamp(mix(miscRoughness_Min,miscRoughness_Max,channels.g),0.0,1.0);
miscAO = miscAO_Intensity;
miscSpecular = miscSpecularValue;
`,
	'interact-srme': /* glsl */ `
vec4 srme = texture2D(miscO,miscBaseUV);
vec3 n = miscNormal(texture2D(miscN,vMiscUV0*miscNTiling).rg,1.0);
normal = miscFrameVector(miscTBN,n);
miscEmission = diffuseColor.rgb*miscEmissiveColorTint.rgb*mix(srme.a,srme.r,miscUseRChanAsEmissive)*miscHomeEmissiveToggle;
diffuseColor.rgb = clamp(diffuseColor.rgb*miscDiffuseColorTint.rgb,0.0,1.0);
metalnessFactor = clamp(mix(miscMetallic_Min,miscMetallic_Max,srme.b),0.0,1.0);
roughnessFactor = clamp(mix(miscRoughness_Min,miscRoughness_Max,srme.g),0.0,1.0);
miscSpecular = miscSpecularValue;
`,
	'gameplay17-panel': /* glsl */ `
vec4 channels = texture2D(miscO,vMiscUV0);
vec3 baseN = miscNormal(texture2D(miscN,vMiscUV0).rg,miscNormal_Intensity);
vec3 detailN = vec3(vec2(miscPanelDetailNormalRG),sqrt(1.0-2.0*pow(miscPanelDetailNormalRG,2.0)));
normal = miscFrameVector(miscTBN,normalize(mix(baseN,miscBlendNormal(baseN,detailN),channels.a)));
diffuseColor.rgb *= miscBaseColor_Tint.rgb*miscTotalIntensityControl;
metalnessFactor = clamp(mix(miscMetallic_Min,miscMetallic_Max,channels.b),0.0,1.0);
roughnessFactor = clamp(mix(miscRoughness_Min,miscRoughness_Max,channels.g),0.0,1.0);
miscAO = miscAO_Intensity;
miscSpecular = miscSpecularValue;
vec4 emission0 = texture2D(miscT,vMiscUV0);
vec4 emission1 = texture2D(miscT1,vMiscUV1);
miscEmission = max(emission0.rgb*emission0.a*miscEmissiveColor_Tint.rgb
                  + emission1.rgb*emission1.a*miscPattern_EmissiveColor_Tint.rgb,vec3(0.0));
// Preview the lit print as a diffuse panel under the fixture's front-side incident light.
miscEmission += diffuseColor.rgb * panelLightColor * (gl_FrontFacing ? 0.35 : 0.0) * RECIPROCAL_PI;
`,
};

export function applyMiscSurfaceShader(
	material: MeshStandardMaterial,
	profile: FurnitureMiscSurface,
	textures: Partial<Record<string, Texture | null>>,
): void {
	if (!readFurnitureMiscSurface(profile)) throw new Error('[MiscSurface] invalid native material contract');

	const sampling: Record<string, Texture> = {};
	for (const role of roles[profile.variant]) {
		const source = textures[role];
		if (!source) throw new Error(`[MiscSurface] missing native ${role} texture`);

		const t = profile.textures[role]!;
		const texture = cloneTextureInput(source, { images: [], usage: 'data', srgb: t.sRGB,
			mipmaps: t.mipmaps, nearest: t.nearest, addressX: t.addressX, addressY: t.addressY });
		if (t.cube) texture.wrapT = ClampToEdgeWrapping;
		sampling[role] = texture;
	}

	material.color.setRGB(1, 1, 1);
	material.side = profile.twoSided ? DoubleSide : FrontSide;
	material.alphaTest = profile.alphaCutoff;
	material.roughness = 1;
	material.metalness = 1;
	if (profile.alphaCutoff > 0 && sampling.D) {
		const map = sampling.D;
		map.channel = 0;
		if (profile.variant === 'color-glow') {
			const tiling = profile.scalars['UV Tiling'] ?? 1;
			map.repeat.set(tiling, tiling);
			map.offset.set(profile.scalars['X Offset'] ?? 0, profile.scalars['Y Offset'] ?? 0);
		} else if (profile.variant === 'interact-srme') {
			const tiling = profile.scalars.DiffuseTiling ?? 1;
			map.repeat.set(tiling, tiling);
			map.offset.set(0, 0);
		}
		map.updateMatrix();
		material.map = map;
	} else {
		material.map = null;
	}
	material.normalMap = material.metalnessMap = material.roughnessMap = material.aoMap = material.emissiveMap = null;
	material.addEventListener('dispose', () => Object.values(sampling).forEach((texture) => texture.dispose()));

	const keyDir = { value: new Vector3() };
	const keyColor = { value: new Vector3() };
	material.onBeforeRender = (renderer, scene, camera, geometry) => {
		if (profile.requiredUv.some((uv) => !geometry.getAttribute(uv === 0 ? 'uv' : `uv${uv}`))) {
			throw new Error('[MiscSurface] missing authored UV channel');
		}

		const lighting = getEditorMaterialPreviewContext(renderer, scene).lighting();
		keyDir.value.fromArray(lighting.primaryDirection).transformDirection(camera.matrixWorldInverse);
		keyColor.value.fromArray(lighting.primaryColor);
	};
	material.customProgramCacheKey = () => `misc-surface-${profile.variant}-3`;
	material.onBeforeCompile = (shader) => {
		const colorGlow = profile.variant === 'color-glow';
		const panelLight = profile.variant === 'gameplay17-panel' ? profile.panelLight : undefined;
		let uniforms = '';
		shader.uniforms.miscKeyDir = keyDir;
		shader.uniforms.miscKeyColor = keyColor;
		for (const [key, value] of Object.entries(profile.scalars)) {
			const name = key === 'Specular' ? 'miscSpecularValue' : uniformName(key);
			shader.uniforms[name] = { value };
			uniforms += `uniform float ${name};\n`;
		}
		for (const [key, value] of Object.entries(profile.colors)) {
			const name = uniformName(key);
			shader.uniforms[name] = { value: new Vector4(...value) };
			uniforms += `uniform vec4 ${name};\n`;
		}
		for (const [role, texture] of Object.entries(sampling)) {
			shader.uniforms[`misc${role}`] = { value: texture };
			uniforms += `uniform sampler2D misc${role};\n`;
		}
		if (sampling.S) {
			shader.uniforms.miscCubeScale = { value: profile.textures.S!.rgbScale };
			uniforms += 'uniform float miscCubeScale;\n';
		}

		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', `#include <common>
varying vec2 vMiscUV0, vMiscUV1;
#ifndef USE_UV1
attribute vec2 uv1;
#endif`)
			.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMiscUV0=uv; vMiscUV1=uv1;');
		if (panelLight) {
			shader.uniforms.panelLightColor = { value: new Vector3(...panelLight.color) };
			uniforms += 'uniform vec3 panelLightColor;\n';
		}
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', `#include <common>\n${uniforms}\n${common}\n${['simple-shell','color-glow','blue-crystal'].includes(profile.variant) ? glints : ''}`)
			.replace('#include <map_fragment>', colorGlow
				? `vec2 miscBaseUV = vMiscUV0*miscUV_Tiling+vec2(miscX_Offset,miscY_Offset);
diffuseColor *= texture2D(miscD,miscBaseUV);`
				: profile.variant === 'interact-srme' ? `vec2 miscBaseUV = vMiscUV0*miscDiffuseTiling;
vec4 miscBody = texture2D(miscD,miscBaseUV);
diffuseColor *= vec4(miscBody.rgb,mix(miscOpacityMin,miscOpacityMax,miscBody.a));`
					: profile.alphaCutoff > 0 ? 'diffuseColor *= texture2D(miscD,vMiscUV0);' : '')
			.replace('#include <normal_fragment_maps>', `
vec3 miscView = isOrthographic ? vec3(0,0,1) : normalize(vViewPosition);
mat3 miscTBN = miscTangentFrame(-vViewPosition,normal,vMiscUV0);
vec3 miscEmission = vec3(0);
float miscAO = 1.0;
float miscSpecular = .5;
${bodies[profile.variant]}`)
			.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += miscEmission;')
			.replace('#include <lights_physical_fragment>', nativeSpecular('miscSpecular'))
			.replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse *= miscAO;
#if defined(USE_ENVMAP) && defined(STANDARD)
 reflectedLight.indirectSpecular *= computeSpecularOcclusion(saturate(dot(normal,geometryViewDir)),miscAO,material.roughness);
#endif`);
	};
	material.needsUpdate = true;
}
