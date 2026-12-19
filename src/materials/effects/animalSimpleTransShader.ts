import {
	AmbientLight,
	ClampToEdgeWrapping,
	DoubleSide,
	FrontSide,
	HemisphereLight,
	LinearFilter,
	LinearMipmapLinearFilter,
	LightProbe,
	MeshBasicMaterial,
	MirroredRepeatWrapping,
	NearestFilter,
	NoColorSpace,
	RepeatWrapping,
	SRGBColorSpace,
	Vector3,
	Vector4,
	type BufferGeometry,
	type Camera,
	type Scene,
	type Texture,
	type WebGLRenderer,
} from 'three';
import { nativeWorldFrameGLSL } from '../nativeWorldFrame.js';
import { getEditorMaterialPreviewContext } from '../jewel/characterJewelPreview.js';

interface AnimalTexture {
	parameter: string;
	sRGB: boolean;
	rgbScale: number;
	addressX: string;
	addressY: string;
	mipmaps: boolean;
	nearest: boolean;
	cube: boolean;
}

export interface FurnitureAnimalSimpleTrans {
	version: 1;
	family: 'animal-simple-trans';
	variant: 'glow' | 'pattern' | 'pattern-single-sided' | 'pattern-glints' | 'pattern-glints-coverage';
	requiredUv: number[];
	scalars: Record<string, number>;
	colors: Record<string, [number, number, number, number]>;
	textures: Record<string, AnimalTexture>;
}

const scalarKeys = [
	'Main_Tiling',
	'Main_NTiling',
	'Main_NormalIntensity',
	'Emissive_FresnelMask_Range',
	'Emissive_FresnelMask_Power',
	'FresnelMask_Add_ExtraMask',
	'EdgeLight_Range',
	'EdgeLight_UseCoatingMask',
	'Glow_speed_X',
	'Glow_speed_Y',
	'Glow_Tile',
	'Glow_Brightness',
	'Glow_BreathSpeed',
	'Glow_BreathInterval',
	'Glow_BreathEnhance',
	'Rainbow_Warp_Tiling',
	'Rainbow_Warp',
	'Rainbow_Tiling',
	'Rainbow_D_BlendWeight',
	'RainbowEmissiveInShadow',
	'CoatingPower',
	'CoatingBaseReflect',
	'CoatingModeSelect',
	'CoatingEmissiveInShadow',
	'AnimalEmissiveBackSide',
	'AnimalEmissivewithLighting',
	'Opacity_Min',
	'Opacity_Max',
	'Opacity_EdgeRange',
	'Opacity_BlendMode',
];

const colorKeys = [
	'Main_D_ColorTint',
	'Main_EmissiveColorTint',
	'EdgeLight_Color(A:EmissiveIntensity)',
	'Extra_UVSelect',
	'Glow_Color',
	'Rainbow_Warp_Panner',
	'Rainbow_Color(A:EmissiveIntensity)',
	'CoatingColorTint(A:EmissiveIntensity)',
];

const roles = ['D', 'N', 'T', 'O', 'C', 'B', 'S', 'D1', 'O1'];

const glowGlintScalars = [
	'GlintsEmissiveInShadow',
	'GlintSizeMax',
	'GlintSizeMin',
	'GlintDensity',
	'GlintSpeedbyTime',
	'GlintRoughness',
	'GlintColorRandom',
	'GlintColorbyDiffuse',
	'GlintwithLighting',
];

const parameter = (key: string) => `a${key.replace(/[^a-zA-Z0-9_]/g, '_')}`;

const sceneIrradiance = new WeakMap<WebGLRenderer, {
	frame: number;
	scene: Scene;
	layers: number;
	coefficients: Vector3[];
}>();

const frameLightingCache = new WeakMap<WebGLRenderer, {
	frame: number;
	scene: Scene;
	primaryDirection: [number, number, number];
	primaryColor: [number, number, number];
}>();

const scratchDirection = new Vector3();
const scratchColor = new Vector3();

function getFrameLighting(renderer: WebGLRenderer, scene: Scene) {
	const frame = renderer.info?.render?.frame ?? -1;
	const cached = frameLightingCache.get(renderer);
	if (cached && cached.frame === frame && cached.scene === scene) return cached;

	const lighting = getEditorMaterialPreviewContext(renderer, scene).lighting();
	const entry = {
		frame,
		scene,
		primaryDirection: lighting.primaryDirection,
		primaryColor: lighting.primaryColor,
	};
	frameLightingCache.set(renderer, entry);
	return entry;
}

