import {
	ClampToEdgeWrapping,
	LinearFilter,
	LinearMipmapLinearFilter,
	MeshBasicMaterial,
	NoColorSpace,
	RepeatWrapping,
	SRGBColorSpace,
	Vector3,
	Vector4,
	type Texture,
} from 'three';
import { getEditorMaterialPreviewContext } from '../jewel/characterJewelPreview.js';
import { nativeWorldFrameGLSL } from '../nativeWorldFrame.js';

type Vec3 = [number, number, number];
type Vec4 = [number, number, number, number];
const roles = { D: 'Gem_T_D', N: 'Gem_T_Normal', O: 'Gem_CausticTex', S: 'Gem_T_HDR' } as const;
type Role = keyof typeof roles;

export interface FurnitureEffectDiamond {
	textures: Record<Role, { parameter: string; sRGB: boolean; mipmaps: boolean; rgbScale: number }>;
	tint: Vec3;
	specular: Vec3;
	caustic: Vec4;
	reflection: Vec3;
	fresnel?: { base: Vec3; edge: Vec3; range: number };
}

export function readFurnitureEffectDiamond(value: unknown): FurnitureEffectDiamond | null {
	if (!value || typeof value !== 'object') return null;
	const p = value as FurnitureEffectDiamond;
	if (![p.tint, p.specular, p.reflection, p.caustic].every((v, i) => Array.isArray(v) && v.length === (i === 3 ? 4 : 3) && v.every(Number.isFinite))) return null;
	if (p.reflection[0] < 0 || p.reflection[1] <= 0 || p.reflection[2] < 0) return null;
	const f = p.fresnel;
	if (f !== undefined && (!f || ![f.base, f.edge].every((v) => Array.isArray(v) && v.length === 3 &&
		v.every((n) => Number.isFinite(n) && n >= 0)) || !Number.isFinite(f.range) || f.range <= 0)) return null;
	for (const [role, parameter] of Object.entries(roles)) {
		const texture = p.textures?.[role as Role];
		if (!texture || texture.parameter !== parameter || typeof texture.sRGB !== 'boolean' ||
			typeof texture.mipmaps !== 'boolean' || !Number.isFinite(texture.rgbScale) || texture.rgbScale < 1 ||
			((role === 'N' || role === 'S') && texture.sRGB)) return null;
	}
	return p;
}

const varyings = 'varying vec2 vDiamondUv; varying vec3 vDiamondView, vDiamondNormal;';
const colorCore = (fresnel: boolean) => /* glsl */ `
{
vec4 paint = texture2D(map, vDiamondUv);
vec3 n = normalize(vDiamondNormal);
vec3 view = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vDiamondView);
vec3 dx = dFdx(-vDiamondView), dy = dFdy(-vDiamondView);
vec2 ux = dFdx(vDiamondUv), uy = dFdy(vDiamondUv);
vec3 t = cross(dy,n)*ux.x + cross(n,dx)*uy.x, b = cross(dy,n)*ux.y + cross(n,dx)*uy.y;
vec2 rg = texture2D(diamondN, vDiamondUv * diamondCaustic.x).rg * 2.0 - 1.0;
vec3 mapped = normalize(t * rg.x / max(length(t),0.00001) - b * rg.y / max(length(b),0.00001) +
	n * sqrt(max(0.0,1.0-dot(rg,rg))));
vec3 ray = normalize(-(view + mapped * diamondCaustic.y));
ray = normalize(furnitureNativeWorld(transpose(mat3(viewMatrix)) * ray));
vec2 reflectionUv = vec2(fract(atan(-ray.x,-ray.z)/6.28318530718), 1.0-acos(clamp(ray.y,-1.0,1.0))/3.14159265359);
float env = texture2D(diamondS,reflectionUv).r * diamondScale;
env = env > 0.0 ? pow(env,diamondReflection.x) : 0.0;
vec3 caustic = texture2D(diamondO,(vDiamondUv + rg * diamondCaustic.y) * diamondCaustic.z).rgb * diamondCaustic.w;
float specAngle = 1.0 - clamp(abs(dot(diamondLightDir, reflect(-view,mapped))),0.0,1.0);
float gloss = 1.0 + (diamondReflection.y - 1.0) * specAngle * specAngle;
float spec = diamondReflection.y / (3.14 * gloss * gloss);
vec3 light = max(vec3(0.12), diamondLightColor);
light = max(vec3(0.35), mix(light,vec3(dot(light,vec3(0.3,0.59,0.11))),0.6));
diffuseColor.rgb = (paint.rgb * diamondTint * env + diamondSpecular * spec + caustic * max(0.0,dot(mapped,view))) *
	light * max(1.0,diamondReflection.z);
${fresnel ? 'diffuseColor.rgb += diamondRimBase + diamondRimEdge * pow(max(0.0001, 1.0 - clamp(dot(n, view), 0.0, 1.0)), diamondRimRange);' : ''}
diffuseColor.a *= paint.a;
}`;

