import {
	ClampToEdgeWrapping, DoubleSide, FrontSide, LinearFilter, LinearMipmapLinearFilter, MeshBasicMaterial,
	MeshStandardMaterial, NearestFilter, RepeatWrapping, Vector3, Vector4,
	type BufferGeometry, type Texture,
} from 'three';
import { getEditorMaterialPreviewContext } from '../jewel/characterJewelPreview.js';
import { nativeSpecular } from '../nativeSpecular.js';
import { nativeWorldFrameGLSL } from '../nativeWorldFrame.js';
import { CLOTH_CRYSTAL_LOCAL } from './clothCrystalGeometry.js';
import { cloneTextureInput, type TextureInput } from '../textureInputs.js';

type Family = 'cloth-crystal' | 'blue-crystal' | 'screen-mirror' | 'fresnel' | 'glint-water' | 'crystal-coating';
type RGBA = [number, number, number, number];
type GameplayGlassTexture = Omit<TextureInput, 'images' | 'srgb' | 'usage'> & {
	parameter: string;
	sRGB: boolean;
	cube: boolean;
	rgbScale: number;
};

export interface FurnitureGameplayGlass {
	version: 1;
	family: Family;
	blend: 'opaque' | 'masked' | 'translucent';
	twoSided: boolean;
	alphaCutoff: number;
	requiredUV: number[];
	scalars: Record<string, number>;
	colors: Record<string, RGBA>;
	textures: Record<string, GameplayGlassTexture>;
}

export const GAMEPLAY_GLASS_HEIGHT_ATTRIBUTE = 'gameplayGlassHeight';

const roles = {
	'cloth-crystal': ['D', 'N', 'T', 'O', 'D1', 'N1', 'O1', 'S', 'M'],
	'blue-crystal': ['D', 'D1', 'N', 'T1', 'M', 'C'],
	'screen-mirror': ['D', 'N', 'N1', 'D1', 'O', 'S'],
	fresnel: ['D', 'M', 'D1', 'D2', 'C', 'B', 'T1', 'O1', 'O2'],
	'glint-water': ['D', 'N', 'N1', 'O1', 'C', 'T1', 'M'],
	'crystal-coating': ['D', 'N', 'N1', 'N2', 'D1', 'D2', 'O', 'O1', 'T1', 'C', 'S'],
} as const;

export function readFurnitureGameplayGlass(value: unknown): FurnitureGameplayGlass | null {
	if (!value || typeof value !== 'object') return null;
	const p = value as FurnitureGameplayGlass;
	if (p.version !== 1 || !Object.hasOwn(roles, p.family) || typeof p.twoSided !== 'boolean' ||
		!Number.isFinite(p.alphaCutoff) || p.alphaCutoff < 0 || p.alphaCutoff > 1 ||
		!Array.isArray(p.requiredUV) || !p.requiredUV.includes(0) ||
		!p.requiredUV.every((uv) => Number.isInteger(uv) && uv >= 0 && uv <= 3) ||
		!p.scalars || !Object.values(p.scalars).every(Number.isFinite) ||
		!p.colors || !Object.values(p.colors).every((v) => Array.isArray(v) && v.length === 4 && v.every(Number.isFinite)) ||
		!p.textures || !roles[p.family].every((r) => {
		const t = p.textures[r];
		return t && typeof t.sRGB === 'boolean' && Number.isFinite(t.rgbScale) && t.rgbScale >= 1 &&
			(r === 'S' ? t.cube === true : !t.cube);
	})) return null;
	if (p.textures.S && (p.textures.S.cube !== true || p.textures.S.sRGB || p.textures.S.rgbScale < 1)) return null;
	const expectedBlend = p.family === 'crystal-coating' ? 'masked' :
		p.family === 'fresnel' || p.family === 'glint-water' ? 'translucent' : 'opaque';
	if (p.family === 'cloth-crystal' ? !['masked', 'translucent'].includes(p.blend) : p.blend !== expectedBlend) return null;
	return p;
}

function requireGeometry(geometry: BufferGeometry, p: FurnitureGameplayGlass) {
	const count = geometry.getAttribute('position').count;
	for (const uv of p.requiredUV) {
		const attribute = geometry.getAttribute(uv === 0 ? 'uv' : `uv${uv}`);
		if (!attribute || attribute.count !== count || attribute.itemSize !== 2) throw new Error(`[GameplayGlass] missing native UV${uv}`);
	}
	if (p.family === 'fresnel') {
		const height = geometry.getAttribute(GAMEPLAY_GLASS_HEIGHT_ATTRIBUTE);
		if (height?.count !== count || height.itemSize !== 1) throw new Error('[GameplayGlass] missing source mesh height');
	}
	if (p.family === 'cloth-crystal' && (geometry.getAttribute(CLOTH_CRYSTAL_LOCAL)?.count !== count ||
		geometry.getAttribute('tangent')?.count !== count)) throw new Error('[ClothCrystal] source frame lost during assembly');
}

