import {
	ClampToEdgeWrapping,
	DoubleSide,
	LinearFilter,
	LinearMipmapLinearFilter,
	Matrix3,
	MeshBasicMaterial,
	MirroredRepeatWrapping,
	NearestFilter,
	NearestMipmapNearestFilter,
	NoColorSpace,
	RepeatWrapping,
	SRGBColorSpace,
	Vector2,
	Vector3,
	Vector4,
	type Texture,
} from 'three';
import { parallaxCardBasisV2Contract } from './parallaxCardBasisV2.js';

export interface ParallaxCardRuntime {
	gameTime: number;
	swapLightFactor: number;
	materialTextureMipBias: number;
	preExposure: number;
	outputClamp: number;
	nativeCullingSign: 1 | -1;
	nativePrimitiveDeterminantSign: 1 | -1;
	nativeFrontFaceParity: 1 | -1;
}

export interface ParallaxCardColors {
	'Emissive Base Color': number[];
	'Emissive Base Color Night': number[];
	'Emissive BG Color': number[];
	'Emissive BG Color Night': number[];
	'Emissive Character Color': number[];
	'Emissive Character Color Night': number[];
	CharacterColor: number[];
	SelectionColor: number[];
}

interface CardTexture {
	parameter: string;
	sRGB: boolean;
	rgbScale: number;
	addressX: string;
	addressY: string;
	mipmaps: boolean;
	nearest: boolean;
	cube: boolean;
}

export interface FurnitureParallaxCard {
	current?: {
		uniforms: number[][];
		vertexFactory: 'FLocalVertexFactory' | 'TGPUSkinVertexFactoryDefault';
	};
	version: number;
	family: string;
	geometry: string;
	coverage: string;
	sourceOutputBound: number;
	nativeViewClamp: string;
	scalars: Record<string, number>;
	colors: ParallaxCardColors;
	textures: Record<string, CardTexture>;
	preview: string;
	basisV2?: {
		contract: string;
		frame: string;
	};
}

const parallaxCardNativeCore = /* glsl */ `
vec4 parallaxCardNativeColor(vec2 uv, vec3 nativeT, vec3 nativeB, vec3 nativeN, vec3 view) {
  float face=(gl_FrontFacing?1.0:-1.0)*cardNativeFrontFaceParity;
  float facing=clamp(cardNativeCullingSign*cardNativePrimitiveDeterminantSign*vCardInstanceSign*face,0.0,1.0);
  float signedNdotV=dot(nativeN,view)*(1.0-2.0*facing);
  float safeNdotV=signedNdotV>=0.0?max(signedNdotV,1e-3):min(signedNdotV,-1e-3);
  vec2 tangentView=vec2(dot(nativeT,view),dot(nativeB,view));
  vec2 bgUV=uv*cardTilingBG+tangentView*(cardDepthBG/safeNdotV);
  vec3 bg=texture2D(cardD,bgUV,cardMipBias).rgb;
  vec3 bgEmissive=texture2D(cardT,bgUV,cardMipBias).rgb;
  float night=clamp(1.0-cardSwapLightFactor,0.0,1.0);
  bg=bg*mix(cardBaseDay,cardBaseNight,night)+bgEmissive*mix(cardBGDay,cardBGNight,night);
  vec2 charUV=uv*cardTilingCharacter+tangentView*(cardDepth/safeNdotV)+cardCharacterOffset;
  vec3 charEmissive=texture2D(cardT1,charUV,cardMipBias).rgb;
  vec4 character=texture2D(cardD1,charUV,cardMipBias);
  vec2 window=vec2(1.0)-min(abs(floor(charUV)),vec2(1.0));
  character*=window.x*window.y;
  vec3 charColor=charEmissive*mix(cardCharacterDay,cardCharacterNight,night)+character.rgb;
  float noise=texture2D(cardO,charUV+cardGameTime*cardNoiseSpeed,cardMipBias).r;
  charColor*=noise*cardNoiseIntensity*cardCharacterColor;
  vec3 color=mix(bg,charColor,character.a);
  color=mix(color,cardSelectionColor.rgb,cardSelectionColor.a);
  color=min(max(color,vec3(0.0))*cardPreExposure,vec3(cardOutputClamp));
  return vec4(color,1.0);
}
`;

