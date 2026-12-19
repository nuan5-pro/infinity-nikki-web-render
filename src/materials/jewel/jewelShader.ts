import {
	ClampToEdgeWrapping,
	LinearFilter,
	LinearMipmapLinearFilter,
	MeshBasicMaterial,
	MeshStandardMaterial,
	MirroredRepeatWrapping,
	NearestFilter,
	NoColorSpace,
	RepeatWrapping,
	SRGBColorSpace,
	Vector4,
	type BufferGeometry,
	type Texture,
} from 'three';
import { nativeWorldFrameGLSL } from '../nativeWorldFrame.js';

interface JewelTexture {
	parameter: string;
	sRGB: boolean;
	rgbScale: number;
	addressX: string;
	addressY: string;
	mipmaps: boolean;
	nearest: boolean;
	cube: boolean;
	bc5ZeroB?: boolean;
}

export interface FurnitureJewel {
	opal?: { parallax: boolean; heightGradient: boolean; geometry: 'native-opal-primitive-v1' };
	requiredUv: number[];
	family:
		| 'jewel'
		| 'blue-crystal'
		| 'blue-crystal-glint'
		| 'blue-crystal-translucent'
		| 'fake-transparent-glass'
		| 'opaque-crystal-cube'
		| 'jewelry-matcap'
		| 'jewelry-ornament-lines'
		| 'jewelry-ornament-caustics'
		| 'opal'
		| 'opal-skin-parallax';
	rgbReflection?: boolean;
	diffuseRefract?: boolean;
	faceNormal?: boolean;
	emissionOnly?: boolean;
	alphaMode: 'constant' | 'diffuse-a' | 'diffuse-r' | 'jewelry-r-a' | 'opal-a' | 'opal-parallax-a' | 'blue-crystal-fresnel';
	blend: 'opaque' | 'masked' | 'translucent';
	alphaCutoff: number;
	scalars: Record<string, number>;
	colors: Record<string, [number, number, number, number]>;
	textures: Record<string, JewelTexture>;
}

const families = new Set([
	'jewel',
	'blue-crystal',
	'blue-crystal-glint',
	'blue-crystal-translucent',
	'fake-transparent-glass',
	'opaque-crystal-cube',
	'jewelry-matcap',
	'jewelry-ornament-lines',
	'jewelry-ornament-caustics',
	'opal',
	'opal-skin-parallax',
]);

const alphaModes = new Set([
	'constant',
	'diffuse-a',
	'diffuse-r',
	'jewelry-r-a',
	'opal-a',
	'opal-parallax-a',
	'blue-crystal-fresnel',
]);

export function readFurnitureJewel(value: unknown): FurnitureJewel | null {
	if (!value || typeof value !== 'object') return null;

	const jewel = value as FurnitureJewel;
	if (
		!families.has(jewel.family) ||
		!alphaModes.has(jewel.alphaMode) ||
		!['opaque', 'masked', 'translucent'].includes(jewel.blend) ||
		!Number.isFinite(jewel.alphaCutoff) ||
		!jewel.scalars ||
		!jewel.colors ||
		!jewel.textures ||
		!Array.isArray(jewel.requiredUv) ||
		!jewel.requiredUv.every((channel) => Number.isInteger(channel) && channel >= 0 && channel <= 3)
	) return null;

	const variants = {
		'fake-transparent-glass': ['opaque', 'constant', ['D', 'N', 'O', 'D1', 'N1', 'S']],
		'blue-crystal-glint': ['opaque', 'constant', ['D', 'N', 'O', 'T', 'D1', 'B']],
		'blue-crystal-translucent': ['translucent', 'blue-crystal-fresnel', ['D', 'N', 'O', 'T', 'D1', 'B']],
		'jewelry-ornament-lines': ['masked', 'jewelry-r-a', ['D', 'N', 'O', 'T', 'D1', 'N1', 'O1', 'D2', 'N2', 'O2', 'B', 'S', 'C', 'M']],
		'jewelry-ornament-caustics': ['masked', 'jewelry-r-a', ['D', 'N', 'O', 'T', 'N1', 'D2', 'O2', 'S', 'C', 'M']],
		'opal-skin-parallax': ['masked', 'opal-parallax-a', ['D', 'N', 'O', 'T', 'B', 'C', 'D1']],
	} as const;
	if (jewel.family in variants) {
		const [blend, alphaMode, roles] = variants[jewel.family as keyof typeof variants];
		if (
			jewel.blend !== blend ||
			jewel.alphaMode !== alphaMode ||
			jewel.opal ||
			!roles.every((role) => jewel.textures[role]) ||
			(jewel.family === 'jewelry-ornament-lines' && ![0, 1, 2].every((uv) => jewel.requiredUv.includes(uv)))
		) return null;
		if (
			jewel.family === 'jewelry-ornament-caustics' &&
			(![0, 1].every((uv) => jewel.requiredUv.includes(uv)) ||
				Object.keys(jewel.textures).length !== roles.length ||
				(!!jewel.colors.Caustics_SelectUV?.[2] && !jewel.requiredUv.includes(2)) ||
				!!jewel.colors.Caustics_SelectUV?.[3])
		) return null;
	} else if (jewel.blend === 'translucent' || jewel.alphaMode === 'opal-parallax-a' || jewel.alphaMode === 'blue-crystal-fresnel') {
		return null;
	}

	if (
		!Object.values(jewel.scalars).every((item) => typeof item === 'number' && Number.isFinite(item)) ||
		!Object.values(jewel.colors).every((item) => Array.isArray(item) && item.length === 4 && item.every(Number.isFinite))
	) return null;
	if (
		jewel.colors.EmissiveTexTiling_2 &&
		(jewel.family !== 'opaque-crystal-cube' || !jewel.colors.EmissiveTexTiling)
	) return null;
	if (
		jewel.opal &&
		(jewel.family !== 'opal' ||
			jewel.opal.geometry !== 'native-opal-primitive-v1' ||
			typeof jewel.opal.parallax !== 'boolean' ||
			typeof jewel.opal.heightGradient !== 'boolean' ||
			(!jewel.opal.parallax && !jewel.opal.heightGradient))
	) return null;

	if (jewel.family === 'opal') {
		const low = jewel.colors.Gradient_Color_Low;
		const high = jewel.colors.Gradient_Color_High;
		if (!low || !high || !Number.isFinite(jewel.scalars.Depth)) return null;

		const gradient = low.slice(0, 3).some((value, index) => value !== high[index]);
		if (
			(jewel.scalars.Depth !== 0) !== !!jewel.opal?.parallax ||
			gradient !== !!jewel.opal?.heightGradient
		) return null;
		if (
			jewel.opal?.parallax &&
			(!jewel.textures.D1 ||
				jewel.textures.D1.parameter !== 'Parallax Texture' ||
				jewel.textures.D1.cube)
		) return null;
		if (
			gradient &&
			(!(jewel.scalars.MeshHeight! > 0) ||
				!['Vertical Gradient Power', 'Vertical Gradient Mult'].every((key) => Number.isFinite(jewel.scalars[key])))
		) return null;
	}

	for (const texture of Object.values(jewel.textures)) {
		if (
			!texture ||
			typeof texture.parameter !== 'string' ||
			typeof texture.sRGB !== 'boolean' ||
			!Number.isFinite(texture.rgbScale) ||
			texture.rgbScale < 1 ||
			typeof texture.cube !== 'boolean' ||
			typeof texture.mipmaps !== 'boolean' ||
			typeof texture.nearest !== 'boolean' ||
			![texture.addressX, texture.addressY].every((address) => ['TA_Wrap', 'TA_Clamp', 'TA_Mirror'].includes(address))
		) return null;
	}

	return jewel;
}

