import { describe, expect, it } from 'vitest';
import { DataArrayTexture, MeshStandardMaterial, ShaderLib, Texture, UniformsUtils } from 'three';
import { createEditorMaterialPreview, readEditorMaterialPreview, type EditorMaterialPreview } from '../src/materials/editorMaterialPreview.js';
import { installPaperMaterial } from '../src/furniture/paperMaterial.js';

const preview = (): EditorMaterialPreview => ({
	family: 'editor-material-1', version: 1, color: [1, 1, 1], opacity: 2, roughness: 0.65,
	alpha: [{ role: 'D', channel: 'a' }], vertexColor: 'none',
	sampling: { D: { srgb: true, uv: 0, transform: [1, 1, 0, 0] } },
});

function compile(material: MeshStandardMaterial) {
	const shader = { vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader,
		uniforms: UniformsUtils.clone(ShaderLib.standard.uniforms) };
	material.onBeforeCompile(shader, null as never);
	return shader;
}

describe('mobile static preview', () => {
	it.each(['raw', 'raw-mod25'])('uses %s for both color and explicit alpha array samples', (recipe) => {
		const texture = new DataArrayTexture(new Uint8Array(4 * 2), 1, 1, 2);
		texture.userData.paperLayer = recipe;
		const source = new MeshStandardMaterial({ alphaTest: 0.3333 });
		source.userData.textureInputs = { D: { paperLayer: recipe } };
		const material = createEditorMaterialPreview(preview(), { D: texture }, source) as MeshStandardMaterial;
		try {
			installPaperMaterial(material);
			const shader = compile(material);
			expect(shader.fragmentShader).toContain('uniform highp sampler2DArray map;');
			expect(shader.fragmentShader).toContain('uniform highp sampler2DArray editorAlphaD;');
			expect(shader.fragmentShader).toContain('diffuseColor.a=opacity*texture(editorAlphaD,');
			expect(shader.fragmentShader.includes('nuanPaperCustomData % 25u')).toBe(recipe === 'raw-mod25');
			expect(material.opacity).toBe(2);
			expect(material.alphaTest).toBe(0.3333);
		} finally {
			material.dispose(); source.dispose(); texture.dispose();
		}
	});

	it('binds Paper data for a 2D gradient atlas without any array texture', () => {
		const data = preview();
		data.gradient = { grid: [5, 5], params: [0.25, 2, 0, 0] };
		data.specular = 0;
		data.sampling.O = { srgb: false, uv: 0, transform: [1, 1, 0, 0] };
		data.sampling.T = { srgb: true, uv: 0, transform: [1, 1, 0, 0] };
		const textures = { D: new Texture(), O: new Texture(), T: new Texture() };
		const source = new MeshStandardMaterial();
		const material = createEditorMaterialPreview(data, textures, source) as MeshStandardMaterial;
		try {
			installPaperMaterial(material);
			const shader = compile(material);
			expect(shader.uniforms.nuanCustomData).toBeDefined();
			expect(shader.uniforms.editorSpecular!.value).toBe(0);
			expect(shader.fragmentShader).toContain('material.specularColor *= editorSpecular;');
			expect(shader.fragmentShader).not.toMatch(/\bfoliageRaw\b/);
			expect(shader.fragmentShader).toContain('mod(float(nuanPaperCustomData),editorColumns)');
			expect(shader.vertexShader).toContain('mix(uv2.y,uv3.y,editorGradientParams.x)');
			expect(shader.uniforms.editorGradientParams!.value.x).toBe(0.25);
			expect(shader.fragmentShader).toContain('uniform sampler2D editorGradientMap, editorGradientMask;');
		} finally {
			material.dispose(); source.dispose(); Object.values(textures).forEach(texture => texture.dispose());
		}
	});

	it('rejects undeclared arrays and incomplete gradient inputs', () => {
		const source = new MeshStandardMaterial();
		const texture = new DataArrayTexture();
		try {
			expect(() => createEditorMaterialPreview(preview(), { D: texture }, source)).toThrow('declared Paper array');
			expect(readEditorMaterialPreview({ ...preview(), gradient: { grid: [0, 5], params: [0, 1, 0, 0] } })).toBeNull();
		} finally {
			source.dispose(); texture.dispose();
		}
	});

	it('clamps UNORM8 albedo and uses diffuse-lit matte shading for paper fur and density clouds', () => {
		const furSource = new MeshStandardMaterial();
		furSource.userData.render = { unlit: false, blend: 'masked' };
		const furPreview: EditorMaterialPreview = {
			...preview(),
			color: [3, 3, 3],
			alpha: [],
			opacity: 1,
		};
		const furTex = new Texture();
		const furMat = createEditorMaterialPreview(furPreview, { D: furTex }, furSource) as MeshStandardMaterial;

		const cloudSource = new MeshStandardMaterial();
		cloudSource.userData.render = { unlit: true, blend: 'alpha-composite' };
		const cloudPreview: EditorMaterialPreview = {
			...preview(),
			alpha: [],
			sampling: {},
			opacity: 1,
		};
		const cloudMat = createEditorMaterialPreview(cloudPreview, {}, cloudSource) as MeshStandardMaterial;

		try {
			expect(furMat).toBeInstanceOf(MeshStandardMaterial);
			expect(furMat.roughness).toBe(0.88);
			expect(furMat.color.toArray()).toEqual([1, 1, 1]);
			const furShader = compile(furMat);
			expect(furShader.uniforms.editorSpecular!.value).toBe(0.25);
			expect(furShader.fragmentShader).toContain('float editorFurShoulder = 1.0 / (1.0 + 0.55 * max(editorFurLuma - 0.35, 0.0));');
			expect(furShader.fragmentShader).toContain('diffuseColor.rgb = clamp(editorFurBase * (editorFurCore * editorFurShoulder), 0.0, 1.0);');

			expect(cloudMat).toBeInstanceOf(MeshStandardMaterial);
			expect(cloudMat.roughness).toBe(0.95);
			expect(cloudMat.opacity).toBeCloseTo(0.65);
			const cloudShader = compile(cloudMat);
			expect(cloudShader.uniforms.editorSpecular!.value).toBe(0);
			expect(cloudShader.fragmentShader).toContain('float editorCloudCore = mix(0.24, 0.35, pow(1.0 - editorCloudNV, 1.8));');
			expect(cloudShader.fragmentShader).toContain('diffuseColor.rgb = clamp(pow(max(editorCloudBase, vec3(0.0001)), vec3(1.32)) * editorCloudCore, 0.0, 1.0);');
			expect(cloudMat.customProgramCacheKey()).toContain('editor-material-6:');

			const fallbackSource = new MeshStandardMaterial();
			fallbackSource.userData.render = { unlit: false, blend: 'masked' };
			const fallbackMat = createEditorMaterialPreview(preview(), { D: furTex }, fallbackSource) as MeshStandardMaterial;
			try {
				const fallbackShader = compile(fallbackMat);
				expect(fallbackShader.uniforms.editorSpecular!.value).toBe(0.35);
				expect(fallbackShader.fragmentShader).toContain('diffuseColor.rgb = editorBase * mix(0.45, 1.0, smoothstep(0.0, 0.14, editorBaseLuma));');
			} finally {
				fallbackMat.dispose();
				fallbackSource.dispose();
			}
		} finally {
			furMat.dispose();
			cloudMat.dispose();
			furSource.dispose();
			cloudSource.dispose();
			furTex.dispose();
		}
	});
});
