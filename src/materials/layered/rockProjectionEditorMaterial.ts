import {
	Color,
	LinearFilter,
	LinearMipmapLinearFilter,
	MeshStandardMaterial,
	NoColorSpace,
	RepeatWrapping,
	ShaderChunk,
	SRGBColorSpace,
	Vector4,
	type Material,
	type Texture,
} from 'three';
import { nativeSpecular } from '../nativeSpecular.js';
import type { FurnitureLayered, LayeredRole } from './layeredShader.js';
import {
	rockProjectionEditorCore,
	rockProjectionEditorFragmentSamplerDeclaration,
	rockProjectionEditorUniformDeclarations,
	rockProjectionEditorUniforms,
	validRockProjectionEditor,
} from './layeredRockProjectionEditorShader.js';
import { createRockProjectionCollectionTexture } from './rockProjectionCollectionTexture.js';
import {
	ROCK_PROJECTION_RAW_NORMAL,
	ROCK_PROJECTION_RAW_TANGENT,
} from './rockProjectionRawBasis.js';
import { nativeWorldFrameGLSL } from '../nativeWorldFrame.js';

const roles: LayeredRole[] = ['D', 'N', 'O', 'T', 'D1', 'N1', 'O1', 'B', 'C', 'M', 'D2', 'N2', 'O2'];

// These 6 roles are sampled exclusively at compiled-zero secondary UVs (material-constant,
// zero screen-space derivatives -> mip 0). Evaluating them on CPU at material creation
// eliminates all 6 vertex texture samplers so total active samplers (8 fragment + 3 Three
// built-ins = 11) stay strictly within WebGL2's 16-unit limit.
const VERTEX_ROLES = new Set<LayeredRole>(['D', 'D1', 'N', 'N1', 'O', 'O1']);

type RGBA = [number, number, number, number];

let sampleCanvasCtx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null | undefined;

function getSampleContext(): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null {
	if (sampleCanvasCtx !== undefined) return sampleCanvasCtx;

	if (typeof OffscreenCanvas !== 'undefined') {
		sampleCanvasCtx = new OffscreenCanvas(2, 2).getContext('2d', { willReadFrequently: true });
		return sampleCanvasCtx;
	}

	if (typeof document !== 'undefined') {
		const canvas = document.createElement('canvas');
		canvas.width = 2;
		canvas.height = 2;
		sampleCanvasCtx = canvas.getContext('2d', { willReadFrequently: true });
		return sampleCanvasCtx;
	}

	sampleCanvasCtx = null;
	return null;
}