const parameterName = (name: string) => `j${name.replace(/[^a-zA-Z0-9_]/g, '_')}`;

const sharedFragment = /* glsl */ `
${nativeWorldFrameGLSL}
varying vec3 vJewelPosition;
varying vec3 vJewelNormal;
varying vec2 vJewelUV0;
varying vec2 vJewelUV1;
varying vec2 vJewelUV2;
varying vec2 vJewelUV3;
uniform bool jewelCoordinatesReady;
uniform bool jewelFaceNormal;
vec2 jewelUV(vec4 weights) {
  return weights.x*vJewelUV0 + weights.y*vJewelUV1 + weights.z*vJewelUV2 + weights.w*vJewelUV3;
}
vec3 jewelView() {
  return isOrthographic ? vec3(0.0,0.0,1.0) : normalize(-vJewelPosition);
}
mat3 jewelFrame(vec3 normal) {
  vec3 dx = dFdx(vJewelPosition), dy = dFdy(vJewelPosition);
  vec2 ux = dFdx(vJewelUV0), uy = dFdy(vJewelUV0);
  vec3 t = cross(dy, normal)*ux.x + cross(normal, dx)*uy.x;
  vec3 b = cross(dy, normal)*ux.y + cross(normal, dx)*uy.y;
  float magnitude = max(dot(t,t),dot(b,b));
  if (magnitude < 0.00000001) {
    t = normalize(cross(abs(normal.z)<0.9 ? vec3(0,0,1) : vec3(0,1,0),normal));
    return mat3(t,cross(normal,t),normal);
  }
  vec3 tn = dot(t,t) > 0.00000001 ? normalize(t) : normalize(cross(abs(normal.z)<0.9 ? vec3(0,0,1) : vec3(0,1,0),normal));
  vec3 bn = dot(b,b) > 0.00000001 ? normalize(b) : cross(normal,tn);
  return mat3(tn,bn,normal);
}
vec3 jewelNormal(vec2 rg, float flatten, mat3 frame) {
  vec2 xy = rg*2.0-1.0;
  vec3 n = vec3(xy,sqrt(max(1.0-dot(xy,xy),0.0)));
  return normalize(frame*mix(n,vec3(0,0,1),flatten));
}
vec3 jewelFacingNormal(vec3 normal) {
  return jewelFaceNormal && !gl_FrontFacing ? -normal : normal;
}
vec3 jewelCube(sampler2D panorama, vec3 viewDirection, float scale, float bias) {
  vec3 worldDirection = transpose(mat3(viewMatrix))*normalize(viewDirection);
  vec3 nativeDirection = normalize(furnitureNativeWorld(worldDirection));
  float u = atan(-nativeDirection.x,-nativeDirection.z)/6.28318530718;
  float v = 1.0-acos(clamp(nativeDirection.y,-1.0,1.0))/3.14159265359;
  return texture2D(panorama,vec2(fract(u),v),bias).rgb*scale;
}
vec3 jewelCube(sampler2D panorama, vec3 viewDirection, float scale) {
  return jewelCube(panorama,viewDirection,scale,0.0);
}
float jewelEdge(vec3 normal, vec3 view, float power) {
  return pow(max(abs(1.0-max(dot(normal,view),0.0)),0.0001),power);
}
vec3 jewelPowPositive(vec3 colour, float power) {
  vec3 result = pow(max(colour,vec3(0.00000001)),vec3(power));
  return vec3(colour.r>0.0 ? result.r : 0.0,colour.g>0.0 ? result.g : 0.0,colour.b>0.0 ? result.b : 0.0);
}
vec3 jewelClampPreserveHue(vec3 c) {
  vec3 p = max(c,vec3(0.0));
  float peak = max(p.r,max(p.g,p.b));
  return peak > 1.0 ? p / peak : p;
}
`;

const glassInteriorDeclarations = /* glsl */ `
vec2 jewelGlassRotate(vec2 p, float turn) {
  float angle = turn*6.28318530718;
  return mat2(cos(angle),-sin(angle),sin(angle),cos(angle))*p;
}
vec3 jewelGlassEffect(vec4 texel, float phase, float huePhase) {
  float weight = abs(sin(phase*6.28318530718));
  vec3 rgb = texel.rgb*weight;
  float grey = dot(rgb,vec3(.3,.59,.11));
  return mix(rgb,vec3(grey),abs(sin(huePhase*6.28318530718))*jEffectHueShiftIntensity);
}
`;