function getSceneIrradiance(renderer: WebGLRenderer, scene: Scene, camera: Camera): Vector3[] {
	const frame = renderer.info.render.frame;
	const layers = camera.layers.mask;
	const cached = sceneIrradiance.get(renderer);
	if (cached?.frame === frame && cached.scene === scene && cached.layers === layers) return cached.coefficients;

	const coefficients = cached?.coefficients ?? Array.from({ length: 9 }, () => new Vector3());
	for (const coefficient of coefficients) coefficient.set(0, 0, 0);

	scene.traverseVisible((object) => {
		if (!object.layers.test(camera.layers)) return;

		if (object instanceof LightProbe) {
			coefficients.forEach((coefficient, i) => coefficient.addScaledVector(object.sh.coefficients[i]!, object.intensity));
		} else if (object instanceof AmbientLight) {
			scratchColor.set(object.color.r, object.color.g, object.color.b);
			coefficients[0]!.addScaledVector(scratchColor, object.intensity / 0.886227);
		} else if (object instanceof HemisphereLight) {
			// Write Three's hemisphere irradiance into the constant and linear SH bands.
			const sky = object.color;
			const ground = object.groundColor;
			scratchColor.set(sky.r + ground.r, sky.g + ground.g, sky.b + ground.b);
			coefficients[0]!.addScaledVector(scratchColor, object.intensity / (2 * 0.886227));

			scratchDirection.setFromMatrixPosition(object.matrixWorld).normalize();
			scratchColor.set(sky.r - ground.r, sky.g - ground.g, sky.b - ground.b)
				.multiplyScalar(object.intensity / (2 * 1.023328));
			coefficients[1]!.addScaledVector(scratchColor, scratchDirection.y);
			coefficients[2]!.addScaledVector(scratchColor, scratchDirection.z);
			coefficients[3]!.addScaledVector(scratchColor, scratchDirection.x);
		}
	});

	sceneIrradiance.set(renderer, { frame, scene, layers, coefficients });
	return coefficients;
}

function activeKeys(variant: FurnitureAnimalSimpleTrans['variant']) {
	if (variant === 'glow') return {
		scalars: [...scalarKeys, ...glowGlintScalars],
		colors: [...colorKeys, 'GlintColor'],
		roles,
	};
	if (variant === 'pattern-glints-coverage') return {
		scalars: [...scalarKeys.filter((key) => !key.startsWith('Glow_')), ...glowGlintScalars],
		colors: [...colorKeys.filter((key) => key !== 'Glow_Color'), 'GlintColor'],
		roles: roles.filter((role) => role !== 'T' && role !== 'D1' && role !== 'O1'),
	};

	const glints = variant === 'pattern-glints';
	return {
		scalars: [
			...scalarKeys.filter((key) => !key.startsWith('Glow_')),
			'PatternHeightRatio',
			'Pattern_HueShift',
			'Pattern Emissive',
			...(glints ? glowGlintScalars : []),
		],
		colors: [
			...colorKeys.filter((key) => key !== 'Glow_Color'),
			'Pattern UVSelect',
			'Pattern TilingOffset',
			'Ani_2U_BlendAttr',
			'Pattern_ColorTint',
			...(glints ? ['GlintColor'] : []),
		],
		roles: [...roles.filter((role) => role !== 'O1' && (!glints || (role !== 'B' && role !== 'T'))), 'N1'],
	};
}