const shared = /* glsl */ `
${nativeWorldFrameGLSL}
varying vec3 vGGWorld, vGGNormal, vGGView;
varying vec4 vGGUV01, vGGUV23;
varying float vGGHeight;
uniform vec3 ggLight;
uniform float ggTime;
vec3 ggBase, ggEmission, ggNormal;
float ggAO, ggRoughness, ggMetalness, ggSpecular, ggCoverage;
float ggSat(float x) { return clamp(x,0.0,1.0); }
float ggPow(float x,float e) { return x <= 0.0 ? 0.0 : pow(x,e); }
vec3 ggPow3(vec3 v,float e) { return vec3(ggPow(v.r,e),ggPow(v.g,e),ggPow(v.b,e)); }
float ggLuma(vec3 v) { return dot(v,vec3(.3,.59,.11)); }
vec2 ggUV(vec4 selector) {
	return vGGUV01.xy*selector.x + vGGUV01.zw*selector.y + vGGUV23.xy*selector.z + vGGUV23.zw*selector.w;
}
vec3 ggDecode(vec2 rg) {
	vec2 xy=rg*2.0-1.0;
	return vec3(xy,sqrt(max(1.0-dot(xy,xy),0.0)));
}
vec3 ggRNM(vec3 a,vec3 b) {
	vec3 t=a+vec3(0,0,1),u=b*vec3(-1,-1,1);
	return t*dot(t,u)-u*t.z;
}
mat3 ggFrame(vec3 n) {
	vec3 dx=dFdx(vGGWorld),dy=dFdy(vGGWorld);
	vec2 ux=dFdx(vGGUV01.xy),uy=dFdy(vGGUV01.xy);
	vec3 t=cross(dy,n)*ux.x + cross(n,dx)*uy.x;
	vec3 b=cross(dy,n)*ux.y + cross(n,dx)*uy.y;
	float scale=max(dot(t,t),dot(b,b));
	if (scale < 1.e-12) {
		t=normalize(cross(abs(n.z)<.9?vec3(0,0,1):vec3(0,1,0),n));
		return mat3(t,cross(n,t),n);
	}
	return mat3(-t*inversesqrt(scale),-b*inversesqrt(scale),n);
}
vec3 ggHue(vec3 color,float radians) {
	vec3 axis=vec3(.57735026919);
	return color*cos(radians)+cross(axis,color)*sin(radians)+axis*dot(axis,color)*(1.0-cos(radians));
}
vec3 ggView() {
	return isOrthographic ? normalize(furnitureNativeWorld(vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]))) :
		normalize(furnitureNativeWorld(cameraPosition)-vGGWorld);
}
vec3 ggFrameView(mat3 basis,vec3 view) { return vec3(dot(view,basis[0]),dot(view,basis[1]),dot(view,basis[2])); }
vec3 ggCrystalRandom(vec3 nativeCell) {
	uvec3 seed=uvec3(ivec3(nativeCell))*1664525u+1013904223u;
	seed.x+=seed.y*seed.z;
	seed.y+=seed.z*seed.x;
	seed.z+=seed.x*seed.y;
	seed.x+=seed.y*seed.z;
	seed.y+=seed.z*seed.x;
	seed.z+=seed.x*seed.y;
	return vec3(seed>>16u)*(1.0/65536.0);
}
`;

const cube = /* glsl */ `
uniform float ggCubeScale;
vec3 ggCube(vec3 direction) {
	vec3 d=normalize(direction);
	vec2 uv=vec2(fract(atan(-d.x,-d.z)/6.28318530718),1.0-acos(clamp(d.y,-1.0,1.0))/3.14159265359);
	return texture2D(ggS,uv).rgb*ggCubeScale;
}
`;