const fakeTransparentGlassCore = /* glsl */ `
mat3 frame = jewelFrame(normalize(vJewelNormal));
vec3 view = jewelView();
vec2 normalUV = vJewelUV0*jUV_Tiling_RG_Tiling_BA_Offset_.xy+jUV_Tiling_RG_Tiling_BA_Offset_.zw;
vec3 normal = jewelNormal(texture2D(jewelN,normalUV).rg,1.0-jBase_Normal_Intensity,frame);
vec3 interfaceNormal = normalize(mix(normal,frame[2],jRefractionFlatten));
float edge = jewelEdge(interfaceNormal,view,jFresnelRefractionExp);
float ratio = mix(jFresnelRefractionFracIn,1.0,edge)*jFresnelRefractionIntensity;
vec3 bent = normalize(mix(normalize(-view-interfaceNormal*jRefractionRatio),-normal,ratio));
float thickness = max(dot(interfaceNormal,view),0.0);
float thicknessTint = exp2(-thickness*jThickness_Darken);
vec3 interior = clamp(jewelCube(jewelS,bent,jewelScaleS,jFakeTransSharpness)-
  thicknessTint*jThickness_Opacity,0.0,1.0)*jSceneColorTint.rgb;

vec2 interiorUV = (vJewelUV0-0.5)*(jInnerMaskUVScale/25.0) + jInnerTexOffset.xy;
interiorUV += vec2(dot(frame[0],bent),dot(frame[1],bent))*jRefractionRatio;
vec4 inner = texture2D(jewelD,clamp(interiorUV,0.0,1.0));
if (any(lessThan(interiorUV,vec2(0.0))) || any(greaterThan(interiorUV,vec2(1.0)))) inner.a = 0.0;
interior = mix(interior,inner.rgb*jInnerTexTint.rgb,inner.a);
vec2 effectUV = interiorUV-0.5;
vec4 first = texture2D(jewelD1,effectUV*jEffectScaleOffset+0.5);
vec4 second = texture2D(jewelD1,jewelGlassRotate(effectUV*(jEffectScaleOffset+0.5*jEffectScale),jEffectRotateOffset)+0.5);
vec3 stars = jewelGlassEffect(first,0.0,0.0)+jewelGlassEffect(second,0.25,jEffectHueShiftOffset);
float starAlpha = second.a;
float blink = (sin((starAlpha+0.3)*6.28318530718)+jBlinkOffset)*jBlinkIntensity;
stars += starAlpha*blink*jInnerTexEffect_AlphaTint.rgb;
float radial = length(effectUV)*inversesqrt(jEffectRadius);
interior += stars*stars*(jEffectDensity > 0.0 ? exp(-pow(radial*jEffectDensity,4.0)) : 1.0);

vec4 mask = texture2D(jewelO,vJewelUV0);
float maskOpacity = clamp(mask.r+jMask_Opacity_intensity-1.0,0.0,1.0);
float thicknessOpacity = min(exp2(-thickness*jThickness),1.0);
float tintWeight = clamp(mix(max(jBase_Opacity-0.5,0.0),jThickness_Opacity,thicknessOpacity)+maskOpacity+jOpacity_Offset,0.0,1.0);
vec3 glass = mix(mix(interior,jTint_Color.rgb,tintWeight),jMask_Color.rgb,maskOpacity);
vec3 thicknessColor = mix(jThickness_Color.rgb,jTint_Color.rgb,1.0-thicknessOpacity);
glass = mix(glass,clamp(thicknessColor,0.0,1.0),jOpacity);
vec3 emission = glass*(1.0-jUseBaseColorTrans);
float flash = pow(clamp(sin(mask.a*6.28318530718)+jFlashOffset,0.0,1.0),jFlashPower);
emission += mask.b*flash*jEmissiveColor.rgb;

vec3 flowNormal = jewelNormal(texture2D(jewelN1,vJewelUV0*jFlowTexTiling.xy).rg,jFlowTexFlatten,frame);
float flowEdge = jewelEdge(flowNormal,view,jFresnel_Setting.x);
float ramp = smoothstep(jFresnel_Setting.z,jFresnel_Setting.z+jFresnel_Setting.w,
  mix(flowEdge,1.0,jFresnel_Setting.y));
vec3 low = mix(jFresnel_Color_Inner.rgb,jFresnel_Color_Mid.rgb,min(2.0*ramp,1.0));
vec3 high = mix(jFresnel_Color_Mid.rgb,jFresnel_Color_Outer.rgb,max(2.0*ramp-1.0,0.0));
jewelOutBase = clamp(glass*jUseBaseColorTrans,0.0,1.0);
jewelOutEmissive = max(emission+mix(low,high,ramp)*ramp,vec3(0.0));
`;

const blueCrystalGlintCore = (translucent: boolean) => /* glsl */ `
vec2 glintUV = jewelUV(jGlint_TextureUVSelect)*jGlint_TextureTiling;
vec2 sparkleOffset = tangentView*jGlint_HeightRatio*(jGlint_TextureDepth-0.5);
vec2 a = texture2D(jewelD1,glintUV+sparkleOffset).rg;
vec3 nativeView = normalize(furnitureNativeWorld(transpose(mat3(viewMatrix))*view));
vec2 b = texture2D(jewelD1,glintUV+sparkleOffset+nativeView.xy*jGlint_ShiningSpeed).rg;
vec2 sparkle = a*b;
float glintMask = texture2D(jewelB,vJewelUV0).r;
vec3 sparkleRGB = (pow(max(sparkle.r,0.0),jGlint_Size1)*jGlint_Color1.rgb*jGlint_Color1.a+
  pow(max(sparkle.g,0.0),jGlint_Size2)*jGlint_Color2.rgb*jGlint_Color2.a)*glintMask;
float crystalFacing = max(dot(normal,view),0.0);
vec3 crystalLight = max(sparkleRGB*jGlint_TotalEmissiveControl,0.0);
jewelOutBase = jewelClampPreserveHue(jewelOutBase+crystalLight*jGlint_TotalBaseColorControl);
jewelOutEmissive += crystalLight*0.45+body.rgb*max(jShinningPointIntensity,0.0);
${translucent ? `float jewelOpacity = clamp(jOpacicyFresnelBase+(1.0-jOpacicyFresnelBase)*
  pow(max(1.0-crystalFacing,0.0001),jOpacityFresnelExp),0.0,1.0);
jewelOutEmissive += 0.22*pow(max(1.0-crystalFacing,0.0),2.8)*mix(vec3(0.75,0.84,1.0),jewelClampPreserveHue(jReflectionColor1.rgb),0.45);` : ''}
`;