export function readFurnitureAnimalSimpleTrans(value: unknown): FurnitureAnimalSimpleTrans | null {
	if (!value || typeof value !== 'object') return null;

	const p = value as FurnitureAnimalSimpleTrans;
	if (
		p.version !== 1 ||
		p.family !== 'animal-simple-trans' ||
		!['glow', 'pattern', 'pattern-single-sided', 'pattern-glints', 'pattern-glints-coverage'].includes(p.variant) ||
		!Array.isArray(p.requiredUv) ||
		!p.requiredUv.includes(0) ||
		new Set(p.requiredUv).size !== p.requiredUv.length ||
		!p.requiredUv.every((uv) => Number.isInteger(uv) && uv >= 0 && uv <= 3) ||
		!p.scalars ||
		!p.colors ||
		!p.textures
	) return null;

	const active = activeKeys(p.variant);
	if (
		active.scalars.some((key) => !Number.isFinite(p.scalars[key])) ||
		active.colors.some(
			(key) =>
				!Array.isArray(p.colors[key]) ||
				p.colors[key]!.length !== 4 ||
				!p.colors[key]!.every(Number.isFinite),
		)
	) return null;
	if ((p.variant === 'glow' || p.variant === 'pattern-glints' || p.variant === 'pattern-glints-coverage') && p.scalars.GlintRoughness! <= 0) return null;
	if (p.variant === 'pattern-glints' && (
		['Rainbow_Warp', 'PatternHeightRatio', 'Pattern_HueShift', 'Pattern Emissive', 'Opacity_EdgeRange']
			.some((key) => p.scalars[key] !== 0) ||
		p.colors['Rainbow_Color(A:EmissiveIntensity)']![3] !== 0
	)) return null;
	if (
		['Extra_UVSelect', ...('Pattern UVSelect' in p.colors ? ['Pattern UVSelect'] : [])].some((key) =>
			p.colors[key]!.some((weight, channel) => weight !== 0 && !p.requiredUv.includes(channel)),
		)
	) return null;

	for (const role of active.roles) {
		const t = p.textures[role];
		if (
			!t ||
			typeof t.parameter !== 'string' ||
			!t.parameter ||
			typeof t.sRGB !== 'boolean' ||
			typeof t.mipmaps !== 'boolean' ||
			typeof t.nearest !== 'boolean' ||
			t.cube !== (role === 'S') ||
			!Number.isFinite(t.rgbScale) ||
			t.rgbScale < 1 ||
			![t.addressX, t.addressY].every((a) => ['TA_Wrap', 'TA_Clamp', 'TA_Mirror'].includes(a))
		) return null;
	}

	return p;
}

const declarations = /* glsl */ `
${nativeWorldFrameGLSL}
varying vec3 vAnimalPosition, vAnimalNormal, vAnimalLocalPosition;
varying vec2 vAnimalUV0, vAnimalUV1, vAnimalUV2, vAnimalUV3;
vec2 animalUV(vec4 weights) {
  return weights.x*vAnimalUV0+weights.y*vAnimalUV1+weights.z*vAnimalUV2+weights.w*vAnimalUV3;
}
float animalPow(float value,float exponent) {
  return value>0.0 ? pow(value,exponent) : 0.0;
}
mat3 animalFrame(vec3 n) {
  vec3 dx=dFdx(vAnimalPosition),dy=dFdy(vAnimalPosition);
  vec2 ux=dFdx(vAnimalUV0),uy=dFdy(vAnimalUV0);
  vec3 t=cross(dy,n)*ux.x+cross(n,dx)*uy.x;
  vec3 b=cross(dy,n)*ux.y+cross(n,dx)*uy.y;
  float magnitude=max(dot(t,t),dot(b,b));
  if(magnitude<0.00000001) {
    t=normalize(cross(abs(n.z)<.9?vec3(0,0,1):vec3(0,1,0),n));
    return mat3(t,cross(n,t),n);
  }
  return mat3(t*inversesqrt(magnitude),b*inversesqrt(magnitude),n);
}
vec3 animalCube(vec3 direction) {
  vec3 nativeDirection=normalize(furnitureNativeWorld(transpose(mat3(viewMatrix))*direction));
  vec2 uv=vec2(fract(atan(-nativeDirection.x,-nativeDirection.z)/6.28318530718),
    1.0-acos(clamp(nativeDirection.y,-1.0,1.0))/3.14159265359);
  return texture2D(animalS,uv).rgb*animalScaleS;
}
#ifdef ANIMAL_GLINT
uniform vec3 animalGlintLightDirection;
vec3 animalPCG16(ivec3 cell) {
  uvec3 p=uvec3(cell)*1664525u+1013904223u;
  p.x+=p.y*p.z; p.y+=p.z*p.x; p.z+=p.x*p.y;
  p.x+=p.y*p.z; p.y+=p.z*p.x; p.z+=p.x*p.y;
  return vec3(p>>16u)*(1.0/65535.0);
}
#endif
#if defined(ANIMAL_PATTERN_GLINT) || defined(ANIMAL_GLINT_COVERAGE)
uniform vec3 animalPrimaryColor;
#endif
#ifdef ANIMAL_PATTERN
uniform vec3 animalSceneSH[9];
vec3 animalIrradiance(vec3 normal) {
  vec3 n=normalize(transpose(mat3(viewMatrix))*normal);
  vec3 irradiance=animalSceneSH[0]*0.886227;
  irradiance+=1.023328*(animalSceneSH[1]*n.y+animalSceneSH[2]*n.z+animalSceneSH[3]*n.x);
  irradiance+=0.858086*(animalSceneSH[4]*n.x*n.y+animalSceneSH[5]*n.y*n.z+animalSceneSH[7]*n.x*n.z);
  irradiance+=animalSceneSH[6]*(0.743125*n.z*n.z-0.247708)+0.429043*animalSceneSH[8]*(n.x*n.x-n.y*n.y);
  return max(irradiance,vec3(0));
}
#endif
`;