// 72c7ca/ a67de8: N(RG), UV1 2U RGB, D(RGB/A), specular-mask
// R/G/B, height-selected detail, second normal and native material AO R.
const clothCrystal = /* glsl */ `
varying vec4 ggClothTangent;
varying vec3 ggClothLocal;
uniform vec3 ggClothLightColor;
uniform vec4 ggClothLighting;
uniform float ggClothNight;
void ggEvaluate() {
	vec3 n=normalize(vGGNormal);
	vec3 t=normalize(ggClothTangent.xyz);
	mat3 basis=mat3(t,cross(n,t)*sign(ggClothTangent.w),n);
	vec3 view=ggView(),tview=ggFrameView(basis,view);
	vec2 uv=vGGUV01.xy;
	vec4 surface=texture2D(ggN,ggUV(cCrystal_N_UVSelect)*sCrystal_N_Tiling);
	vec3 localN=ggDecode(surface.rg);
	ggNormal=normalize(basis*localN)*(gl_FrontFacing?1.0:-1.0);
	vec3 tint=texture2D(ggT,vGGUV01.zw).rgb;
	vec4 color=texture2D(ggD,ggUV(cCrystal_D_UVSelect)*sCrystal_D_Tiling);
	vec4 mask=texture2D(ggO,uv);
	vec2 detailUV=uv*cCrystal_DetailMap_Tiling_Offset.xy+cCrystal_DetailMap_Tiling_Offset.zw;
	vec4 start=texture2D(ggD1,detailUV);
	float height=ggSat(dot(start,cCrystal_DetailMap_HeightChannel));
	vec2 ray=-tview.xy*(sCrystal_DetailHeightRatio/max(abs(tview.z),.08));
	vec2 parallaxUV=detailUV+ray*(1.0-height);
	vec4 detail=texture2D(ggD1,parallaxUV);
	vec3 base=tint*color.rgb;
	vec3 refractTint=mix(base,vec3(ggLuma(base)),.5);
	float nv=dot(view,ggNormal);
	float edge=1.0-max(nv,0.0);
	float rim=mix(ggPow(edge,sCrystal_EdgeLightRange),ggPow(abs(dot(view,t)),2.5*sCrystal_EdgeLightRange),sCrystal_EdgeLightUseTangent);
	vec3 reflected=reflect(-view,ggNormal);
	float ggLightLen=length(ggLight);
	vec3 ggLightDir=ggLightLen>1e-5?ggLight/ggLightLen:vec3(0.0,0.0,1.0);
	float strip=ggPow(1.0-abs(dot(ggLightDir,reflected)),sCrystal_StripSpecWidth);
	vec2 reflectUV=mix(uv*sCrystal_ReflectNormalTiling-.175*tview.xy,
		parallaxUV*sCrystal_ReflectNormalTiling,sCrystal_ReflectNUseDetailPOMUV);
	vec3 reflectN=basis*ggRNM(localN,ggDecode(texture2D(ggN1,reflectUV).rg));
	vec3 hdr=ggPow3(ggCube(reflect(-view,reflectN)),cCrystal_HDRAttributes.r);
	hdr=mix(hdr,vec3(ggLuma(hdr)),ggSat(1.0-cCrystal_HDRAttributes.g));
	hdr=ggHue(hdr,cCrystal_HDRAttributes.b*6.28318530718)*cCrystal_HDRColorTint.rgb;
	float distanceWeight=ggSat((length(vGGView)-75.0)/300.0);
	vec4 glint=mix(cCrystal_GlintAttributes,cCrystal_GlintAttributes*cCrystal_GlintAttributesScale_Distance,distanceWeight);
	// Preshader rows 25/26 append W,X,Y,Z. W scales primitive position,
	// X is the selection probability, Y is the lobe width and Z is the clock rate.
	vec3 seed=ggCrystalRandom(floor(ggClothLocal*glint.w));
	vec3 phase=abs(fract(fract(seed+glint.z*ggTime)*nv*6.0)*2.0-1.0);
	vec3 spark=step(seed.zxy,vec3(glint.x))*glint.y/(3.14159265*pow(max(1.0+(glint.y-1.0)*phase*phase,vec3(.005)),vec3(2)));
	float sparkle=min(dot(spark,spark)*(1.0+2.0*distanceWeight),50.0);
	vec3 emission=refractTint*(rim*cCrystal_EdgeLightColor.rgb*mask.r+strip*cCrystal_StripSpecularColor.rgb*mask.g);
	emission+=detail.rgb*cCrystal_DetailColorTint.rgb*refractTint + base*cCrystal_D_Tint.rgb;
	// t7.a gates the panorama (72c7ca:377–379); it is not roughness.
	emission+=hdr*refractTint*mask.a + sparkle*cCrystal_GlintColor.rgb*mask.b;
	float ao=ggSat(texture2D(ggO1,ggUV(cCrystal_M_UVSelect)*sCrystal_M_Tiling).r*sCrystal_M_AO + 1.0-sCrystal_M_AO);
	vec3 crystal=mix(emission*emission,emission,ao)*ao;
	ggBase=clamp(crystal,0.0,1.0);
	vec3 lightColor=max(ggClothLightColor,vec3(.12));
	float lightLuma=ggLuma(lightColor);
	lightColor=clamp(mix(lightColor,vec3(lightLuma),.7)+ggClothLighting.y,0.0,1.0);
	if(ggClothLighting.z>=.5) lightColor=vec3(mix(lightColor.r,1.0,ggSat(4.0*(lightLuma-.25))));
	float atten=ggSat(max(dot(ggNormal,ggLight),0.0)+ggClothLighting.w);
	ggEmission=crystal*sCrystal_TotalEmissive*surface.a*lightColor*mix(1.0,ggClothLighting.x,ggClothNight)*atten;
	ggEmission+=texture2D(ggM,uv).r*ggPow(edge,sEdgeGlowRange)*cCrystal_EdgeLightColor.rgb*sEdgeGlowAmount*sEnableEdgeGlow;
	ggAO=ao;
	ggRoughness=ggSat(surface.b*cCrystal_MR_Adjust.g);
	ggMetalness=ggSat(cCrystal_MR_Adjust.r);
	ggSpecular=.5;
	float baseCoverage=ggSat(mix(sCrystal_OpMin,sCrystal_OpMax,color.a));
	ggCoverage=ggSat(baseCoverage*mix(1.0,ggLuma(detail.rgb)+.5,sCrystal_DetailOpWeight));
}
`;

// 805d10: two independent reads of the same texture, diffuse refraction
// and RGB v. coverage/emissive gates from the detail read.
const blueCrystal = /* glsl */ `
uniform float ggCurveScale;
void ggEvaluate() {
	vec2 uv=vGGUV01.xy;
	mat3 basis=ggFrame(normalize(vGGNormal));
	vec3 view=ggView(),tv=ggFrameView(basis,view);
	vec3 localN=ggDecode(texture2D(ggN,uv*sNormalTiling).rg);
	ggNormal=normalize(basis*localN);
	vec4 base=texture2D(ggD,uv);
	vec4 detail=texture2D(ggD1,uv-.5*sDepth*tv.xy);
	vec3 refractColor=base.rgb*cRefractColor.rgb*sRefractLumi;
	vec3 reflection=cReflectionColor1.rgb*sReflectionIntensity;
	#ifdef GG_HAS_CUBE
		reflection*=ggCube(-normalize(view+sNormalDistortion*ggNormal));
	#endif
	vec3 inner=mix(mix(refractColor,mix(refractColor,reflection,sRefracAmount),1.0-detail.b),
		cInnerDetailColorLight.rgb,detail.r*mix(sDetailAmount,1.0,detail.b));
	inner*=mix(sInneEmissiveIntensityMin,sInnerEmissiveIntensityMax,detail.b);
	float facing=1.0-abs(dot(view,ggNormal));
	inner=mix(inner,cInnerColor2.rgb,ggPow(facing,sFresnelPower)*detail.g);
	vec3 loopColor=texture2D(ggC,vec2(ggLoopU,ggLoopV)).rgb*ggCurveScale;
	vec3 surface=base.rgb*cSurfaceDetailColorTint.rgb*sSurfaceEmissiveIntensity*loopColor;
	inner=mix(inner,surface,base.a);
	inner=mix(inner,inner*surface,sUseBaseColorEmissiveLerp);

	vec2 glintUV=uv*sGlint_TextureTiling+tv.xy*sGlint_TextureDepth;
	vec2 first=texture2D(ggT1,glintUV+cGlint_PannerSpeed.xy*ggTime).rg;
	vec2 second=texture2D(ggT1,glintUV+cGlint_PannerSpeed.zw*ggTime+view.xy*sGlint_ShiningSpeed*.1).gr;
	vec2 glint=first*second;
	vec3 glintN=normalize(mix(ggNormal,normalize(vGGNormal),ggSat(sGlint_NormalFlatten)));
	float sheen=ggSat(dot(glintN,normalize(view+ggLight)));
	sheen=ggPow(mix(sheen,1.0-sheen,sGlint_FlipSpecRange),sGlint_SpecRange);
	sheen*=ggPow(abs(dot(glintN,view)),sGlint_ViewRange);
	vec3 sparkle=ggPow(glint.r,sGlint_Size1)*cGlint_Color1.rgb+ggPow(glint.g,sGlint_Size2)*cGlint_Color2.rgb;
	ggBase=clamp(surface,0.0,1.0);
	ggEmission=(inner+reflection*ggPow(facing,sFresnelPower))*sTotalEmissiveIntensity;
	ggEmission+=sparkle*sheen*texture2D(ggM,uv).r*sGlint_TotalEmissiveControl;
	ggAO=1.0;
	ggMetalness=sMetallic;
	ggRoughness=sRoughness;
	ggSpecular=ggLuma(cBlueCrystalSpecularColor.rgb);
	ggCoverage=1.0;
}
`;