export function createEffectDiamondMaterial(p: FurnitureEffectDiamond, inputs: Partial<Record<string, Texture | null>>): MeshBasicMaterial {
	const sampling = {} as Record<Role, Texture>;
	for (const role of Object.keys(roles) as Role[]) {
		const source = inputs[role];
		if (!source) throw new Error(`Masked diamond requires ${role}`);
		const { sRGB, mipmaps } = p.textures[role];
		const texture = source.clone();
		texture.colorSpace = sRGB ? SRGBColorSpace : NoColorSpace;
		texture.wrapS = RepeatWrapping;
		texture.wrapT = role === 'S' ? ClampToEdgeWrapping : RepeatWrapping;
		texture.magFilter = LinearFilter;
		texture.minFilter = mipmaps ? LinearMipmapLinearFilter : LinearFilter;
		texture.generateMipmaps = mipmaps;
		if (role === 'S') texture.flipY = false;
		texture.needsUpdate = true;
		sampling[role] = texture;
	}
	const material = new MeshBasicMaterial({ map: sampling.D, alphaTest: 0.3333 });
	const lightDir = new Vector3(), lightColor = new Vector3();
	material.onBeforeRender = (renderer, scene, camera) => {
		const lighting = getEditorMaterialPreviewContext(renderer, scene).lighting();
		lightDir.fromArray(lighting.primaryDirection).transformDirection(camera.matrixWorldInverse);
		lightColor.fromArray(lighting.primaryColor);
	};
	material.addEventListener('dispose', () => Object.values(sampling).forEach((texture) => texture.dispose()));
	const rim = p.fresnel;
	material.customProgramCacheKey = () => `furniture-masked-diamond-static-v2:${!!rim}`;
	material.onBeforeCompile = (shader) => {
		shader.uniforms.diamondN = { value: sampling.N };
		shader.uniforms.diamondO = { value: sampling.O };
		shader.uniforms.diamondS = { value: sampling.S };
		shader.uniforms.diamondTint = { value: new Vector3(...p.tint) };
		shader.uniforms.diamondSpecular = { value: new Vector3(...p.specular) };
		shader.uniforms.diamondCaustic = { value: new Vector4(...p.caustic) };
		shader.uniforms.diamondReflection = { value: new Vector3(...p.reflection) };
		shader.uniforms.diamondScale = { value: p.textures.S.rgbScale };
		shader.uniforms.diamondLightDir = { value: lightDir };
		shader.uniforms.diamondLightColor = { value: lightColor };
		if (rim) {
			shader.uniforms.diamondRimBase = { value: new Vector3(...rim.base) };
			shader.uniforms.diamondRimEdge = { value: new Vector3(...rim.edge) };
			shader.uniforms.diamondRimRange = { value: rim.range };
		}
		shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${varyings}`)
			.replace('#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )', '#if 1')
			.replace('#include <project_vertex>', '#include <project_vertex>\nvDiamondUv=uv; vDiamondView=-mvPosition.xyz; vDiamondNormal=transformedNormal;');
		shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
${varyings}
${nativeWorldFrameGLSL}
uniform sampler2D diamondN, diamondO, diamondS;
uniform vec3 diamondTint, diamondSpecular, diamondReflection, diamondLightDir, diamondLightColor;
uniform vec4 diamondCaustic;
uniform float diamondScale;
${rim ? 'uniform vec3 diamondRimBase, diamondRimEdge;\nuniform float diamondRimRange;' : ''}
`).replace('#include <map_fragment>', colorCore(!!rim));
	};
	return material;
}