function srgbToLinear(c: number): number {
	return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function blendTexels(c00: RGBA, c10: RGBA, c01: RGBA, c11: RGBA, wx: number, wy: number, srgb: boolean): RGBA {
	const out: RGBA = [0, 0, 0, 0];
	for (let i = 0; i < 4; i++) {
		let a = c00[i]!;
		let b = c10[i]!;
		let c = c01[i]!;
		let d = c11[i]!;
		if (srgb && i < 3) {
			a = srgbToLinear(a);
			b = srgbToLinear(b);
			c = srgbToLinear(c);
			d = srgbToLinear(d);
		}
		const top = a + (b - a) * wx;
		const bot = c + (d - c) * wx;
		out[i] = top + (bot - top) * wy;
	}
	return out;
}

function sampleConstantMip0(texture: Texture, u: number, v: number, srgb: boolean): RGBA | null {
	const image = texture.image as
		| { data?: ArrayBufferView; width?: number; height?: number; naturalWidth?: number; naturalHeight?: number }
		| undefined;
	if (!image) return null;

	const width = image.naturalWidth || image.width || 0;
	const height = image.naturalHeight || image.height || 0;
	if (!(width > 0 && height > 0)) return null;

	const fx = u * width - 0.5;
	const fy = (texture.flipY ? 1 - v : v) * height - 0.5;
	const i0 = Math.floor(fx);
	const j0 = Math.floor(fy);
	const wx = fx - i0;
	const wy = fy - j0;
	const x0 = ((i0 % width) + width) % width;
	const x1 = (x0 + 1) % width;
	const y0 = ((j0 % height) + height) % height;
	const y1 = (y0 + 1) % height;

	if (image.data && (image.data instanceof Uint8Array || image.data instanceof Uint8ClampedArray || image.data instanceof Float32Array)) {
		const data = image.data;
		const channels = data.length / (width * height);
		if (!Number.isInteger(channels) || channels < 1 || channels > 4) return null;

		const scale = data instanceof Float32Array ? 1 : 1 / 255;
		const read = (x: number, y: number): RGBA => {
			const base = (y * width + x) * channels;
			return [
				data[base]! * scale,
				channels > 1 ? data[base + 1]! * scale : 0,
				channels > 2 ? data[base + 2]! * scale : 0,
				channels > 3 ? data[base + 3]! * scale : 1,
			];
		};
		return blendTexels(read(x0, y0), read(x1, y0), read(x0, y1), read(x1, y1), wx, wy, srgb);
	}

	const ctx = getSampleContext();
	if (!ctx) return null;

	try {
		const source = image as CanvasImageSource;
		ctx.imageSmoothingEnabled = false;
		ctx.clearRect(0, 0, 2, 2);
		ctx.drawImage(source, x0, y0, 1, 1, 0, 0, 1, 1);
		ctx.drawImage(source, x1, y0, 1, 1, 1, 0, 1, 1);
		ctx.drawImage(source, x0, y1, 1, 1, 0, 1, 1, 1);
		ctx.drawImage(source, x1, y1, 1, 1, 1, 1, 1, 1);
		const pixels = ctx.getImageData(0, 0, 2, 2).data;
		const read = (idx: number): RGBA => [
			pixels[idx]! / 255,
			pixels[idx + 1]! / 255,
			pixels[idx + 2]! / 255,
			pixels[idx + 3]! / 255,
		];
		return blendTexels(read(0), read(4), read(8), read(12), wx, wy, srgb);
	} catch {
		return null;
	}
}

// Pack all custom varyings (worldPos+colorR, orient+handedness, rawN+O.r, rawT+O1.r,
// D.rgb+O.g, D1.rgb+O1.g, N.rg+N1.rg, uv0+O.b+O1.b) into 8 vec4 slots so total user
// varyings stay at 14 vectors (52 components), within WebGL2 / ES 3.0's 15-vector limit.
const packedVaryings = `
varying vec4 vLayerWorldPosColor;
varying vec4 vLayerOrientHand;
varying vec4 vProjectionRawNormOr;
varying vec4 vProjectionRawTanOr1;
varying vec4 vProjectionSampleD;
varying vec4 vProjectionSampleD1;
varying vec4 vProjectionSampleN01;
varying vec4 vProjectionUvOb;
${nativeWorldFrameGLSL}
`;

const editorUniformDeclarations = rockProjectionEditorUniformDeclarations
	.replace(/varying\s+vec3\s+vProjectionRawNormal;\s*/g, '')
	.replace(/varying\s+vec3\s+vProjectionRawTangent;\s*/g, '')
	.replace(/varying\s+float\s+vProjectionRawHandedness;\s*/g, '');

const topUniforms: Partial<Record<LayeredRole, string>> = {
	D2: 'rockTopD2',
	N2: 'rockTopN2',
	O2: 'rockTopO2',
};

const samplerName = (role: LayeredRole) => topUniforms[role] ?? `layered${role}`;

const helpers = `
vec3 layeredNormal;
float layeredRoughness;
float layeredMetal;
float layeredOcclusion;
vec3 layeredEmission;
vec3 layeredRG(vec4 value, float intensity, float zIntensity) {
  vec2 rg = value.rg * 2.0 - 1.0;
  return vec3(rg * intensity, sqrt(max(1.0 - dot(rg * zIntensity, rg * zIntensity), 0.0)));
}
vec3 layeredRNM(vec3 base, vec3 overlay) {
  vec3 t = base + vec3(0.0, 0.0, 1.0);
  vec3 u = overlay * vec3(-1.0, -1.0, 1.0);
  return t * dot(t, u) - u * t.z;
}
vec3 layeredSrgbDecode(vec3 value) {
  return mix(value / 12.92, pow(max((value + 0.055) / 1.055, vec3(0.0)), vec3(2.4)), step(vec3(0.04045), value));
}
`;

export function createRockProjectionEditorMaterial(
	config: FurnitureLayered,
	inputs: Partial<Record<LayeredRole, Texture | null>>,
	source: Material,
): MeshStandardMaterial {
	const editor = config.projection?.editor;
	if (!validRockProjectionEditor(editor)) throw new Error('[RockProjectionEditor] invalid editor contract');
	const maskDetailOnTop = editor.program?.psHash !== '43a34282f28e6d6dc9ba3a87f35ab8343e7d66e5';

	const collection = createRockProjectionCollectionTexture(editor.collection.payload);
	const owned: Partial<Record<LayeredRole, Texture>> = {};
	const resolvedConstants: Partial<Record<LayeredRole, RGBA>> = {};
	const uv01: [number, number] = [
		-0.5 * (editor.material[4]![2]! + editor.material[4]![3]!) + 0.5,
		-0.5 * (editor.material[5]![0]! + editor.material[5]![1]!) + 0.5,
	];
	const uv03: [number, number] = [
		-0.5 * (editor.material[6]![2]! + editor.material[6]![3]!) + 0.5,
		-0.5 * (editor.material[7]![0]! + editor.material[7]![1]!) + 0.5,
	];
	try {
		for (const role of roles) {
			const descriptor = config.textures[role];
			if (!descriptor) throw new Error(`[RockProjectionEditor] active role ${role} missing`);
			if (descriptor.constant) {
				resolvedConstants[role] = descriptor.constant as RGBA;
				continue;
			}

			const input = inputs[role];
			if (!input) throw new Error(`[RockProjectionEditor] source texture ${role} missing`);

			if (VERTEX_ROLES.has(role)) {
				const uv = role === 'D' || role === 'N' || role === 'O' ? uv01 : uv03;
				const sampled = sampleConstantMip0(input, uv[0], uv[1], Boolean(descriptor.srgb));
				if (sampled) {
					resolvedConstants[role] = sampled;
					continue;
				}
			}

			const mipmaps = descriptor.mipmaps ?? true;
			const texture = input.clone();
			texture.channel = 0;
			texture.colorSpace = descriptor.srgb ? SRGBColorSpace : NoColorSpace;
			texture.wrapS = texture.wrapT = RepeatWrapping;
			texture.minFilter = mipmaps ? LinearMipmapLinearFilter : LinearFilter;
			texture.magFilter = LinearFilter;
			texture.generateMipmaps = mipmaps;
			texture.needsUpdate = true;
			owned[role] = texture;
		}
	} catch (error) {
		collection.dispose();
		Object.values(owned).forEach((texture) => texture.dispose());
		throw error;
	}

	const material = new MeshStandardMaterial({
		color: new Color(1, 1, 1),
		map: null,
		normalMap: owned.M ?? owned.N ?? collection,
		aoMap: owned.C ?? owned.O ?? collection,
		roughness: 1,
		metalness: 1,
		vertexColors: false,
		transparent: false,
		opacity: 1,
		side: source.side,
		forceSinglePass: true,
	});
	material.name = source.name;
	material.userData = { ...source.userData, layered: config };
	material.depthTest = source.depthTest;
	material.colorWrite = source.colorWrite;
	material.toneMapped = source.toneMapped;
	material.visible = source.visible;

	let released = false;
	material.addEventListener('dispose', () => {
		if (released) return;

		released = true;
		collection.dispose();
		Object.values(owned).forEach((texture) => texture.dispose());
	});

	const sample = (role: LayeredRole, uv: string, bias?: string): string => {
		const descriptor = config.textures[role];
		if (!descriptor) throw new Error(`[RockProjectionEditor] undeclared consumer ${role}`);
		if (VERTEX_ROLES.has(role)) {
			switch (role) {
			case 'D':
				return 'vec4(vProjectionSampleD.xyz, 1.0)';
			case 'D1':
				return 'vec4(vProjectionSampleD1.xyz, 1.0)';
			case 'N':
				return 'vec4(vProjectionSampleN01.xy, 0.0, 1.0)';
			case 'N1':
				return 'vec4(vProjectionSampleN01.zw, 0.0, 1.0)';
			case 'O':
				return 'vec4(vProjectionRawNormOr.w, vProjectionSampleD.w, vProjectionUvOb.z, 1.0)';
			case 'O1':
				return 'vec4(vProjectionRawTanOr1.w, vProjectionSampleD1.w, vProjectionUvOb.w, 1.0)';
			}
		}
		if (descriptor.constant) return `layeredConst${role}`;

		return `texture2D(${samplerName(role)}, ${uv}${bias ? `, ${bias}` : ''})`;
	};

	const vertexSample = (role: LayeredRole, uv: string): string => {
		const descriptor = config.textures[role];
		if (!descriptor) throw new Error(`[RockProjectionEditor] undeclared consumer ${role}`);
		if (resolvedConstants[role]) return `layeredConst${role}`;

		return `textureLod(${samplerName(role)}, ${uv}, 0.0)`;
	};

	material.onBeforeCompile = (shader) => {
		Object.assign(shader.uniforms, rockProjectionEditorUniforms(editor));
		shader.uniforms.rockProjectionCollectionTexture = { value: collection };
		for (const role of roles) {
			const constant = resolvedConstants[role];
			if (constant) shader.uniforms[`layeredConst${role}`] = { value: new Vector4(...constant) };
			else if (owned[role]) shader.uniforms[samplerName(role)] = { value: owned[role] };
		}

		const declareRoles = (filter: (role: LayeredRole) => boolean) =>
			roles
				.filter(filter)
				.map((role) => {
					if (resolvedConstants[role]) return `uniform vec4 layeredConst${role};`;
					if (owned[role]) return `uniform sampler2D ${samplerName(role)};`;
					return '';
				})
				.filter(Boolean)
				.join('\n');

		const vertexDeclarations = declareRoles((role) => VERTEX_ROLES.has(role));
		const fragmentDeclarations = declareRoles((role) => !VERTEX_ROLES.has(role));

		shader.vertexShader = shader.vertexShader
			.replace(
				'#include <common>',
				`#include <common>\n${packedVaryings}\n${editorUniformDeclarations}\n${vertexDeclarations}\nattribute vec4 ueLayerColor;\nattribute vec3 ${ROCK_PROJECTION_RAW_NORMAL};\nattribute vec4 ${ROCK_PROJECTION_RAW_TANGENT};`,
			)
			.replace(
				'#include <project_vertex>',
				`#include <project_vertex>
mat4 projectionWorld = modelMatrix;
#ifdef USE_INSTANCING
projectionWorld = projectionWorld * instanceMatrix;
#endif
#ifdef USE_BATCHING
projectionWorld = projectionWorld * batchingMatrix;
#endif
mat3 projectionLinear = mat3(projectionWorld);
mat3 projectionCofactor = mat3(
  cross(projectionLinear[1], projectionLinear[2]),
  cross(projectionLinear[2], projectionLinear[0]),
  cross(projectionLinear[0], projectionLinear[1])
);
float projectionDet = dot(projectionCofactor[0], projectionLinear[0]);
float vLayerWorldParity = projectionDet < 0.0 ? -1.0 : 1.0;
vec3 projectionRawN = projectionCofactor * ${ROCK_PROJECTION_RAW_NORMAL} * vLayerWorldParity;
float projectionRawNLen = length(projectionRawN);
vec3 projectionWorldN = projectionRawNLen > 1e-12
  ? projectionRawN * (length(${ROCK_PROJECTION_RAW_NORMAL}) / projectionRawNLen)
  : vec3(0.0, 0.0, 1.0);
vec3 projectionRawT = projectionLinear * ${ROCK_PROJECTION_RAW_TANGENT}.xyz;
float projectionRawTLen = length(projectionRawT);
vec3 projectionWorldT = projectionRawTLen > 1e-12
  ? projectionRawT * (length(${ROCK_PROJECTION_RAW_TANGENT}.xyz) / projectionRawTLen)
  : vec3(1.0, 0.0, 0.0);
vec3 projectionZ = furnitureNativeWorld(projectionWorld[2].xyz);
float projectionZLen = length(projectionZ);
vec3 projectionOrient = projectionZLen > 1e-12 ? projectionZ / projectionZLen : vec3(0.0, 0.0, 1.0);
vec2 projectionVsPoint01 = -vec2(0.5);
vec2 projectionVsUV01 = vec2(dot(projectionVsPoint01, rockProjectionMaterial[4].zw), dot(projectionVsPoint01, rockProjectionMaterial[5].xy)) + vec2(0.5);
vec2 projectionVsPoint03 = -vec2(0.5);
vec2 projectionVsUV03 = vec2(dot(projectionVsPoint03, rockProjectionMaterial[6].zw), dot(projectionVsPoint03, rockProjectionMaterial[7].xy)) + vec2(0.5);
vec4 projectionSampleD = ${vertexSample('D', 'projectionVsUV01')};
vec4 projectionSampleD1 = ${vertexSample('D1', 'projectionVsUV03')};
vec4 projectionSampleN = ${vertexSample('N', 'projectionVsUV01')};
vec4 projectionSampleN1 = ${vertexSample('N1', 'projectionVsUV03')};
vec4 projectionSampleO = ${vertexSample('O', 'projectionVsUV01')};
vec4 projectionSampleO1 = ${vertexSample('O1', 'projectionVsUV03')};
vLayerWorldPosColor = vec4(furnitureNativeWorld((projectionWorld * vec4(transformed, 1.0)).xyz), ueLayerColor.r);
vLayerOrientHand = vec4(projectionOrient, vLayerWorldParity * ${ROCK_PROJECTION_RAW_TANGENT}.w);
vProjectionRawNormOr = vec4(furnitureNativeWorld(projectionWorldN), projectionSampleO.r);
vProjectionRawTanOr1 = vec4(furnitureNativeWorld(projectionWorldT), projectionSampleO1.r);
vProjectionSampleD = vec4(projectionSampleD.rgb, projectionSampleO.g);
vProjectionSampleD1 = vec4(projectionSampleD1.rgb, projectionSampleO1.g);
vProjectionSampleN01 = vec4(projectionSampleN.rg, projectionSampleN1.rg);
vProjectionUvOb = vec4(uv, projectionSampleO.b, projectionSampleO1.b);`,
			);
		shader.fragmentShader = shader.fragmentShader
			.replace(
				'#include <common>',
				`#include <common>\n${packedVaryings}\n${editorUniformDeclarations}\n${rockProjectionEditorFragmentSamplerDeclaration}\n${fragmentDeclarations}\n${helpers}`,
			)
			.replace(
				'#include <map_fragment>',
				`float layeredSpecularValue = 0.5;
vec3 vLayerWorldPosition = vLayerWorldPosColor.xyz;
vec4 vLayerColor = vec4(vLayerWorldPosColor.w, 0.0, 0.0, 1.0);
vec3 vLayerObjectOrientation = vLayerOrientHand.xyz;
float vProjectionRawHandedness = vLayerOrientHand.w;
vec3 vProjectionRawNormal = vProjectionRawNormOr.xyz;
vec3 vProjectionRawTangent = vProjectionRawTanOr1.xyz;
vec2 vLayerUv0 = vProjectionUvOb.xy;
${rockProjectionEditorCore(sample, maskDetailOnTop)}
diffuseColor.a = 1.0;`,
			)
			.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = layeredRoughness;')
			.replace('#include <metalnessmap_fragment>', 'float metalnessFactor = layeredMetal;')
			.replace(
				'#include <normal_fragment_maps>',
				ShaderChunk.normal_fragment_maps.replace(
					'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
					'vec3 mapN = layeredNormal; mapN.y = -mapN.y;',
				),
			)
			.replace(
				'#include <aomap_fragment>',
				ShaderChunk.aomap_fragment.replace('texture2D( aoMap, vAoMapUv ).r', 'layeredOcclusion'),
			)
			.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = layeredEmission;')
			.replace(
				'#include <lights_physical_fragment>',
				nativeSpecular('layeredSpecularValue'),
			);
	};

	const samplingKey = roles.map((role) => (resolvedConstants[role] ? 'c' : 't')).join('');
	material.customProgramCacheKey = () => `furniture_rock_projection_editor_v8_${maskDetailOnTop ? '1' : '0'}_${samplingKey}`;
	return material;
}