// d1f304: the authored cube contribution is identically zero at both time
// endpoints; the two normal-flow reads, MatCap and dual glints remain active.
const glintWater = /* glsl */ `
void ggEvaluate() {
	vec2 uv=vGGUV01.xy;
	vec3 n=normalize(vGGNormal),view=ggView();
	if (!gl_FrontFacing) n=-n;
	mat3 basis=ggFrame(n);
	vec2 tv=ggFrameView(basis,view).xy;
	vec2 flowUV=uv*cFlowMap_EffectAreaOffsetScale.zw+cFlowMap_EffectAreaOffsetScale.xy;
	vec2 flow=(texture2D(ggO1,flowUV).rg*2.0-1.0)*sFlowMapIntensity;
	float first=fract(ggTime*sBaseFlowSpeed),second=fract(first+.5),phase=abs(first*2.0-1.0);
	vec2 baseUV=uv*cBase_EffectAreaOffsetScale.zw+cBase_EffectAreaOffsetScale.xy;
	vec3 base=mix(texture2D(ggD,baseUV+flow*first).rgb,texture2D(ggD,baseUV+flow*second).rgb,phase);
	vec3 a=ggDecode(texture2D(ggN,baseUV+flow*first).rg);
	vec3 b=ggDecode(texture2D(ggN,baseUV+flow*second).rg);
	vec3 localN=mix(a,b,phase)*vec3(sNormal_Intensity,sNormal_Intensity,1.0);
	float detailPhase=fract(ggTime*sNormal_Speed);
	vec2 normalUV=uv*cDetailNormal_EffectAreaOffsetScale.zw+cDetailNormal_EffectAreaOffsetScale.xy;
	vec3 detail=ggDecode(texture2D(ggN1,normalUV+flow*sNormalFlowMapIntensity*detailPhase).rg);
	detail.xy*=sDetailNormalIntensity;
	ggNormal=normalize(basis*ggRNM(localN,detail));
	vec3 cap=normalize(mix(ggNormal,n,sMatCapNormalFlatness));
	vec3 capView=mat3(viewMatrix)*vec3(cap.x,-cap.y,cap.z);
	vec3 matcap=texture2D(ggC,capView.xy*vec2(.5,-.5)+.5).rgb*cMatCapTint.rgb;
	vec2 glintUV=ggUV(cGlint_TextureUVSelect)*sGlint_TextureTiling+tv.xy*sGlint_TextureDepth;
	vec2 g=texture2D(ggT1,glintUV+cGlint_PannerSpeed.xy*ggTime).rg*
		texture2D(ggT1,glintUV+cGlint_PannerSpeed.zw*ggTime+view.xy*.1*sGlint_ShiningSpeed).gr;
	vec2 maskUV=uv*cGlintMask_EffectAreaOffsetScale.zw+cGlintMask_EffectAreaOffsetScale.xy;
	vec2 mask=texture2D(ggM,maskUV+ggTime*sGlintMask_Speed).rg;
	float viewMask=ggPow(abs(dot(ggNormal,view)),sGlint_ViewRange);
	vec3 glintN=normalize(mix(ggNormal,n,ggSat(sGlint_NormalFlatten)));
	float glintSpec=ggSat(dot(glintN,normalize(view+ggLight)));
	glintSpec=ggPow(mix(glintSpec,1.0-glintSpec,sGlint_FlipSpecRange),sGlint_SpecRange);
	vec3 sparkle=ggPow(g.r,sGlint_Size1)*mask.r*sGlintMask_R_Intensity*cGlint_Color1.rgb+
		ggPow(g.g,sGlint_Size2)*mask.g*sGlintMask_G_Intensity*cGlint_Color2.rgb;

	float facing=ggSat(abs(dot(ggNormal,view)));
	float depth=ggPow(1.0-facing,sEdgeHardness);
	vec3 absorption=exp(-depth*cAbsorption.rgb/max(cAbsorption.a,.01));
	ggBase=clamp(base*cBase_ColorTint.rgb*cBaseColorTint_Day.rgb*absorption,0.0,1.0);
	ggEmission=(matcap*ggPow(1.0-facing,sShinness)*cColorDay.rgb+sparkle*viewMask*glintSpec*sGlint_TotalEmissiveControl)*
		sEmmisiveIntensity_Day;
	ggCoverage=ggSat(mix(1.0-sWaterTrans,sTransmittance,depth));
	ggRoughness=sRoughness;
	ggMetalness=0.0;
	ggSpecular=sSpecular;
	ggAO=1.0;
}
`;