const jewelryOrnamentCore = (lines: boolean) => /* glsl */ `
mat3 frame = jewelFrame(normalize(vJewelNormal));
vec3 view = jewelView();
vec2 uv2u = vJewelUV1*vec2(jJewel_2U_TilingU,jJewel_2U_TilingV);
vec2 bodyUV = vJewelUV0*jJewel_D_Tiling*vec2(1.0,jJewel_D_Tiling_Y);
vec4 secondSample = texture2D(jewelT,uv2u);
vec4 bodySample = texture2D(jewelD,bodyUV);
${lines ? `
vec3 bodyNormal = jewelNormal(texture2D(jewelN,vJewelUV0*jJewel_N_Tiling).rg,0.0,frame);
vec3 secondNormal = jewelNormal(texture2D(jewelN1,uv2u).rg,1.0-jJewel_2UColor_N_Intensity,frame);
vec2 lineUV = vJewelUV0*jLine_TilingOffset.xy+jLine_TilingOffset.zw;
float lineWeight = texture2D(jewelB,vJewelUV2).r;
vec3 lineNormal = jewelNormal(texture2D(jewelN2,lineUV).rg,0.0,frame);
vec3 normal = normalize(mix(normalize(bodyNormal+secondNormal),lineNormal,lineWeight));` : `
vec2 twoRG = texture2D(jewelN1,uv2u).rg*2.0-1.0;
vec2 bodyRG = texture2D(jewelN,vJewelUV0*jJewel_N_Tiling,-1.0).rg*2.0-1.0;
vec3 two = mix(vec3(0.0,0.0,1.0),vec3(twoRG,sqrt(max(1.0-dot(twoRG,twoRG),0.0))),jJewel_2UColor_N_Intensity);
two.z += 1.0;
vec3 bodyDetail = vec3(-bodyRG,sqrt(max(1.0-dot(bodyRG,bodyRG),0.0)));
vec3 normal = normalize(frame*(two*dot(two,bodyDetail)-bodyDetail*two.z));`}
float edge = max(1.0-max(dot(normal,view),0.0),0.0001);
vec3 reflected = reflect(-view,normal);

float mask = texture2D(jewelM,vJewelUV1*vec2(jJewel_BlendMask_TilingU,jJewel_BlendMask_TilingV)).r;
float blend = clamp((1.0-clamp((mask-0.5)*max(jJewel_BlendMask_Contrast,0.0)+0.5+jJewel_BlendMask_Bias,0.0,1.0))*
  jJewel_ColorBlendStrength,0.0,1.0);
vec3 body = mix(bodySample.rgb,secondSample.rgb,blend);
vec3 matcap = texture2D(jewelC,normal.xy*vec2(.5,-.5)+.5).rgb*jJewel_MatcapColor.rgb;
vec3 strip = jJewel_StripSpecularColor.rgb*pow(max(1.0-abs(reflected.y),0.0),jJewel_StripSpecularWidth);
vec3 edgeLight = jJewel_EdgeLightColor.rgb*pow(edge,jJewel_EdgeLightRange);
vec4 srma = texture2D(jewelO,vJewelUV0);
float roughness = srma.g*jJewel_SRM_Adjust.g;
vec3 colour = body*(matcap+strip+edgeLight)*clamp(1.0-roughness*jJewel_RoughnessOnSpec,0.0,1.0);
vec3 hdr = jewelPowPositive(jewelCube(jewelS,reflect(-view,frame[2]),jewelScaleS),jJewel_HDR_Attributes.r);
colour += body*(jJewel_D_Tint.rgb+hdr*jJewel_HDRColorTint.rgb*(0.1+0.9*edge*edge*edge));

vec2 causticsUV = jewelUV(jCaustics_SelectUV);
vec2 tangentView = vec2(dot(frame[0],view),dot(frame[1],view));
vec2 flow = (texture2D(jewelO2,causticsUV*jCaustics_FlowmapTiling.xy).rg*2.0-1.0)*jCaustics_FlowmapIntensity;
causticsUV += tangentView*(jCaustics_Depth*0.05-0.025);
vec3 caustics = texture2D(jewelD2,causticsUV*jCaustics_Tiling_1.xy+flow).rgb+
  texture2D(jewelD2,causticsUV*jCaustics_Tiling_2.xy+flow).rgb;
vec3 emission = (colour*jJewel_Emissive+caustics*jCaustics_Color.rgb)*jEmissive_Day.rgb;
${lines ? `
vec3 line = texture2D(jewelD1,lineUV).rgb;
vec4 lineORM = texture2D(jewelO1,lineUV);
jewelOutBase = mix(jewelClampPreserveHue(colour),clamp(line,0.0,1.0),lineWeight);
jewelOutEmissive = mix(max(emission,vec3(0.0))*0.55,max(line*jLine_EmissiveColor.rgb,vec3(0.0))*0.55,lineWeight);
jewelOutRoughness = mix(clamp(roughness,0.04,1.0),clamp(lineORM.g,0.04,1.0),lineWeight);
jewelOutMetalness = mix(clamp(jJewel_SRM_Adjust.a,0.0,1.0),clamp(lineORM.b,0.0,1.0),lineWeight);` : `
jewelOutBase = jewelClampPreserveHue(colour);
jewelOutEmissive = max(emission,vec3(0.0))*0.55;
jewelOutRoughness = clamp(roughness,0.04,1.0);
jewelOutMetalness = clamp(jJewel_SRM_Adjust.a,0.0,1.0);`}
`;

const classicCore = (emissionOnly: boolean) => /* glsl */ `
mat3 frame = jewelFrame(normalize(vJewelNormal));
vec4 normalSample = texture2D(jewelN,vJewelUV0*jJewel_N_Tiling);
vec3 tangentNormal = jewelNormal(normalSample.rg,jJewel_N_Flatness,frame);
vec3 normal = jewelFacingNormal(tangentNormal);
vec3 view = jewelView();
vec3 reflection = reflect(-view,normal);
vec3 tint = mix(jJewel_D_Tint.rgb*jJewel_D_Tint.a,
  jJewel_D_EdgeTint.rgb*jJewel_D_EdgeTint.a,jewelEdge(normal,view,jD_EdgeTintRange));
vec4 body = texture2D(jewelD,jewelUV(jJewel_D_UV)*jJewel_D_Tiling);
vec3 base = body.rgb*tint;
float materialMask = mix(body.a,1.0,jUseAlphaMask);
vec3 refraction = jewelCube(jewelO,-normalize(view+tangentNormal*jRefraction_Distortion),jewelScaleO);
vec3 core = mix(base,base*refraction*jJewel_Refraction_Tint.rgb*jJewel_Refraction_Tint.a,
  materialMask*jRefractionAmount);
float fresnel = 0.04+0.96*jewelEdge(normal,view,jReflectionExp);
core += base*jewelCube(jewelO,reflection,jewelScaleO)*fresnel*
  jJewel_Reflection_Tint.rgb*jJewel_Reflection_Tint.a;
vec2 tangentView = vec2(dot(frame[0],view),dot(frame[1],view));
vec2 bumpUV = (vJewelUV0+(normalSample.rg*2.0-vec2(1.5))*jBumpNormal_Intensity)*jBumpPattern_Tiling;
bumpUV += tangentView*(-0.6*jBumpPattern_Height);
float pattern = dot(texture2D(jewelT,bumpUV).rgb,jBumpPatternChannel.rgb);
pattern *= mix(1.0,materialMask,jUseAlphaAsMask);
core += base*pattern*jBumpPattern_Color.rgb*jBumpPattern_Color.a;
vec3 classicEmissive = max(core,vec3(0.0))*jTotalIntensityControl*jHomeEmissiveToggle*
  jJewel_Emissive*clamp(jJewel_EmissiveInShadow,0.5,1.0)*${emissionOnly ? '0.30' : '0.26'};
float classicEmPeak = max(classicEmissive.r,max(classicEmissive.g,classicEmissive.b));
jewelOutBase = ${emissionOnly ? 'vec3(0.0)' : 'jewelClampPreserveHue(core*jTotalIntensityControl)'};
jewelOutEmissive = classicEmissive/(1.0+classicEmPeak*0.75);
jewelOutRoughness = 0.16;
jewelOutMetalness = 0.22;
`;

const blueCore = (rgbReflection: boolean, diffuseRefract: boolean) => /* glsl */ `
mat3 frame = jewelFrame(normalize(vJewelNormal));
vec3 view = jewelView();
vec3 tangentNormal = jewelNormal(texture2D(jewelN,vJewelUV0*jNormalTiling).rg,0.0,frame);
vec3 normal = jewelFacingNormal(tangentNormal);
vec2 tangentView = vec2(dot(frame[0],view),dot(frame[1],view));
vec4 detail = texture2D(jewelT,vJewelUV0-0.5*jDepth*tangentView);
vec3 cubeColour = jewelCube(jewelO,-normalize(view+tangentNormal*jNormalDistortion),jewelScaleO);
vec3 refracted = cubeColour;
refracted *= jRefractColor.rgb*jRefractLumi;
vec3 inner2 = jInnerColor2.rgb*jInnerColor2.a;
vec4 body = texture2D(jewelD,vJewelUV0);
${diffuseRefract ? 'inner2 *= body.rgb;' : ''}
refracted = mix(inner2,refracted,jRefracAmount);
refracted = mix(refracted,inner2,detail.b);
refracted = mix(refracted,jInnerDetailColorLight.rgb*jInnerDetailColorLight.a,
  detail.r*mix(jDetailAmount,1.0,detail.b));
refracted *= mix(jInneEmissiveIntensityMin,jInnerEmissiveIntensityMax,detail.b);
vec3 surface = body.rgb*jSurfaceDetailColorTint.rgb*jSurfaceEmissiveIntensity;
vec3 colour = mix(mix(refracted,surface,body.a),refracted*surface,jUseBaseColorEmissiveLerp);
float facing = pow(max(1.0-abs(dot(normal,view)),0.0),jFresnelPower);
colour += ${rgbReflection ? 'facing*detail.rgb*cubeColour.r' : 'vec3(facing*detail.g)'}*(jReflectionColor1.rgb*jReflectionIntensity-colour);
vec3 base = mix(colour,surface,body.a*jUseBaseColorEmissiveLerp);
vec3 emission = colour*jTotalEmissiveIntensity*(1.0-body.a*jUseBaseColorEmissiveLerp);
jewelOutBase = jewelClampPreserveHue(base);
jewelOutEmissive = max(emission,vec3(0.0))*0.45;
jewelOutRoughness = 0.14;
jewelOutMetalness = 0.06;
`;