// The colour branch is the actual Animal core, not PM_Diffuse or a tint applied
// to PBR. Its HDR emission reaches the normal renderer output/tone-map chunks.
const colorCore = /* glsl */ `
{
vec3 view=isOrthographic?vec3(0,0,1):normalize(-vAnimalPosition);
vec3 geometric=normalize(vAnimalNormal);
vec2 mainUV=vAnimalUV0*aMain_Tiling;
vec4 extra=texture2D(animalO,animalUV(aExtra_UVSelect));
float fresnelMask=1.0-animalPow(abs(dot(geometric,view))+aEmissive_FresnelMask_Range-1.0,aEmissive_FresnelMask_Power);
fresnelMask=clamp(fresnelMask+extra.g*aFresnelMask_Add_ExtraMask,0.0,1.0);
vec2 rg=texture2D(animalN,mainUV*aMain_NTiling).rg*2.0-1.0;
vec2 zRG=rg*clamp(aMain_NormalIntensity,0.0,1.0);
vec3 tangentNormal=vec3(rg*aMain_NormalIntensity,sqrt(1.0-min(dot(zRG,zRG),1.0)));
tangentNormal=normalize(mix(vec3(0,0,1),tangentNormal,fresnelMask));
 #ifdef ANIMAL_PATTERN
 vec2 patternUV=animalUV(aPattern_UVSelect)*aPattern_TilingOffset.xy+aPattern_TilingOffset.zw;
 #ifndef ANIMAL_PATTERN_GLINT
 mat3 patternFrame=animalFrame(geometric);
 patternUV-=.6*aPatternHeightRatio*vec2(dot(patternFrame[0],view),dot(patternFrame[1],view));
 #endif
vec4 patternBody=texture2D(animalD1,patternUV);
vec4 patternWeights=clamp(patternBody.a*aAni_2U_BlendAttr,0.0,1.0);
vec2 patternRG=texture2D(animalN1,patternUV).rg*2.0-1.0;
vec3 patternNormal=vec3(patternRG,sqrt(max(1.0-dot(patternRG,patternRG),0.0)));
tangentNormal=normalize(mix(tangentNormal,patternNormal,patternWeights.z));
#endif
vec3 normal=normalize(animalFrame(geometric)*tangentNormal);
#ifdef ANIMAL_TWO_SIDED
// Native colour PS applies SV_IsFrontFace to the completed material normal.
normal*=gl_FrontFacing?1.0:-1.0;
#endif
 float front=max(dot(normal,view),0.0),edge=1.0-front;
 vec3 rim=animalPow(edge,aEdgeLight_Range)*(1.0+(extra.r-1.0)*aEdgeLight_UseCoatingMask)*aEdgeLight_Color_A_EmissiveIntensity_.rgb;
  #if defined(ANIMAL_PATTERN_GLINT) || defined(ANIMAL_GLINT_COVERAGE)
 vec4 body=texture2D(animalD,mainUV);
 vec3 emission=body.rgb*aMain_EmissiveColorTint.rgb*fresnelMask+rim*aEdgeLight_Color_A_EmissiveIntensity_.a;
 #else
 vec3 emission=texture2D(animalT,mainUV).rgb*aMain_EmissiveColorTint.rgb*fresnelMask+rim*aEdgeLight_Color_A_EmissiveIntensity_.a;
 #endif
 #ifdef ANIMAL_PATTERN
 #ifdef ANIMAL_PATTERN_GLINT
 vec3 patternColor=patternBody.rgb*aPattern_ColorTint.rgb;
 emission*=1.0-patternWeights.w;
 #else
 // Native PS rotates Pattern Text around the grey axis, then alpha-blends E.
vec3 axis=vec3(.57735026919);
float hue=aPattern_HueShift*6.28318530718;
vec3 patternColor=patternBody.rgb*cos(hue)+cross(axis,patternBody.rgb)*sin(hue)+axis*dot(axis,patternBody.rgb)*(1.0-cos(hue));
 patternColor*=aPattern_ColorTint.rgb;
 emission=mix(emission,patternColor*aPattern_Emissive,patternWeights.w);
 #endif
 #elif !defined(ANIMAL_GLINT_COVERAGE)
// Source time is explicitly frozen at zero: panner offsets are not UV biases.
float glowPhase=clamp(1.0-aGlow_BreathInterval,0.0,1.0);
float glowStrength=mix(aGlow_Brightness,aGlow_Brightness*aGlow_BreathEnhance,glowPhase);
emission+=texture2D(animalD1,vAnimalUV0*aGlow_Tile).rgb*aGlow_Color.rgb*texture2D(animalO1,vAnimalUV0).r*glowStrength;
#endif
vec3 reflected=reflect(-view,normal);
vec3 cameraUp=vec3(0,1,0);
vec3 right=cross(-view,cameraUp);
right=dot(right,right)>.00000001?normalize(right):vec3(1,0,0);
vec3 up=normalize(cross(-view,right));
vec2 rainbowUV=vec2(dot(reflected,right),-dot(reflected,up))*.5*aRainbow_Tiling+vec2(.5);
 #ifndef ANIMAL_PATTERN_GLINT
 rainbowUV+=texture2D(animalB,vAnimalUV0*(2.0*aRainbow_Warp_Tiling)).rg*aRainbow_Warp;
 #endif
 vec3 rainbow=texture2D(animalC,rainbowUV).rgb*aRainbow_Color_A_EmissiveIntensity_.rgb;
 float extraMask=clamp(extra.g,.01,1.0);
 #ifndef ANIMAL_PATTERN_GLINT
 emission+=rainbow*extraMask*aRainbow_Color_A_EmissiveIntensity_.a*max(1.0,aRainbowEmissiveInShadow);
 #endif
float coat=animalPow(max(abs(edge),.0001),aCoatingPower)*(1.0-aCoatingBaseReflect)+aCoatingBaseReflect;
coat+=(1.0-2.0*coat)*aCoatingModeSelect;
vec3 coating=animalCube(reflected)*coat*aCoatingColorTint_A_EmissiveIntensity_.rgb*extra.r;
emission+=coating*aCoatingColorTint_A_EmissiveIntensity_.a*max(1.0,aCoatingEmissiveInShadow);
 #ifdef ANIMAL_PATTERN_GLINT
 vec3 base=mix(body.rgb*aMain_D_ColorTint.rgb+rim,patternColor,patternWeights.x);
  #elif defined(ANIMAL_GLINT_COVERAGE)
  vec3 base=body.rgb*aMain_D_ColorTint.rgb+rim+coating;
  #else
 vec4 body=texture2D(animalD,mainUV);
 vec3 base=body.rgb*aMain_D_ColorTint.rgb+rim+coating;
 #endif
 base=mix(base,rainbow,extraMask*aRainbow_D_BlendWeight);
 #ifdef ANIMAL_GLINT
 // Quantized Extra.A cell size, Extra.B density and unsigned PCG16.
 float cellSize=mix(aGlintSizeMin,aGlintSizeMax,roundEven(extra.a*16.0)/16.0);
vec3 random=animalPCG16(ivec3(floor(vAnimalLocalPosition*cellSize)));
vec3 enabled=step(random.zxy,vec3(extra.b*aGlintDensity));
vec3 phase=abs(fract(random*dot(geometric,view)*6.0)-.5)*2.0;
vec3 denominator=phase*phase*(aGlintRoughness-1.0)+1.0;
vec3 sparkle=enabled*aGlintRoughness/(3.14159265359*denominator*denominator);
vec3 glints=mix(vec3(dot(sparkle,sparkle)),sparkle,aGlintColorRandom);
glints*=mix(aGlintColor.rgb,aGlintColor.rgb*base,aGlintColorbyDiffuse);
vec3 halfDirection=normalize(animalGlintLightDirection+view);
float glintLight=pow(max(dot(normal,halfDirection),0.0),6.0)*pow(front,3.0);
 emission+=glints*mix(1.0,glintLight,aGlintwithLighting)*max(1.0,aGlintsEmissiveInShadow);
 #endif
  #if defined(ANIMAL_PATTERN_GLINT) || defined(ANIMAL_GLINT_COVERAGE)
 vec3 keyColor=max(animalPrimaryColor,vec3(.12));
 float keyLuma=dot(keyColor,vec3(.3,.59,.11));
 keyColor=clamp(mix(keyColor,vec3(keyLuma),.35),.1,1.);
 float response=max(dot(animalGlintLightDirection,normal),aAnimalEmissiveBackSide);
 emission*=mix(vec3(1),keyColor*response,aAnimalEmissivewithLighting);
 #endif
 float coverage=mix(aOpacity_Min,aOpacity_Max,body.a);
 #ifdef ANIMAL_PATTERN_GLINT
 coverage=mix(coverage,1.0,aOpacity_BlendMode);
 #else
 float edgeBase=aOpacity_EdgeRange>=-.001?1.0-min(front,1.0):min(front,1.0);
#ifdef ANIMAL_GLINT_COVERAGE
 float edgeCoverage=pow(edgeBase+.01,abs(aOpacity_EdgeRange));
#elif defined(ANIMAL_PATTERN)
 // Actual colour draw 14337 uses cb6[34].z=+1.5, not its reciprocal.
 float edgeCoverage=pow(edgeBase+.01,aOpacity_EdgeRange);
#else
float edgeCoverage=pow(edgeBase+.01,-aOpacity_EdgeRange);
#endif
 coverage=mix(min(coverage,edgeCoverage),max(coverage,edgeCoverage),aOpacity_BlendMode);
 #endif
 #ifdef ANIMAL_PATTERN_GLINT
 // The pattern's RGB still receives scene irradiance when its alpha suppresses emission.
 vec3 litBase=clamp(base+coating,0.0,1.0)*animalIrradiance(normal)*RECIPROCAL_PI;
 diffuseColor.rgb*=litBase+max(emission,vec3(0));
 #elif defined(ANIMAL_PATTERN)
 vec3 litBase=clamp(base,0.0,1.0)*animalIrradiance(normal)*RECIPROCAL_PI+0.15*pow(edge,3.0)*animalIrradiance(reflected)*RECIPROCAL_PI;
 diffuseColor.rgb*=litBase+max(emission,vec3(0));
 #else
 diffuseColor.rgb*=max(emission,vec3(0));
 #endif
 diffuseColor.a=clamp(coverage,0.0,1.0);
}
`;