// afa1d7 / 507695: two authored normal/detail layers, Pattern_D alpha
// for pattern mixing and Pattern_D blue plus base alpha for coverage.
const crystalCoating = /* glsl */ `
void ggEvaluate() {
	vec2 uv=vGGUV01.xy;
	vec3 n=normalize(vGGNormal),view=ggView();
	if (!gl_FrontFacing) n=-n;
	mat3 basis=ggFrame(n);
	vec3 baseN=ggDecode(texture2D(ggN,uv).rg);
	baseN.xy*=sNormal_Intensity;
	vec2 detailUV=mix(uv,vGGUV01.zw,cDetail_Normal_Adjust.x)*cDetail_Normal_Adjust.yz;
	vec3 detailN=ggDecode(texture2D(ggN1,detailUV).rg);
	vec3 raw=ggRNM(baseN,detailN);
	vec2 patternUV=ggUV(cPattern_UV)*cPattern_Tiling_Offsets.xy+cPattern_Tiling_Offsets.zw;
	vec4 pattern=texture2D(ggD1,patternUV);
	vec3 patternN=ggDecode(texture2D(ggN2,patternUV).rg);
	patternN.xy*=sPattern_Normal_Intensity;
	vec3 patternMix=ggRNM(mix(vec3(0,0,1),raw,c2Layer_Blend_Attr.z),patternN);
	ggNormal=normalize(basis*mix(raw,patternMix,pattern.a));
	vec4 base=texture2D(ggD,uv);
	vec4 attrs=texture2D(ggO,uv);
	vec4 patternPacked=texture2D(ggO1,patternUV);
	ggCoverage=ggSat(base.a+pattern.b*c2Layer_Blend_Attr.a);
	ggAO=ggSat(mix(1.0,attrs.a,sAO_Intensity));
	ggMetalness=ggSat(mix(attrs.r,patternPacked.r,pattern.a*c2Layer_Blend_Attr.y));
	ggRoughness=ggSat(1.0-mix(attrs.g,patternPacked.g,pattern.a*c2Layer_Blend_Attr.y));
	ggSpecular=sSpecular;
	float facing=ggSat(dot(view,ggNormal));
	float coat=ggPow(1.0-facing,sCoatingPower);
	coat=mix(sCoatingBaseReflect,1.0,coat);
	coat=mix(coat,1.0-coat,sCoatingModeSelect);
	vec3 reflection=ggCube(reflect(-view,ggNormal))*coat*attrs.a*cCoatingColorTint_A_EmissiveIntensity_.rgb;
	vec3 reflected=reflect(-view,ggNormal);
	vec3 capRay=mat3(viewMatrix)*vec3(reflected.x,-reflected.y,reflected.z);
	vec3 matcap=texture2D(ggC,capRay.xy*vec2(.5,-.5)+.5).rgb*mix(cReflectColor_Darkness.rgb,
		cReflectColor_Brightness.rgb,ggSat(dot(ggNormal,ggLight)));
	vec3 albedo=mix(base.rgb,pattern.rgb,pattern.a*c2Layer_Blend_Attr.x);
	vec3 direct=texture2D(ggT1,uv).rgb*cEmissiveColor_Tint.rgb*base.a+
		texture2D(ggD2,patternUV).rgb*cPattern_EmissiveColor_Tint.rgb*pattern.a;
	vec3 rim=ggPow(1.0-facing,sEdgeLight_Range)*cEdgeLight_Color_A_EmissiveIntensity_.rgb*
		cEdgeLight_Color_A_EmissiveIntensity_.a*mix(1.0,attrs.a,sEdgeLight_UseCoatingMask);
	float lighting=mix(1.0,max(dot(ggNormal,ggLight),sEmissive_BackSide),sEmissivewithLighting);
	vec3 litBase=mix(albedo+matcap,albedo*matcap,sAdd_Multiplay);
	ggBase=clamp(mix(albedo,litBase,mix(sMatcap_Intensity,s2Layer_Matcap_Intensity,pattern.a))*
		cBaseColor_Tint.rgb+reflection,0.0,1.0);
	ggEmission=(direct+rim+reflection*mix(sCoatingEmissiveInShadow,1.0,lighting))*lighting;
}
`;