const opaqueCubeCore = (splitEmission: boolean) => /* glsl */ `
mat3 frame = jewelFrame(normalize(vJewelNormal));
vec3 view = jewelView();
vec3 normal = jewelFacingNormal(jewelNormal(texture2D(jewelN,vJewelUV0*jBaseTiling).rg,0.0,frame));
vec2 tangentView = clamp(vec2(dot(frame[0],view),dot(frame[1],view)),vec2(-1.0),vec2(1.0));
vec2 bodyUV = vJewelUV0*jBaseTiling + tangentView*(0.05*jBase_Color_Depth-0.025);
vec3 body = texture2D(jewelD,bodyUV).rgb;
vec3 cubeSample = max(jewelCube(jewelS,mix(-view,reflect(-view,normal),jUseNormalReflection),jewelScaleS,max(jCubemapSharpness,1.5)),vec3(0.0));
float cubeLuma = dot(cubeSample,vec3(0.2126,0.7152,0.0722));
vec3 cubeMod = mix(cubeSample,vec3(cubeLuma),0.65);
body *= mix(vec3(0.42),vec3(1.12),cubeMod/(0.65+cubeMod));
vec2 emissionUV = jewelUV(jEmissiveSelectUV)+tangentView*(0.05*jEmissive_Depth-0.025);
vec2 flow = texture2D(jewelO,jewelUV(jEmissiveSelectUV)*jFlowmapTiling.xy).rg*2.0-1.0;
vec2 flowOffset = flow*jFlowmapIntensity;
vec3 emission = ${splitEmission ? '' : '2.0*'}texture2D(jewelT,emissionUV*jEmissiveTexTiling.xy+flowOffset).rgb;
${splitEmission ? 'emission += texture2D(jewelT,emissionUV*jEmissiveTexTiling_2.xy+flowOffset).rgb;' : ''}
emission = emission*jEmissiveColor.rgb+body*jEmissiveTintColor.rgb;
float edge = jewelEdge(normal,view,jFresnel_Setting.x);
float f = edge*(1.0-jFresnel_Setting.y)+jFresnel_Setting.y;
float range = clamp((f-jFresnel_Setting.z)/jFresnel_Setting.w,0.0,1.0);
range = range*range*(3.0-2.0*range);
vec3 inner = mix(jFresnel_Color_Inner.rgb,jFresnel_Color_Mid.rgb,min(range*2.0,1.0));
vec3 outer = mix(jFresnel_Color_Mid.rgb,jFresnel_Color_Outer.rgb,clamp((range-0.5)*2.0,0.0,1.0));
emission += mix(inner,outer,range)*range;
vec3 cubeEm = max(emission,vec3(0.0))*0.28;
float cubeEmPeak = max(cubeEm.r,max(cubeEm.g,cubeEm.b));
jewelOutBase = jewelClampPreserveHue(body*jTintColor.rgb);
jewelOutEmissive = cubeEm/(1.0+cubeEmPeak*0.45);
jewelOutRoughness = 0.16;
jewelOutMetalness = 0.18;
`;

const jewelryCore = /* glsl */ `
mat3 frame = jewelFrame(normalize(vJewelNormal));
vec3 view = jewelView();
vec3 tangentNormal = jewelNormal(texture2D(jewelN,vJewelUV0*jJewel_N_Tiling).rg,jJewel_N_Flatness,frame);
vec3 normal = jewelFacingNormal(tangentNormal);
float facing = max(dot(view,normal),0.0);
float edge3 = pow(max(abs(1.0-facing),0.0001),3.0);
vec4 srma = texture2D(jewelO1,vJewelUV0);
vec2 secondUV = mix(vJewelUV0,vJewelUV1,jJewel_2UColor_UV);
secondUV = mix(secondUV,vJewelUV2,clamp(jJewel_2UColor_UV-1.0,0.0,1.0));
secondUV = mix(secondUV,vJewelUV3,clamp(jJewel_2UColor_UV-2.0,0.0,1.0));
vec4 secondSample = texture2D(jewelT,secondUV);
vec3 second = clamp(secondSample.rgb+vec3(jIsApplyingDIYColor),0.0,1.0);
vec4 bodySample = texture2D(jewelD,jewelUV(jJewel_D_UV)*vec2(jJewel_D_Tiling,jJewel_D_Tiling*jJewel_D_Tiling_Y));
vec3 body = bodySample.rgb*second;
vec3 matcap = texture2D(jewelO,vec2(normal.x,-normal.y)*0.5+0.5).rgb*jJewel_MatcapColor.rgb*body;
matcap *= 1.0-clamp(srma.g*jJewel_SRM_Adjust.g,0.0,1.0)*jJewel_RoughnessOnSpec;
vec3 fake = jewelCube(jewelC,-normalize(view+tangentNormal*(0.1+(jJewel_IOR-0.1)*edge3)),jewelScaleC);
fake *= body*jJewel_FakeBackGroundColorTint.rgb;
vec2 detailUV = vJewelUV0*jJewel_DetailMap_Tiling_Offset.xy+jJewel_DetailMap_Tiling_Offset.zw;
vec3 detail = texture2D(jewelD1,detailUV).rgb*body*jJewel_DetailColorTint.rgb;
vec2 tangentView = vec2(dot(frame[0],view),dot(frame[1],view));
vec2 reflectUV = vJewelUV0*jJewel_ReflectNTiling-0.6*jJewel_ReflectNHeight*tangentView;
vec3 reflectionNormal = jewelNormal(texture2D(jewelN1,reflectUV).rg,0.0,frame);
vec3 reflected = reflect(-view,reflectionNormal);
vec3 refracted = -normalize(view+3.0*reflectionNormal);
vec3 hdr = jewelCube(jewelS,mix(reflected,refracted,jJewel_DiamondDistortion),jewelScaleS);
float hdrGray = dot(hdr,vec3(0.3,0.59,0.11));
hdr = mix(vec3(hdrGray),hdr,clamp(jJewel_HDR_Attributes.g,0.0,1.0));
hdr = jewelPowPositive(hdr,jJewel_HDR_Attributes.r);
vec3 axis = vec3(0.57735026919);
float angle = jJewel_HDR_Attributes.b*6.28318530718;
hdr = hdr*cos(angle)+cross(axis,hdr)*sin(angle)+axis*dot(axis,hdr)*(1.0-cos(angle));
hdr *= (0.1+0.9*edge3)*body*jJewel_HDRColorTint.rgb*mix(1.0,srma.a,jJewel_UseHDRMask_SRMA_A_);
float pseudoOpacity = min(1.0,max(clamp(srma.a+jJewel_UseHDRMask_SRMA_A_,0.0,1.0)*jJewel_Opacity,
  clamp(max(detail.r,max(detail.g,detail.b)),0.0,1.0)));
vec3 colour = mix(fake,hdr+detail+body*jJewel_D_Tint.rgb,pseudoOpacity)+matcap;
vec3 diy = (secondSample.rgb*jDIY_UserColor.rgb+vec3(jDIY_BaseColorBias))*jDIY_BaseColorScale;
colour = mix(colour,diy*mix(colour,vec3(dot(colour,vec3(0.3,0.59,0.11))),0.9),jIsApplyingDIYColor);
float emissionMask = clamp(srma.r+1.0-jJewel_UseEmissiveMask_SRMA_R_,0.0,1.0);
vec3 matcapColor = max(colour,vec3(0.0));
float matcapPeak = max(matcapColor.r,max(matcapColor.g,matcapColor.b));
vec3 matcapEm = matcapColor*emissionMask*jJewel_Emissive*0.14;
float matcapEmPeak = max(matcapEm.r,max(matcapEm.g,matcapEm.b));
jewelOutBase = matcapPeak > 1.0 ? (matcapColor/matcapPeak)*0.78 : matcapColor;
jewelOutEmissive = matcapEm/(1.0+matcapEmPeak*1.15);
jewelOutRoughness = clamp(srma.g*jJewel_SRM_Adjust.g,0.04,1.0);
jewelOutMetalness = clamp(jJewel_SRM_Adjust.a,0.0,1.0);
`;