export function createAnimalSimpleTransMaterial(profile: FurnitureAnimalSimpleTrans, textures: Partial<Record<string, Texture | null>>): MeshBasicMaterial {
	if (!readFurnitureAnimalSimpleTrans(profile)) throw new Error('[AnimalSimpleTrans] invalid source colour contract');

	const active = activeKeys(profile.variant);
	const sampling: Record<string, Texture> = {};

	const wrap = (address: string) =>
		address === 'TA_Clamp'
			? ClampToEdgeWrapping
			: address === 'TA_Mirror'
				? MirroredRepeatWrapping
				: RepeatWrapping;

	for (const role of active.roles) {
		const source = textures[role];
		const contract = profile.textures[role]!;
		if (!source) throw new Error(`[AnimalSimpleTrans] missing source role ${role}`);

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
	}

	const material = new MeshBasicMaterial({
		transparent: true,
		opacity: 1,
		depthWrite: false,
		side: profile.variant === 'pattern' || profile.variant === 'pattern-glints-coverage' ? DoubleSide : FrontSide,
		forceSinglePass: true,
	});
	const patternGlints = profile.variant === 'pattern-glints';
	const coverageGlints = profile.variant === 'pattern-glints-coverage';
	const usesPattern = profile.variant !== 'glow' && !coverageGlints;
	const glints = profile.variant === 'glow' || patternGlints || coverageGlints;
	if (usesPattern) material.defines = { ANIMAL_PATTERN: '' };
	if (profile.variant === 'pattern' || coverageGlints) (material.defines ??= {}).ANIMAL_TWO_SIDED = '';
	if (glints) (material.defines ??= {}).ANIMAL_GLINT = '';
	if (patternGlints) material.defines!.ANIMAL_PATTERN_GLINT = '';
	if (coverageGlints) material.defines!.ANIMAL_GLINT_COVERAGE = '';
	material.userData.animalSimpleTrans = profile;
	material.addEventListener('dispose', () => Object.values(sampling).forEach((texture) => texture.dispose()));

	const glintDirection = { value: new Vector3() };
	const primaryColor = { value: new Vector3() };
	const irradiance = { value: [] as Vector3[] };
	const validatedGeometries = new WeakSet<BufferGeometry>();
	material.onBeforeRender = (renderer, scene, camera, geometry) => {
		if (!validatedGeometries.has(geometry)) {
			if (
				!profile.requiredUv.every((channel) => !!geometry.getAttribute(channel === 0 ? 'uv' : `uv${channel}`))
			) throw new Error('[AnimalSimpleTrans] missing active source UV channel');
			if (coverageGlints && geometry.getAttribute('animalNativeLocal')?.itemSize !== 3) {
				throw new Error('[AnimalSimpleTrans] missing native local CM for coverage glints');
			}
			validatedGeometries.add(geometry);
		}

		if (glints) {
			const lighting = getFrameLighting(renderer, scene);
			glintDirection.value
				.fromArray(lighting.primaryDirection)
				.transformDirection(camera.matrixWorldInverse);
			if (patternGlints || coverageGlints) primaryColor.value.fromArray(lighting.primaryColor);
		}
		if (usesPattern) irradiance.value = getSceneIrradiance(renderer, scene, camera);
	};
	const uvKey = [...profile.requiredUv].sort().join(',');
	material.customProgramCacheKey = () => `animal-simple-trans-${profile.variant}-color-core-8:${uvKey}`;
	material.onBeforeCompile = (shader) => {
		if (glints) shader.uniforms.animalGlintLightDirection = glintDirection;
		if (patternGlints || coverageGlints) shader.uniforms.animalPrimaryColor = primaryColor;
		if (usesPattern) shader.uniforms.animalSceneSH = irradiance;
		let uniforms = '';
		for (const key of active.scalars) {
			const name = parameter(key);
			shader.uniforms[name] = { value: profile.scalars[key] };
			uniforms += `uniform float ${name};\n`;
		}

		for (const key of active.colors) {
			const name = parameter(key);
			shader.uniforms[name] = { value: new Vector4(...profile.colors[key]!) };
			uniforms += `uniform vec4 ${name};\n`;
		}

		for (const role of active.roles) {
			shader.uniforms[`animal${role}`] = { value: sampling[role] };
			shader.uniforms[`animalScale${role}`] = { value: profile.textures[role]!.rgbScale };
			uniforms += `uniform sampler2D animal${role};\nuniform float animalScale${role};\n`;
		}

		const varyings = 'varying vec3 vAnimalPosition,vAnimalNormal,vAnimalLocalPosition; varying vec2 vAnimalUV0,vAnimalUV1,vAnimalUV2,vAnimalUV3;';
		const uvAttrs = [1, 2, 3]
			.filter((ch) => profile.requiredUv.includes(ch))
			.map((ch) => `#ifndef USE_UV${ch}\nattribute vec2 uv${ch};\n#endif`)
			.join('\n');
		shader.vertexShader =
			`${varyings}
${coverageGlints ? 'attribute vec3 animalNativeLocal;' : ''}
${uvAttrs}
` +
			shader.vertexShader
				.replace('#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )', '#if 1')
				.replace(
					'#include <project_vertex>',
					`#include <project_vertex>
vAnimalPosition=mvPosition.xyz; vAnimalNormal=transformedNormal;
vAnimalLocalPosition=${coverageGlints ? 'animalNativeLocal' : patternGlints ? 'vec3(-position.y,position.x,position.z)' : 'position.xzy*100.0'};
vAnimalUV0=uv;
vAnimalUV1=${profile.requiredUv.includes(1) ? 'uv1' : 'vec2(0.0)'};
vAnimalUV2=${profile.requiredUv.includes(2) ? 'uv2' : 'vec2(0.0)'};
vAnimalUV3=${profile.requiredUv.includes(3) ? 'uv3' : 'vec2(0.0)'};`,
				);
		shader.fragmentShader = uniforms + declarations + shader.fragmentShader.replace('#include <map_fragment>', colorCore);
	};
	return material;
}