// a19898: no enabled foreground/midground/glint layers and no opacity kill.
// Native MirrorRT alpha affects reflected content only; use the same authored
// panorama for that lobe rather than treating the scene texture as coverage.
const mirror = /* glsl */ `
void ggEvaluate() {
	vec2 uv=vGGUV01.xy;
	vec3 view=ggView();
	mat3 basis=ggFrame(normalize(vGGNormal));
	vec2 tv=ggFrameView(basis,view).xy;
	vec2 bgUV=uv*cUV_Setting_Background.xy+cUV_Setting_Background.zw+tv*sDepth_Background*cNormalRefraction_Intensity.xy;
	vec3 localN=ggDecode(texture2D(ggN,bgUV).rg);
	ggNormal=normalize(basis*vec3(localN.xy*sBaseNormalIntensity,localN.z));
	vec3 pattern=texture2D(ggD1,(uv+(localN.xy-.5)*sBumpPattern_Height)*sBumpPattern_Tiling).rgb;
	float bump=dot(pattern,cBumpPatternChannel.rgb);
	vec3 base=texture2D(ggD,bgUV).rgb*cBaseColor_Tint_Day.rgb;
	vec3 a=ggDecode(texture2D(ggN1,uv*sCrystal_N_Tiling_layer1).rg);
	vec3 b=ggDecode(texture2D(ggN1,uv*sCrystal_N_Tiling_layer2).rg);
	vec3 crystal=basis*ggRNM(a,b);
	vec3 mainRay=normalize(2.0*dot(crystal,view)*crystal-2.0*view);
	vec3 mainHDR=ggPow3(ggCube(mainRay),cCrystal_HDRAttributes_Main.x);
	mainHDR=mix(mainHDR,vec3(ggLuma(mainHDR)),ggSat(1.0-cCrystal_HDRAttributes_Main.y));
	mainHDR=ggHue(mainHDR,cCrystal_HDRAttributes_Main.z*6.28318530718)*cCrystal_HDRColorTint_Mian.rgb;
	vec2 sphereRG=(uv-.5)*2.0*cSphereRef_uvScale.xy;
	vec3 sphere=vec3(sphereRG,-sqrt(max(1.0-dot(sphereRG,sphereRG),0.0)));
	vec3 bgN=normalize(basis*ggRNM(localN*sBGNormalReflectionIntensity,sphere));
	vec3 bgHDR=ggPow3(ggCube(reflect(-view,bgN)),cCrystal_HDR_Background.x);
	bgHDR=mix(bgHDR,vec3(ggLuma(bgHDR)),ggSat(1.0-cCrystal_HDR_Background.y));
	bgHDR=ggHue(bgHDR,cCrystal_HDR_Background.z*6.28318530718)*cCrystal_HDRColorTint_BG.rgb*dot(localN.xy,localN.xy);
	vec3 panorama=ggCube(reflect(-view,ggNormal));
	float mirrorFresnel=0.04+0.32*ggPow(1.0-max(dot(ggNormal,view),0.0),3.0);
	vec3 color=(base-.5)*cBaseColor_EmissiveContrast.rgb+.5;
	ggBase=clamp(base,0.0,1.0);
	ggEmission=max(color*cBaseColor_EmissiveIntensity.rgb+.5*base*(mainHDR+bgHDR)+panorama*mirrorFresnel,vec3(0));
	ggEmission+=panorama*bump*cBumpPattern_Color_Background.rgb*cBumpPattern_Color_Background.a*sNikki_BumpPatternIntensity;
	vec3 orm=texture2D(ggO,uv).rgb;
	ggAO=ggSat(orm.r*cORM_Attribute.r);
	ggRoughness=ggSat(orm.g*cORM_Attribute.g);
	ggMetalness=ggSat(orm.b*cORM_Attribute.b);
	ggSpecular=sSpecular;
	ggCoverage=1.0;
}
`;

// 739e2e: scalar Fres_Alpha R; polar UV and one-channel distortion;
// separate color noise and two masked spark products; UV-edge emission.
const fresnel = /* glsl */ `
void ggEvaluate() {
	vec2 uv=vGGUV01.xy;
	// This GPU Skin mesh has a single UV stream. The native declaration
	// rebinds its last coordinate to the remaining material UV registers.
	vec2 nativeUV1=uv,nativeUV2=uv;
	// The native source has no color stream. UE GPU Skin binds the white
	// null-color buffer, not the GLTF exporter or instance tint stream.
	vec3 vertexRGB=vec3(1);
	vec3 view=ggView();
	float off=max(1.0-max(dot(normalize(vGGNormal),view),0.0),.0001);
	vec2 radial=nativeUV1-.5;
	vec2 polar=mix(vec2(abs(atan(radial.y,radial.x)),length(radial)*2.0),nativeUV2,sUV3Lerp);
	vec2 distortion=polar*cDistort_UV_1.xy+ggTime*cDistort_UV_1.zw;
	float warp=texture2D(ggD1,fract(distortion)).r*sNoise_Distort;
	vec2 noiseG=polar*cNoise_Tex_G_UV.xy+ggTime*cNoise_Tex_G_UV.zw+warp+sTexG_Offest;
	vec2 noiseR=polar*cNoise_Tex_R_UV.xy+ggTime*cNoise_Tex_R_UV.zw+warp;
	vec2 background=mix(nativeUV1,nativeUV2,sUV3Lerp)*cBackground_Tex_UV.xy+ggTime*cBackground_Tex_UV.zw;
	vec3 authored=texture2D(ggD,fract(background)).rgb*cBackground_Color.rgb;
	authored+=ggPow3(texture2D(ggD2,fract(noiseG)).rgb*cNoise_Tex_G_Color.rgb,sNoise_Tex_Power)*sNoise_Tex_Multiply*vertexRGB.g;
	authored+=texture2D(ggC,fract(noiseR)).rgb*cNoise_Tex_R_Color.rgb*vertexRGB.r;
	float uvOpacity=mix(1.0,ggSat(nativeUV2.y*10.0),sUV3Mask);
	float exponent=mix(sFresnel_Bottom,sFresnel_Exp_Top,smoothstep(sBoundingBoxZ_Min,
		max(sBoundingBoxZ_Feather,sBoundingBoxZ_Min+.001),vGGHeight));
	float materialFacing=ggSat(mix(sBaseReflectFraction,1.0,ggPow(off,exponent)))*uvOpacity;
	float shaped=ggPow(off,cFres_Emissive_Refine.r);
	float rim=mix(ggPow(shaped,cFres_Emissive_Refine.g)*cFres_Emissive_Refine.b,
		shaped,cFres_Emissive_Refine.a);
	vec3 emission=authored*materialFacing+cFres_Emissive_color.rgb*sFres_Emissive*rim*texture2D(ggM,uv).r;
	vec2 spark1=mix(nativeUV1,nativeUV2,sUV3Lerp)*sSpark_UV;
	float phase1=sSpark_BlinkSpeek*ggTime;
	vec3 product1=texture2D(ggT1,fract(spark1+phase1)+view.xy*.1).rgb*
		texture2D(ggT1,fract(spark1-phase1)).rgb*texture2D(ggB,uv).rgb*cSpark_Color.rgb;
	vec2 spark2=uv*sSpark_UV2;
	float phase2=sSpark_BlinkSpeek2*ggTime;
	vec3 product2=texture2D(ggT1,spark2+fract(spark2+phase2)+view.xy*.1).rgb*
		texture2D(ggT1,fract(spark2-phase2)).rgb*texture2D(ggO1,uv).rgb*cSpark_Color2.rgb;
	emission+=ggPow3(product1,sSparkMaskMap01Power)*sSparkMaskMap01Multiply+
		ggPow3(product2,sSparkMaskMap02Power)*sSparkMaskMap02Multiply;
	vec2 edgeUV=(mix(nativeUV1,nativeUV2,sUV3Lerp)+ggTime*vec2(sFresnelPannerX,sFresnelPannerY))*cFresnelST.xy+cFresnelST.zw;
	edgeUV=mix(edgeUV,clamp(edgeUV,0.0,1.0),sFresnelUVclamp);
	emission+=texture2D(ggO2,edgeUV).rgb*cFresnelEdgeColor.rgb*ggPow(off,sFrePower_edge)*sFresnleEdgeMultiply;
	emission+=cSinMaskColor.rgb*ggPow(1.0-nativeUV2.y,4.0);
	ggBase=emission;
	ggCoverage=ggSat(sOpacity*sFresnel_Animation*mix(vertexRGB.b,1.0,sUseVertexColorControlOpacity)*
		mix(sFres_Base,1.0,ggPow(off,sFres_Exp)));
}
`;