const opalParallax = /* glsl */ `
varying vec3 vJewelTangent;
varying float vJewelHandedness;
mat3 jewelNativeFrame() {
  return mat3(vJewelTangent, -cross(vJewelNormal,vJewelTangent)*vJewelHandedness, vJewelNormal);
}
vec2 jewelOpalParallax(vec2 uv, vec3 view, mat3 frame) {
  vec3 tangentView = normalize(vec3(dot(frame[0],view),dot(frame[1],view),dot(frame[2],view)));
  float z = max(abs(tangentView.z), 1e-4);
  float fade = 1.0-z;
  fade *= fade;
  fade *= fade;
  fade *= fade;
  fade = 1.0-fade;
  vec3 ray = vec3(-jDepth*fade*tangentView.xy/z,1.0);
  float rayLength = length(ray.xy);
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  vec3 march = vec3(uv,0.0);
  for (int i=0; i<8; i++) {
    vec2 rg = textureGrad(jewelD1,march.xy,dx,dy).rg;
    float denominator = max(rayLength+rg.r, 1e-5);
    float stepSize = clamp(1.0-rg.g-march.z,0.0,1.0)*rg.r/denominator;
    march += ray*stepSize;
  }
  vec3 halfStep = ray*(march.z*0.5);
  vec3 point = vec3(uv,0.0)+halfStep;
  for (int i=0; i<8; i++) {
    float height = 1.0-textureGrad(jewelD1,point.xy,dx,dy).g;
    halfStep *= 0.5;
    point += point.z<height ? halfStep : -halfStep;
  }
  return point.xy;
}
`;

const opalCore = (opal: FurnitureJewel['opal'], fastParallax = false) => /* glsl */ `
mat3 frame = ${opal?.parallax ? 'jewelNativeFrame()' : 'jewelFrame(normalize(vJewelNormal))'};
vec3 view = jewelView();
float sourceFacing = dot(view,normalize(vJewelNormal));
float side = jDiffuse_Color_Bleed_Fresnel_Side;
float bleed = clamp(sourceFacing*clamp(side,0.0,1.0)+(1.0-sourceFacing)*clamp(-side,0.0,1.0)+jDiffuse_Color_Bleed_Fresnel_Offset,0.0,1.0);
vec3 normal = jewelNormal(texture2D(jewelN,vJewelUV0).rg,1.0-jTop_Layer_Normal_Intensity*bleed,frame);
vec2 uv = vJewelUV0*jUV_Tile;
${opal?.parallax ? 'uv = jewelOpalParallax(uv,view,frame);' : fastParallax ? `
vec2 tangentView = vec2(dot(frame[0],view),dot(frame[1],view));
vec2 parallax = texture2D(jewelD1,uv).rg;
uv -= tangentView*jDepth*(1.0-parallax.g)*parallax.r;` : ''}
vec4 bodySample = texture2D(jewelD,uv);
vec3 emissiveSample = texture2D(jewelT,uv).rgb;
float pattern = texture2D(jewelB,vJewelUV0).r;
vec2 noiseUV = (vJewelUV0+(vec2(normalize(vJewelNormal).x,-normalize(vJewelNormal).y)+pattern)*jHolo_Distortion_Intensity)*jHolo_Pattern_Tiling;
float noise = texture2D(jewelC,noiseUV).r;
float breath = noise>=0.5 ? 1.0+jHolo_Mask_Edge_Softness*(noise*noise-1.0) : jHolo_Mask_Edge_Softness*noise*noise;
vec3 emission = mix(jBase_Emissive_Color.rgb,jewelPowPositive(emissiveSample,jEmissiveMapExp)*jEmissiveMapIntensity,breath);
vec4 orm = texture2D(jewelO,vJewelUV0);
${
	opal?.heightGradient || fastParallax
		? `
float heightRatio = clamp(vJewelObjectHeight/jMeshHeight,0.0,1.0);
float heightWeight = heightRatio>0.0 ? clamp(pow(heightRatio,jVertical_Gradient_Power)*jVertical_Gradient_Mult,0.0,1.0) : 0.0;
vec3 heightColour = mix(jGradient_Color_Low.rgb,jGradient_Color_High.rgb,heightWeight);`
		: 'vec3 heightColour = jGradient_Color_Low.rgb;'
}
emission = emission*heightColour+orm.a*jCurvature_Emissive_Color.rgb;
float emissiveMask = mix(jAO_Min,jAO_Max,orm.r);
emissiveMask = emissiveMask>0.0 ? pow(emissiveMask,jEmissive_Mask_Power) : 0.0;
emission *= emissiveMask*jEimssive_Overall_Intensity_Day*jHomeEmissiveToggle;
vec3 background = mix(jBase_Background_Color.rgb,bodySample.rgb,jBaseColor_Edge_Alpha);
vec3 base = mix(background,bodySample.rgb,emissiveSample.r);
base = mix(jBaseColor_Edge.rgb,base,bleed);
jewelOutBase = jewelClampPreserveHue(base);
jewelOutEmissive = max(emission,vec3(0.0))*0.45;
jewelOutRoughness = clamp(orm.g,0.08,1.0);
jewelOutMetalness = clamp(orm.b,0.0,1.0);
`;

