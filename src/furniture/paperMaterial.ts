import { ShaderChunk, Texture, Vector2, type Material, type IUniform } from 'three';
import { CustomDataBuffer, paperCustomDataVertex, paperCustomDataFragment } from './customData.js';
import { readFurnitureSurface } from '../materials/surface/surfaceShader.js';
import { readFurnitureSurfaceExtra } from '../materials/surface/surfaceExtraShader.js';
import { invalidateMaterialBindings, materialDependencies } from '../runtime/materialPreparation.js';

type Shader = Parameters<Material['onBeforeCompile']>[0];

const owners = new WeakMap<Material, { texture: IUniform; stride: IUniform; tintDyeParams: IUniform }>();

function expand(source: string): string {
	return source.replace(/#include <([\w]+)>/g, (_, name: keyof typeof ShaderChunk) => {
		const chunk = ShaderChunk[name];
		if (chunk === undefined) throw new Error(`Unknown Three shader chunk: ${name}`);

		return expand(chunk);
	});
}

/** Rewrites only a declared array consumer, after family hooks and Three chunks. */
export function arraySampler(source: string, name: string, layer: string): string {
	source = source.replace(/uniform\s+(?:(?:highp|mediump|lowp)\s+)?sampler2D\s+([^;]+);/g,
		(declaration, list: string) => {
			const names = list.split(',').map((value) => value.trim());
			if (!names.includes(name)) return declaration;

			const remaining = names.filter((value) => value !== name);
			return `uniform highp sampler2DArray ${name};\n` +
				(remaining.length ? `uniform sampler2D ${remaining.join(',')};` : '');
		});

	const call = new RegExp(`\\b(texture2D|texture|textureLod|textureGrad)\\s*\\(\\s*${name}\\s*,`, 'g');
	let result = '';
	let start = 0;
	for (let match = call.exec(source); match; match = call.exec(source)) {
		let end = call.lastIndex;
		let depth = 0;
		for (; end < source.length; end++) {
			const character = source[end];
			if (character === '(') depth++;
			if (character === ')') {
				if (depth === 0) break;
				depth--;
			}

			if (character === ',' && depth === 0) break;
		}

		if (end === source.length) throw new Error(`Unterminated array sample: ${name}`);

		const operation = match[1] === 'texture2D' ? 'texture' : match[1];
		result += source.slice(start, match.index) +
			`${operation}(${name}, vec3(${source.slice(call.lastIndex, end)}, ${layer})`;
		start = end;
		call.lastIndex = end;
	}

	return result + source.slice(start);
}

function rawConsumers(source: string): string {
	for (const name of ['homeRaw', 'foliageRaw']) {
		source = source.replace(new RegExp(`uniform\\s+float\\s+${name}\\s*;`, 'g'), '')
			.replace(new RegExp(`\\b${name}\\b`, 'g'), 'float(nuanPaperCustomData)');
	}

	return source.replace(/foliageCycleParams\.w/g, 'float(nuanPaperCustomData)')
		.replace(/uniform\s+float\s+(?:surfaceAtlasRaw|scenePaletteRaw)\s*;/g, '')
		.replace(/\b(?:surfaceAtlasRaw|scenePaletteRaw)\b/g, 'float(nuanPaperCustomData & 255u)');
}