const cores = { 'cloth-crystal': clothCrystal, 'blue-crystal': blueCrystal, 'screen-mirror': mirror, fresnel,
	'glint-water': glintWater, 'crystal-coating': crystalCoating };

export function createGameplayGlassMaterial(p: FurnitureGameplayGlass, sources: Partial<Record<string, Texture | null>>) {
	if (!readFurnitureGameplayGlass(p)) throw new Error('[GameplayGlass] invalid source contract');

	let declarations = '';
	const uniforms: Record<string, { value: unknown }> = {
		ggLight: { value: new Vector3(0, 0, 1) }, ggTime: { value: 0 },
		ggCubeScale: { value: p.textures.S?.rgbScale ?? 1 },
	};
	if (p.family === 'cloth-crystal') {
		uniforms.ggClothLightColor = { value: new Vector3() };
		uniforms.ggClothNight = { value: 0 };
		// Previously published profiles lack these preshader operands.
		uniforms.ggClothLighting = { value: new Vector4(p.scalars.Global_NightEmissive ?? 1,
			p.scalars.Global_IgnoreSunlight ?? 0, p.scalars.Global_IgnoreSunlight_NoSunlightOnly ?? 0, p.scalars.Crystal_AttenEmissive ?? 1) };
	}
	if (p.family === 'blue-crystal') {
		const t = p.textures.C!;
		uniforms.ggCurveScale = { value: t.rgbScale };
		uniforms.ggLoopU = { value: p.scalars.BlueCurvePhase };
		uniforms.ggLoopV = { value: p.scalars.BlueCurveRow };
		declarations += 'uniform float ggLoopU, ggLoopV;\n';
		if (p.textures.S) declarations += '#define GG_HAS_CUBE\n';
	}
	const activeRoles: string[] = [...roles[p.family]];
	if (p.family === 'blue-crystal' && p.textures.S) activeRoles.push('S');
	const maps: Texture[] = [];
	const samplerMap = new Map<string, { role: string; texture: Texture }>();
	const samplerRoles: string[] = [];
	const samplerAliases: string[] = [];
	const samplerAliasPairs: string[] = [];
	for (const role of activeRoles) {
		const t = p.textures[role]!;
		const source = sources[role];
		if (!source?.isTexture) throw new Error(`[GameplayGlass] missing ${role}: ${t.parameter}`);
		const key = JSON.stringify([
			source.source.uuid,
			source.type,
			source.format,
			source.internalFormat,
			source.premultiplyAlpha,
			source.unpackAlignment,
			source.anisotropy,
			t.sRGB,
			t.cube ? 'TA_Wrap' : t.addressX,
			t.cube ? 'TA_Clamp' : t.addressY,
			t.mipmaps,
			t.nearest,
			t.filter ?? '',
			t.cube,
		]);
		const shared = samplerMap.get(key);
		if (shared) {
			uniforms[`gg${role}`] = { value: shared.texture };
			samplerAliases.push(`#define gg${role} gg${shared.role}`);
			samplerAliasPairs.push(`${role}=${shared.role}`);
			continue;
		}
		const texture = cloneTextureInput(source, { ...t, images: [], srgb: t.sRGB, usage: 'data' });
		if (t.cube) {
			texture.wrapS = RepeatWrapping;
			texture.wrapT = ClampToEdgeWrapping;
			texture.magFilter = t.nearest ? NearestFilter : LinearFilter;
			texture.minFilter = t.nearest ? NearestFilter : t.mipmaps ? LinearMipmapLinearFilter : LinearFilter;
		}
		texture.flipY = false;
		texture.needsUpdate = true;
		uniforms[`gg${role}`] = { value: texture };
		maps.push(texture);
		samplerMap.set(key, { role, texture });
		samplerRoles.push(`gg${role}`);
	}
	declarations += `uniform sampler2D ${samplerRoles.join(',')};\n${samplerAliases.join('\n')}\n`;
	const samplerLayoutKey = samplerAliasPairs.join(',');

	const side = p.twoSided ? DoubleSide : FrontSide;
	const transparent = p.blend === 'translucent';
	const cutoutMap = p.blend === 'masked' ? (uniforms.ggD?.value as Texture | undefined) ?? null : null;
	const material = p.family === 'fresnel'
		? new MeshBasicMaterial({ side, transparent, depthWrite: false })
		: new MeshStandardMaterial({ side, transparent, depthWrite: !transparent, roughness: 1, metalness: 1,
			map: cutoutMap,
			alphaTest: p.blend === 'masked' ? p.alphaCutoff : 0 });
	material.forceSinglePass = true;
	material.userData.gameplayGlass = p;
	for (const [name, value] of Object.entries(p.scalars)) {
		const key = `s${name.replace(/[^a-zA-Z0-9_]+/g, '_')}`;
		uniforms[key] = { value };
		declarations += `uniform float ${key};\n`;
	}
	for (const [name, value] of Object.entries(p.colors)) {
		const key = `c${name.replace(/[^a-zA-Z0-9_]+/g, '_')}`;
		uniforms[key] = { value: new Vector4(...value) };
		declarations += `uniform vec4 ${key};\n`;
	}

	const attrs = p.requiredUV.filter((uv) => uv !== 0)
		.map((uv) => `#ifndef USE_UV${uv}\nattribute vec2 uv${uv};\n#endif`).join('\n');
	const uv = (index: number) => p.requiredUV.includes(index) ? `uv${index || ''}` : 'vec2(0)';
	const animated = p.family === 'cloth-crystal' ? p.colors.Crystal_GlintAttributes![2] !== 0 :
		p.family === 'blue-crystal' || p.family === 'fresnel' || p.family === 'glint-water';
	const validatedGeometries = new WeakSet<BufferGeometry>();
	material.onBeforeRender = (renderer, scene, _camera, geometry, object) => {
		if (!validatedGeometries.has(geometry)) {
			requireGeometry(geometry, p);
			validatedGeometries.add(geometry);
		}
		const context = getEditorMaterialPreviewContext(renderer, scene);
		const lighting = context.lighting();
		const direction = lighting.primaryDirection;
		(uniforms.ggLight!.value as Vector3).set(direction[0], -direction[1], direction[2]);
		if (p.family === 'cloth-crystal') {
			(uniforms.ggClothLightColor!.value as Vector3).fromArray(lighting.primaryColor);
			uniforms.ggClothNight!.value = Math.max(0, Math.min(1, (1 - lighting.tod.swapLightFactor) * .5));
		}
		uniforms.ggTime!.value = context.clock();
		if (animated && object.visible && !renderer.getRenderTarget()) context.draw();
	};
	material.onBeforeCompile = (shader) => {
		Object.assign(shader.uniforms, uniforms);
		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', `#include <common>\n${attrs}
varying vec3 vGGWorld,vGGNormal,vGGView;varying vec4 vGGUV01,vGGUV23;varying float vGGHeight;
${p.family === 'fresnel' ? `attribute float ${GAMEPLAY_GLASS_HEIGHT_ATTRIBUTE};` : ''}
${p.family === 'cloth-crystal' ? `#ifndef USE_TANGENT
attribute vec4 tangent;
#endif
attribute vec3 ${CLOTH_CRYSTAL_LOCAL}; varying vec4 ggClothTangent; varying vec3 ggClothLocal;` : ''}
${nativeWorldFrameGLSL}`)
			.replace('#include <project_vertex>', `#include <project_vertex>
mat4 ggWorld=modelMatrix;
#ifdef USE_INSTANCING
ggWorld=ggWorld*instanceMatrix;
#endif
#ifdef USE_BATCHING
ggWorld=ggWorld*batchingMatrix;
#endif
vGGWorld=furnitureNativeWorld((ggWorld*vec4(transformed,1.0)).xyz);
vGGNormal=furnitureNativeWorld(normalize(transpose(inverse(mat3(ggWorld)))*normal));
${p.family === 'cloth-crystal' ? `ggClothTangent=vec4(furnitureNativeWorld(normalize(mat3(ggWorld)*tangent.xyz)),tangent.w*sign(determinant(mat3(ggWorld))));
ggClothLocal=${CLOTH_CRYSTAL_LOCAL};` : ''}
vGGView=-mvPosition.xyz;
vGGUV01=vec4(uv,${uv(1)});vGGUV23=vec4(${uv(2)},${uv(3)});
vGGHeight=${p.family === 'fresnel' ? GAMEPLAY_GLASS_HEIGHT_ATTRIBUTE : '0.0'};`);
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', `#include <common>\n${declarations}${shared}${p.textures.S ? cube : ''}${cores[p.family]}`)
			.replace('#include <map_fragment>', 'ggEvaluate();diffuseColor=vec4(ggBase,ggCoverage);')
			.replace('#include <color_fragment>', '');
		if (p.family !== 'fresnel') {
			shader.fragmentShader = shader.fragmentShader
				.replace('#include <normal_fragment_maps>', 'normal=normalize(mat3(viewMatrix)*vec3(ggNormal.x,-ggNormal.y,ggNormal.z));')
				.replace('#include <roughnessmap_fragment>', 'float roughnessFactor=ggRoughness;')
				.replace('#include <metalnessmap_fragment>', 'float metalnessFactor=ggMetalness;')
				.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance=ggEmission;')
				.replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse*=ggAO;')
				.replace('#include <lights_physical_fragment>', nativeSpecular('ggSpecular'));
		}
	};
	material.customProgramCacheKey = () => `gameplay-glass-1:${p.family}:${p.requiredUV.join(',')}:${Boolean(p.textures.S)}:${samplerLayoutKey}`;
	material.addEventListener('dispose', () => maps.forEach((texture) => texture.dispose()));
	return material;
}