/** Captured material colour with UE5 DefaultLit PBR response on lit jewel families. */
export function createJewelMaterial(
	jewel: FurnitureJewel,
	textures: Partial<Record<string, Texture | null>>,
): MeshBasicMaterial | MeshStandardMaterial {
	const litPbr = jewel.family !== 'fake-transparent-glass' && !(jewel.family === 'jewel' && jewel.emissionOnly);
	const fastOpal = jewel.family === 'opal-skin-parallax';
	const height = Boolean(jewel.opal?.heightGradient || fastOpal);
	const owned: Texture[] = [];
	const sampling: Record<string, Texture> = {};
	const samplerMap = new Map<string, { role: string; texture: Texture }>();
	const samplerRoles: string[] = [];
	const samplerAliases: string[] = [];
	const samplerAliasPairs: string[] = [];

	const wrap = (value: string) =>
		value === 'TA_Clamp'
			? ClampToEdgeWrapping
			: value === 'TA_Mirror'
				? MirroredRepeatWrapping
				: RepeatWrapping;

	for (const [role, contract] of Object.entries(jewel.textures)) {
		const source = textures[role];
		if (!source) throw new Error(`[ModelManager][Jewel] missing captured source role ${role}`);

		const key = JSON.stringify([
			source.source.uuid,
			source.type,
			source.format,
			source.internalFormat,
			contract.cube ? false : source.flipY,
			source.premultiplyAlpha,
			source.unpackAlignment,
			source.anisotropy,
			contract.sRGB,
			contract.cube ? 'TA_Wrap' : contract.addressX,
			contract.cube ? 'TA_Clamp' : contract.addressY,
			contract.mipmaps,
			contract.nearest,
		]);
		const shared = samplerMap.get(key);
		if (shared) {
			sampling[role] = shared.texture;
			samplerAliases.push(`#define jewel${role} jewel${shared.role}`);
			samplerAliasPairs.push(`${role}=${shared.role}`);
			continue;
		}

		const texture = source.clone();
		texture.colorSpace = contract.sRGB ? SRGBColorSpace : NoColorSpace;
		texture.wrapS = contract.cube ? RepeatWrapping : wrap(contract.addressX);
		texture.wrapT = contract.cube ? ClampToEdgeWrapping : wrap(contract.addressY);
		texture.generateMipmaps = contract.mipmaps;
		texture.magFilter = contract.nearest ? NearestFilter : LinearFilter;
		texture.minFilter = contract.nearest
			? NearestFilter
			: contract.mipmaps
				? LinearMipmapLinearFilter
				: LinearFilter;
		if (contract.cube) texture.flipY = false;
		texture.needsUpdate = true;
		sampling[role] = texture;
		owned.push(texture);
		samplerMap.set(key, { role, texture });
		samplerRoles.push(`jewel${role}`);
	}
	const samplerLayoutKey = samplerAliasPairs.join(',');

	const useAlphaMask = (jewel.scalars.UseAlphaMask ?? 0) !== 0;
	const cutoutMap =
		jewel.blend === 'masked' &&
		(jewel.alphaMode === 'jewelry-r-a' ||
			jewel.alphaMode === 'opal-a' ||
			jewel.alphaMode === 'opal-parallax-a' ||
			(jewel.alphaMode === 'diffuse-a' && useAlphaMask))
			? (sampling.D ?? null)
			: null;
	const cutoutAlphaMap =
		jewel.blend === 'masked' && jewel.alphaMode === 'diffuse-r' && useAlphaMask
			? (sampling.D ?? null)
			: null;

	const material = litPbr
		? new MeshStandardMaterial({
			map: cutoutMap,
			alphaMap: cutoutAlphaMap,
			roughness: 0.2,
			metalness: 0.1,
			transparent: jewel.blend === 'translucent',
			opacity: 1,
			depthWrite: jewel.blend !== 'translucent',
			alphaTest: jewel.blend === 'masked' ? jewel.alphaCutoff : 0,
			forceSinglePass: true,
		})
		: new MeshBasicMaterial({
			map: cutoutMap,
			alphaMap: cutoutAlphaMap,
			transparent: jewel.blend === 'translucent',
			opacity: 1,
			depthWrite: jewel.blend !== 'translucent',
			alphaTest: jewel.blend === 'masked' ? jewel.alphaCutoff : 0,
			forceSinglePass: true,
		});
	if (jewel.opal?.parallax) material.defines = { USE_TANGENT: '' };
	material.userData.jewel = jewel;
	material.addEventListener('dispose', () => owned.forEach((texture) => texture.dispose()));

	const usedUvs = new Set<number>(jewel.requiredUv);
	usedUvs.add(0);
	const uvWeights = Object.entries(jewel.colors)
		.filter(([key]) => ['Jewel_D_UV', 'EmissiveSelectUV', 'Glint_TextureUVSelect', 'Caustics_SelectUV'].includes(key))
		.map(([, value]) => value);
	for (const weights of uvWeights) {
		weights.forEach((weight, index) => {
			if (weight !== 0) usedUvs.add(index);
		});
	}
	if (jewel.family === 'jewelry-matcap') {
		const selected = jewel.scalars.Jewel_2UColor_UV ?? 0;
		for (let index = 1; index <= Math.min(3, Math.ceil(selected)); index++) usedUvs.add(index);
	}
	if (jewel.family === 'jewelry-ornament-lines') {
		usedUvs.add(1);
		usedUvs.add(2);
	} else if (jewel.family === 'jewelry-ornament-caustics') {
		usedUvs.add(1);
	}

	const ready = { value: true };
	const checkedGeometries = new WeakMap<BufferGeometry, boolean>();
	material.onBeforeRender = (_renderer, _scene, _camera, geometry) => {
		const cached = checkedGeometries.get(geometry);
		if (cached !== undefined) {
			ready.value = cached;
			return;
		}

		const count = geometry.getAttribute('position')?.count;
		if (height) {
			const h = geometry.getAttribute('_jewel_object_height');
			if (!count || !h || h.itemSize !== 1 || h.count !== count) {
				throw new Error('[ModelManager][Jewel] missing Opal original local height');
			}
		}
		if (jewel.opal?.parallax) {
			const tangent = geometry.getAttribute('tangent');
			if (!count || !tangent || tangent.itemSize !== 4 || tangent.count !== count) {
				throw new Error('[ModelManager][Jewel] Opal POM requires native tangent');
			}
		}

		let ok = true;
		for (const channel of usedUvs) {
			if (!geometry.getAttribute(channel === 0 ? 'uv' : `uv${channel}`)) {
				ok = false;
				break;
			}
		}
		checkedGeometries.set(geometry, ok);
		ready.value = ok;
	};

	const uvKey = [...usedUvs].sort().join(',');
	material.customProgramCacheKey = () =>
		`jewel-native-6:${JSON.stringify([
			jewel.family,
			litPbr,
			jewel.alphaMode,
			!!jewel.emissionOnly,
			!!jewel.rgbReflection,
			!!jewel.diffuseRefract,
			!!jewel.colors.EmissiveTexTiling_2,
			jewel.opal,
			uvKey,
			Object.keys(jewel.textures)
				.filter((role) => jewel.textures[role]?.bc5ZeroB)
				.sort(),
			samplerLayoutKey,
		])}`;

	material.onBeforeCompile = (shader) => {
		shader.uniforms.jewelCoordinatesReady = ready;
		shader.uniforms.jewelFaceNormal = { value: !!jewel.faceNormal };

		let uniforms = '';
		const opalDeclarations = `${jewel.opal?.parallax ? 'varying vec3 vJewelTangent;\nvarying float vJewelHandedness;\n' : ''}${height ? 'varying float vJewelObjectHeight;\n' : ''}`;
		for (const [key, value] of Object.entries(jewel.scalars)) {
			const name = parameterName(key);
			shader.uniforms[name] = { value };
			uniforms += `uniform float ${name};\n`;
		}

		for (const [key, value] of Object.entries(jewel.colors)) {
			const name = parameterName(key);
			shader.uniforms[name] = { value: new Vector4(...value) };
			uniforms += `uniform vec4 ${name};\n`;
		}

		if (samplerRoles.length) uniforms += `uniform sampler2D ${samplerRoles.join(',')};\n`;
		if (samplerAliases.length) uniforms += `${samplerAliases.join('\n')}\n`;
		for (const [role, texture] of Object.entries(sampling)) {
			shader.uniforms[`jewel${role}`] = { value: texture };
			shader.uniforms[`jewelScale${role}`] = { value: jewel.textures[role]!.rgbScale };
			uniforms += `uniform float jewelScale${role};\n`;
			if (jewel.textures[role]?.bc5ZeroB) {
				uniforms += `vec4 jewelSample${role}(vec2 uv) { vec4 pixel=texture2D(jewel${role},uv); pixel.b=0.0; return pixel; }\n`;
			}
		}

		const uvAttrs = [1, 2, 3]
			.filter((ch) => usedUvs.has(ch))
			.map((ch) => `#ifndef USE_UV${ch}\nattribute vec2 uv${ch};\n#endif`)
			.join('\n');
		shader.vertexShader =
		/* glsl */ `
varying vec3 vJewelPosition;
varying vec3 vJewelNormal;
varying vec2 vJewelUV0;
varying vec2 vJewelUV1;
varying vec2 vJewelUV2;
varying vec2 vJewelUV3;
${uvAttrs}
` +
			opalDeclarations +
			(height ? 'attribute float _jewel_object_height;\n' : '') +
			shader.vertexShader
				.replace('#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )', '#if 1')
				.replace(
					'#include <project_vertex>',
					`#include <project_vertex>
vJewelPosition = mvPosition.xyz;
vJewelNormal = normalize(transformedNormal);
vJewelUV0 = uv;
vJewelUV1 = ${usedUvs.has(1) ? 'uv1' : 'vec2(0.0)'};
vJewelUV2 = ${usedUvs.has(2) ? 'uv2' : 'vec2(0.0)'};
vJewelUV3 = ${usedUvs.has(3) ? 'uv3' : 'vec2(0.0)'};
${
	jewel.opal?.parallax
		? `
float jewelFrameParity = sign(determinant(mat3(modelMatrix)));
#ifdef USE_BATCHING
jewelFrameParity *= sign(determinant(mat3(batchingMatrix)));
#endif
#ifdef USE_INSTANCING
jewelFrameParity *= sign(determinant(mat3(instanceMatrix)));
#endif
vJewelTangent = normalize(transformedTangent);
vJewelHandedness = tangent.w*jewelFrameParity;`
		: ''
}
${height ? 'vJewelObjectHeight = _jewel_object_height;' : ''}`,
				);

		let core = classicCore(!!jewel.emissionOnly);
		switch (jewel.family) {
		case 'blue-crystal':
			core = blueCore(!!jewel.rgbReflection, !!jewel.diffuseRefract);
			break;
		case 'blue-crystal-glint':
		case 'blue-crystal-translucent':
			core = blueCore(false, false) + blueCrystalGlintCore(jewel.family === 'blue-crystal-translucent');
			break;
		case 'fake-transparent-glass':
			core = fakeTransparentGlassCore;
			break;
		case 'opaque-crystal-cube':
			core = opaqueCubeCore(!!jewel.colors.EmissiveTexTiling_2);
			break;
		case 'jewelry-matcap':
			core = jewelryCore;
			break;
		case 'jewelry-ornament-lines':
		case 'jewelry-ornament-caustics':
			core = jewelryOrnamentCore(jewel.family === 'jewelry-ornament-lines');
			break;
		case 'opal':
			core = opalCore(jewel.opal);
			break;
		case 'opal-skin-parallax':
			core = opalCore(undefined, true);
			break;
		}

		for (const [role, contract] of Object.entries(jewel.textures)) {
			if (contract.bc5ZeroB)
				core = core.split(`texture2D(jewel${role},`).join(`jewelSample${role}(`);
		}

		let alpha = '1.0';
		switch (jewel.alphaMode) {
		case 'diffuse-a':
			alpha = '1.0+jUseAlphaMask*(body.a-1.0)';
			break;
		case 'diffuse-r':
			alpha = '1.0+jUseAlphaMask*(body.r-1.0)';
			break;
		case 'jewelry-r-a':
			alpha = 'bodySample.a*clamp(secondSample.a+step(jJewel_2UColor_A_Usage,0.5),0.0,1.0)';
			break;
		case 'opal-a':
		case 'opal-parallax-a':
			alpha = 'bodySample.a';
			break;
		case 'blue-crystal-fresnel':
			alpha = 'jewelOpacity';
			break;
		}

		shader.fragmentShader =
			uniforms +
			sharedFragment +
			(jewel.family === 'fake-transparent-glass' ? glassInteriorDeclarations : '') +
			(jewel.opal?.parallax ? opalParallax : '') +
			(height ? 'varying float vJewelObjectHeight;\n' : '') +
			shader.fragmentShader;
		shader.fragmentShader = shader.fragmentShader
			.replace(
				'#include <map_fragment>',
				`
if (!jewelCoordinatesReady) discard;
vec3 jewelOutBase = vec3(1.0);
vec3 jewelOutEmissive = vec3(0.0);
float jewelOutAlpha = 1.0;
float jewelOutRoughness = 0.2;
float jewelOutMetalness = 0.1;
{
${core}
jewelOutAlpha = clamp(${alpha},0.0,1.0);
}
diffuseColor.rgb *= ${litPbr ? 'jewelOutBase' : '(jewelOutBase+jewelOutEmissive)'};
diffuseColor.a = jewelOutAlpha;`,
			)
			.replace('#include <alphamap_fragment>', '');
		if (litPbr) {
			shader.fragmentShader = shader.fragmentShader
				.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(jewelOutRoughness,0.04,1.0);')
				.replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(jewelOutMetalness,0.0,1.0);')
				.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += jewelOutEmissive;');
		}
	};
	return material;
}