export function parallaxCardOutputBound(p: FurnitureParallaxCard): number {
	const noise = p.scalars['Noise Intensity']!;
	const selection = p.colors.SelectionColor;
	if (!Number.isFinite(noise) || noise < 0 || selection[3]! < 0 || selection[3]! > 1) throw new Error('[ModelManager][ParallaxCard] multiplier range unproved');

	let bound = 0;
	for (let i = 0; i < 3; i++) {
		const values = [
			'Emissive Base Color',
			'Emissive Base Color Night',
			'Emissive BG Color',
			'Emissive BG Color Night',
			'Emissive Character Color',
			'Emissive Character Color Night',
			'CharacterColor',
			'SelectionColor',
		].map((key) => p.colors[key as keyof ParallaxCardColors]?.[i]);
		if (values.some((x) => typeof x !== 'number' || !Number.isFinite(x) || x < 0)) throw new Error('[ModelManager][ParallaxCard] colour range unproved');

		const bg = Math.max(values[0]!, values[1]!) + Math.max(values[2]!, values[3]!);
		const fg = (Math.max(values[4]!, values[5]!) + 1) * noise * values[6]!;
		bound = Math.max(bound, Math.max(bg, fg) * (1 - selection[3]!) + selection[i]! * selection[3]!);
	}

	return bound;
}

export function readFurnitureParallaxCard(value: unknown): FurnitureParallaxCard | null {
	if (!value || typeof value !== 'object') return null;

	const p = value as FurnitureParallaxCard;
	if (p.version === 3) {
		const current = p.current;
		return p.family === 'parallax-card' &&
			p.geometry === 'parallax-card-current-native-frame-v3' &&
			p.coverage === 'native-mask-constant-one-not-character-alpha' &&
			current &&
			Number.isFinite(p.sourceOutputBound) &&
			p.sourceOutputBound >= 0 &&
			['FLocalVertexFactory', 'TGPUSkinVertexFactoryDefault'].includes(current.vertexFactory) &&
			current.uniforms.length === 11 &&
			current.uniforms.every((row) => row.length === 4 && row.every(Number.isFinite)) &&
			['D', 'D1', 'T', 'T1', 'O'].every((role) => {
				const t = p.textures?.[role];
				return t && !t.cube && t.rgbScale === 1 && typeof t.sRGB === 'boolean';
			})
			? p
			: null;
	}

	if (
		p.version !== 2 ||
		p.geometry !== parallaxCardBasisV2Contract ||
		p.basisV2?.contract !== parallaxCardBasisV2Contract ||
		p.family !== 'parallax-card' ||
		p.coverage !== 'native-mask-constant-one-not-character-alpha' ||
		!Number.isFinite(p.sourceOutputBound) ||
		p.sourceOutputBound < 0 ||
		!p.scalars ||
		!p.colors ||
		!p.textures
	) return null;

	const roles = {
		D: 'T_BG',
		D1: 'T_Character',
		T: 'T_Emissive_BG',
		T1: 'T_Emissive_Character',
		O: 'T_Noise',
	};

	if (
		Object.keys(p.textures).length !== 5 ||
		Object.entries(roles).some(([role, key]) => {
			const t = p.textures[role];
			return (
				!t ||
				t.parameter !== key ||
				t.cube ||
				t.rgbScale !== 1 ||
				typeof t.sRGB !== 'boolean' ||
				typeof t.mipmaps !== 'boolean' ||
				typeof t.nearest !== 'boolean'
			);
		})
	) return null;

	const keys = [
		'Tiling BG',
		'Depth BG',
		'Tiling Character',
		'Depth',
		'Offset X Character',
		'Offset Y Character',
		'X Noise Speed',
		'Y Noise Speed',
		'Noise Intensity',
	];

	if (
		keys.some((key) => !Number.isFinite(p.scalars[key])) ||
		Object.values(p.colors).some((color) => !Array.isArray(color) || color.length !== 4 || !color.every(Number.isFinite))
	) return null;

	return p;
}

const address = (value: string) => {
	switch (value) {
	case 'TA_Wrap':
		return RepeatWrapping;
	case 'TA_Clamp':
		return ClampToEdgeWrapping;
	case 'TA_Mirror':
		return MirroredRepeatWrapping;
	default:
		throw new Error('[ModelManager][ParallaxCard] unproved native address');
	}
};

function resolvedParameters(p: FurnitureParallaxCard): { scalars: Record<string, number>; colors: ParallaxCardColors } {
	if (p.version !== 3) return { scalars: p.scalars, colors: p.colors };

	const u = p.current!.uniforms;
	return {
		scalars: {
			'Tiling BG': u[0]![0]!,
			'Depth BG': u[0]![1]!,
			'Tiling Character': u[6]![3]!,
			Depth: u[7]![0]!,
			'Offset X Character': u[7]![1]!,
			'Offset Y Character': u[7]![2]!,
			'X Noise Speed': u[7]![3]!,
			'Y Noise Speed': u[8]![0]!,
			'Noise Intensity': u[8]![1]!,
		},
		colors: {
			'Emissive Base Color': u[2]!,
			'Emissive Base Color Night': u[1]!,
			'Emissive BG Color': u[4]!,
			'Emissive BG Color Night': u[3]!,
			'Emissive Character Color': u[6]!,
			'Emissive Character Color Night': u[5]!,
			CharacterColor: u[9]!,
			SelectionColor: [u[10]![0]!, u[10]![1]!, u[10]![2]!, u[9]![3]!],
		},
	};
}