export function installPaperMaterial(material: Material): void {
	if (owners.has(material)) return;

	const inputs = material.userData.textureInputs as Record<string, { paperLayer?: string }> | undefined;
	const surface = readFurnitureSurfaceExtra(material.userData.surfaceExtra)?.core ??
		readFurnitureSurface(material.userData.surface);
	const scenePalette = !!material.userData.scene?.relief?.paletteWidth;
	const standard = material as Material & { map?: Texture | null; alphaMap?: Texture | null };
	const hasPaperTexture = Boolean(standard.map?.userData?.paperLayer || standard.alphaMap?.userData?.paperLayer);
	if (!hasPaperTexture && !Object.values(inputs ?? {}).some((input) => input.paperLayer) &&
			!surface?.homeUv && !surface?.diffuseAtlas && !scenePalette &&
			!material.userData.foliage?.home && !material.userData.editorPreview?.gradient) return;

	const tint = surface?.tintDyeParams;
	const uniforms = {
		texture: { value: null },
		stride: { value: 0 },
		tintDyeParams: { value: new Vector2(tint?.[0] ?? 0, tint?.[1] ?? 0) },
	};
	owners.set(material, uniforms);

	const compile = material.onBeforeCompile;
	const key = material.customProgramCacheKey();
	material.onBeforeCompile = function (shader: Shader, renderer) {
		compile.call(this, shader, renderer);
		shader.uniforms.nuanCustomData = uniforms.texture;
		shader.uniforms.nuanCustomDataStride = uniforms.stride;
		shader.uniforms.nuanTintDyeParams = uniforms.tintDyeParams;
		shader.vertexShader = paperCustomDataVertex + '\n' + rawConsumers(expand(shader.vertexShader))
			.replace(/void\s+main\s*\(\s*\)\s*\{/, `$&
nuanPaperCustomData = nuanReadPaperCustomData();
nuanPaperCustomDataBytes = nuanEncodePaperCustomData(nuanPaperCustomData);`);

		let fragment = rawConsumers(expand(shader.fragmentShader))
			.replace(/void\s+main\s*\(\s*\)\s*\{/, '$&\nnuanPaperCustomData = nuanDecodePaperCustomData(nuanPaperCustomDataBytes);');
		for (const [name, uniform] of Object.entries(shader.uniforms)) {
			// Standard uniforms are populated by Three after onBeforeCompile.
			const value = uniform.value instanceof Texture ? uniform.value :
				(material as unknown as Record<string, unknown>)[name];
			if (!(value instanceof Texture)) continue;
			const recipe = value.userData.paperLayer;
			if (!recipe) continue;
			let layer: string;
			switch (recipe) {
			case 'raw': layer = 'float(nuanPaperCustomData)';
				break;
			case 'raw-mod25': layer = 'float(nuanPaperCustomData % 25u)';
				break;
			case 'raw-div25': layer = 'float(nuanPaperCustomData / 25u)';
				break;
			case 'hbc-decimal': {
				if (!surface?.tintDyeParams) throw new Error('HBC array requires native tintDyeParams');

				layer = `nuanHBCLayer(nuanTintDyeParams, textureSize(${name}, 0).z)`;
				break;
			}
			default: throw new Error(`Unsupported PaperCustomData recipe: ${recipe}`);
			}

			fragment = arraySampler(fragment, name, `clamp(${layer}, 0.0, float(textureSize(${name}, 0).z - 1))`);
		}

		shader.fragmentShader = paperCustomDataFragment + '\n' + fragment;
	};

	let layers = Object.entries(inputs ?? {})
		.filter(([, input]) => input.paperLayer)
		.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
		.map(([role, input]) => `${role}=${input.paperLayer}`)
		.join(',');
	if (!layers && hasPaperTexture) {
		const parts: string[] = [];
		if (standard.map?.userData?.paperLayer) parts.push(`map=${standard.map.userData.paperLayer}`);
		if (standard.alphaMap?.userData?.paperLayer) parts.push(`alphaMap=${standard.alphaMap.userData.paperLayer}`);
		layers = parts.join(',');
	}
	const flags =
		(surface?.homeUv ? 1 : 0) |
		(surface?.diffuseAtlas ? 2 : 0) |
		(material.userData.foliage?.home ? 4 : 0) |
		(scenePalette ? 8 : 0);
	const programKey = `${key}:paper3:${layers}:${flags}`;
	material.customProgramCacheKey = () => programKey;
	material.needsUpdate = true;
}

export function bindPaperMaterial(material: Material, buffer: CustomDataBuffer): void {
	for (const dependency of materialDependencies(material)) bindPaperMaterial(dependency, buffer);

	installPaperMaterial(material);

	const owner = owners.get(material);
	if (!owner) return;

	if (owner.texture.value !== buffer.texture) {
		owner.texture.value = buffer.texture;
		invalidateMaterialBindings(material);
	}
	owner.stride.value = buffer.stride;
}