export function createParallaxCardMaterial(
	p: FurnitureParallaxCard,
	sources: Partial<Record<string, Texture | null>>,
	runtime: ParallaxCardRuntime,
	update: MeshBasicMaterial['onBeforeRender'],
): MeshBasicMaterial {
	if (!readFurnitureParallaxCard(p)) throw new Error('[ModelManager][ParallaxCard] native source profile required');

	const { scalars, colors } = resolvedParameters(p);
	const textures: Record<string, Texture> = {};
	for (const [role, contract] of Object.entries(p.textures)) {
		const source = sources[role];
		if (!source || !source.isTexture) throw new Error(`[ModelManager][ParallaxCard] actual ${role} texture required`);

		const texture = source.clone();
		texture.colorSpace = contract.sRGB ? SRGBColorSpace : NoColorSpace;
		texture.wrapS = address(contract.addressX);
		texture.wrapT = address(contract.addressY);
		texture.generateMipmaps = contract.mipmaps;
		texture.magFilter = contract.nearest ? NearestFilter : LinearFilter;
		texture.minFilter = contract.mipmaps
			? contract.nearest
				? NearestMipmapNearestFilter
				: LinearMipmapLinearFilter
			: texture.magFilter;
		texture.needsUpdate = true;
		textures[role] = texture;
	}

	const material = new MeshBasicMaterial({
		side: DoubleSide,
		transparent: false,
		depthWrite: true,
		depthTest: true,
		alphaTest: 0,
	});
	if (p.version === 2) material.defines = { USE_TANGENT: '' };
	material.userData.parallaxCard = p;
	material.onBeforeRender = update;

	const uniforms: Record<string, { value: unknown }> = {
		cardTilingBG: { value: scalars['Tiling BG'] },
		cardDepthBG: { value: scalars['Depth BG'] },
		cardTilingCharacter: { value: scalars['Tiling Character'] },
		cardDepth: { value: scalars.Depth },
		cardNoiseIntensity: { value: scalars['Noise Intensity'] },
		cardCharacterOffset: { value: new Vector2(scalars['Offset X Character'], scalars['Offset Y Character']) },
		cardNoiseSpeed: { value: new Vector2(scalars['X Noise Speed'], scalars['Y Noise Speed']) },
		cardBaseDay: { value: new Vector3().fromArray(colors['Emissive Base Color']) },
		cardBaseNight: { value: new Vector3().fromArray(colors['Emissive Base Color Night']) },
		cardBGDay: { value: new Vector3().fromArray(colors['Emissive BG Color']) },
		cardBGNight: { value: new Vector3().fromArray(colors['Emissive BG Color Night']) },
		cardCharacterDay: { value: new Vector3().fromArray(colors['Emissive Character Color']) },
		cardCharacterNight: { value: new Vector3().fromArray(colors['Emissive Character Color Night']) },
		cardCharacterColor: { value: new Vector3().fromArray(colors.CharacterColor) },
		cardSelectionColor: { value: new Vector4().fromArray(colors.SelectionColor) },
		cardGameTime: { value: runtime.gameTime },
		cardSwapLightFactor: { value: runtime.swapLightFactor },
		cardMipBias: { value: runtime.materialTextureMipBias },
		cardPreExposure: { value: runtime.preExposure },
		cardOutputClamp: { value: runtime.outputClamp },
		cardNativeCullingSign: { value: runtime.nativeCullingSign },
		cardNativePrimitiveDeterminantSign: { value: runtime.nativePrimitiveDeterminantSign },
		cardNativeFrontFaceParity: { value: runtime.nativeFrontFaceParity },
	};
	if (p.version === 2) {
		uniforms.cardSourceToGeometry = { value: new Matrix3() };
		uniforms.cardSourceWindingParity = { value: 1 };
	}
	for (const [role, texture] of Object.entries(textures)) {
		uniforms[`card${role}`] = { value: texture };
	}

	const refresh = () => {
		uniforms.cardGameTime!.value = runtime.gameTime;
		uniforms.cardSwapLightFactor!.value = runtime.swapLightFactor;
		uniforms.cardMipBias!.value = runtime.materialTextureMipBias;
		uniforms.cardPreExposure!.value = runtime.preExposure;
		uniforms.cardOutputClamp!.value = runtime.outputClamp;
		uniforms.cardNativeCullingSign!.value = runtime.nativeCullingSign;
		uniforms.cardNativePrimitiveDeterminantSign!.value = runtime.nativePrimitiveDeterminantSign;
		uniforms.cardNativeFrontFaceParity!.value = runtime.nativeFrontFaceParity;
	};

	material.userData.parallaxCardUniforms = uniforms;
	material.userData.parallaxCardRefreshUniforms = refresh;
	refresh();

	const isV2 = p.version === 2;
	material.onBeforeCompile = (shader) => {
		refresh();
		Object.assign(shader.uniforms, uniforms);

		const varyings = 'varying vec3 vCardPosition,vCardNormal,vCardTangent; varying float vCardHandedness,vCardInstanceSign; varying vec2 vCardUV;';
		const basisDeclarations = isV2
			? 'attribute vec4 cardRHITangentX; attribute vec3 cardRHINormalZ,cardRHIBindRow0,cardRHIBindRow1,cardRHIBindRow2; uniform mat3 cardSourceToGeometry; uniform float cardSourceWindingParity;'
			: 'attribute vec4 cardNativeTangent; attribute vec3 cardNativeNormal;';
		const basisBody = isV2
			? `
vec3 cardSkinN=vec3(dot(cardRHIBindRow0,cardRHINormalZ),dot(cardRHIBindRow1,cardRHINormalZ),dot(cardRHIBindRow2,cardRHINormalZ));
vec3 cardSkinT=vec3(dot(cardRHIBindRow0,cardRHITangentX.xyz),dot(cardRHIBindRow1,cardRHITangentX.xyz),dot(cardRHIBindRow2,cardRHITangentX.xyz));
vCardNormal=mat3(viewMatrix)*cardUnscaled*cardSourceToGeometry*normalize(cardSkinN);
vCardTangent=mat3(viewMatrix)*cardUnscaled*cardSourceToGeometry*normalize(cardSkinT);
vCardHandedness=cardRHITangentX.w*cardSourceWindingParity*sign(determinant(mat3(cardWorld)));`
			: `
vCardNormal=mat3(viewMatrix)*cardUnscaled*cardNativeNormal;
vCardTangent=mat3(viewMatrix)*cardUnscaled*cardNativeTangent.xyz;
vCardHandedness=cardNativeTangent.w*sign(determinant(mat3(cardWorld)));`;

		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', `#include <common>\n${varyings}\n${basisDeclarations}`)
			.replace(
				'#include <project_vertex>',
				`#include <project_vertex>
mat4 cardWorld=modelMatrix;
vCardInstanceSign=1.0;
#ifdef USE_INSTANCING
cardWorld=cardWorld*instanceMatrix;
vCardInstanceSign=sign(determinant(mat3(instanceMatrix)));
#endif
mat3 cardUnscaled=mat3(normalize(cardWorld[0].xyz),normalize(cardWorld[1].xyz),normalize(cardWorld[2].xyz));
${basisBody}
vCardPosition=mvPosition.xyz;vCardUV=uv;`,
			);

		const declarations = [
			varyings,
			'uniform sampler2D cardD,cardD1,cardT,cardT1,cardO;',
			'uniform vec3 cardBaseDay,cardBaseNight,cardBGDay,cardBGNight,cardCharacterDay,cardCharacterNight,cardCharacterColor;',
			'uniform vec4 cardSelectionColor;',
			'uniform vec2 cardCharacterOffset,cardNoiseSpeed;',
			'uniform float cardTilingBG,cardDepthBG,cardTilingCharacter,cardDepth,cardNoiseIntensity;',
			'uniform float cardGameTime,cardSwapLightFactor,cardMipBias,cardPreExposure,cardOutputClamp,cardNativeCullingSign,cardNativePrimitiveDeterminantSign,cardNativeFrontFaceParity;',
		].join('\n');

		const bitangentExpr = isV2
			? '-cardNativeCullingSign*cross(vCardNormal,vCardTangent)*vCardHandedness'
			: 'cross(vCardNormal,vCardTangent)*vCardHandedness';

		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', `#include <common>\n${declarations}\n${parallaxCardNativeCore}`)
			.replace(
				'#include <map_fragment>',
				`vec3 cardView=isOrthographic?vec3(0,0,1):normalize(-vCardPosition);
diffuseColor=parallaxCardNativeColor(vCardUV,vCardTangent,${bitangentExpr},vCardNormal,cardView);`,
			)
			.replace('#include <alphamap_fragment>', '')
			.replace('#include <alphatest_fragment>', '');
	};
	material.customProgramCacheKey = () =>
		isV2
			? 'parallax-card-native-2:safe-ndotv-v3'
			: 'parallax-card-current-native-frame-v4';
	material.addEventListener('dispose', () => Object.values(textures).forEach((texture) => texture.dispose()));
	return material;
}
