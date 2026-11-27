import {
	ClampToEdgeWrapping,
	LinearFilter,
	LinearMipmapLinearFilter,
	MeshStandardMaterial,
	MirroredRepeatWrapping,
	NearestFilter,
	NoColorSpace,
	RepeatWrapping,
	SRGBColorSpace,
	Vector3,
	type Texture,
} from 'three';
import { getEditorMaterialPreviewContext } from '../jewel/characterJewelPreview.js';

type Vec2 = [number, number];
type Vec3 = [number, number, number];
type Vec4 = [number, number, number, number];
type NeonTexture = { srgb: boolean; mipmaps: boolean; filter: string; addressX: string; addressY: string };

export interface FurnitureEffectNeon {
	textures: Record<string, NeonTexture>;
	tint: Vec3;
	emission: number;
	roughness: number;
	lineUv: Vec4;
	lineGrid: Vec4;
	lineTint: Vec3;
	line: Vec4;
	lcd?: { idUv: Vec4; cellTint: Vec3; cell: Vec4; sweepTint: Vec3; sweep: Vec4; display: Vec4; depth: Vec3; panel?: Vec4 };
	wrap?: {
		center: Vec3; axis: number; rim: [Vec3, Vec3, Vec3]; stops: Vec4; rimShape: Vec2; outline: Vec3; edgeColor: Vec3;
		glint?: { color: [Vec3, Vec3]; tiling: number; weight: Vec3 };
	};
}

function finiteVector(value: unknown, size: number): boolean {
	return Array.isArray(value) && value.length === size && value.every(Number.isFinite);
}

function neonRoles(p: FurnitureEffectNeon): string[] {
	return p.wrap?.glint ? ['D', 'O', 'T', 'D1'] : ['D', 'O', 'T'];
}

export function readFurnitureEffectNeon(value: unknown): FurnitureEffectNeon | null {
	if (!value || typeof value !== 'object') return null;
	const p = value as FurnitureEffectNeon;
	if (!!p.lcd === !!p.wrap || !finiteVector(p.tint, 3) || !finiteVector(p.lineUv, 4) || !finiteVector(p.lineGrid, 4) ||
		!finiteVector(p.lineTint, 3) || !finiteVector(p.line, 4) || !Number.isFinite(p.emission) ||
		!Number.isFinite(p.roughness) || p.roughness < 0 || p.roughness > 1) return null;

	const lcd = p.lcd;
	if (lcd && (!finiteVector(lcd.idUv, 4) || !finiteVector(lcd.cellTint, 3) || !finiteVector(lcd.cell, 4) ||
		!finiteVector(lcd.sweepTint, 3) || !finiteVector(lcd.sweep, 4) || !finiteVector(lcd.display, 4) || !finiteVector(lcd.depth, 3) ||
		(lcd.panel !== undefined && !finiteVector(lcd.panel, 4)))) return null;

	const wrap = p.wrap;
	if (wrap && (wrap.axis !== 2 || !finiteVector(wrap.center, 3) || !finiteVector(wrap.stops, 4) ||
		!finiteVector(wrap.rimShape, 2) || !finiteVector(wrap.outline, 3) || !finiteVector(wrap.edgeColor, 3) ||
		!Array.isArray(wrap.rim) || wrap.rim.length !== 3 || !wrap.rim.every((v) => finiteVector(v, 3)))) return null;
	const glint = wrap?.glint;
	if (glint && (!Array.isArray(glint.color) || glint.color.length !== 2 || !glint.color.every((v) => finiteVector(v, 3)) ||
		!Number.isFinite(glint.tiling) || !finiteVector(glint.weight, 3))) return null;

	for (const role of neonRoles(p)) {
		const texture = p.textures?.[role];
		if (!texture || typeof texture.srgb !== 'boolean' || typeof texture.mipmaps !== 'boolean' ||
			!['TF_Default', 'TF_Nearest', 'TF_Bilinear', 'TF_Trilinear'].includes(texture.filter) ||
			![texture.addressX, texture.addressY].every((mode) => ['TA_Wrap', 'TA_Clamp', 'TA_Mirror'].includes(mode))) return null;
	}
	return p;
}

const lcdSampling = /* glsl */ `
vec4 neonIDs(vec2 idUv) {
	ivec2 size = textureSize(neonT, 0);
	return texelFetch(neonT, min(ivec2(fract(idUv) * vec2(size)), size - 1), 0);
}
vec4 neonPanelBounds(vec2 uv) {
	vec2 scale = neonIdUv.xy;
	vec4 unbounded = vec4(-100000.0, -100000.0, 100000.0, 100000.0);
	if (any(lessThan(abs(scale), vec2(0.000001)))) return unbounded;
	vec2 idUv = uv * scale + neonIdUv.zw;
	int code = int(round(neonIDs(idUv).b * 255.0));
	if (code < 24 || code > 216 || code % 24 != 0) return unbounded;
	int cell = code / 24 - 1;
	vec2 lo = cell == 8 ? vec2(0.5, 0.0) : vec2(cell % 2, cell / 2) * 0.25;
	vec2 hi = cell == 8 ? vec2(1.0) : lo + 0.25;
	vec2 inset = min((hi - lo) * 0.49, neonPanel.xy);
	vec2 tile = floor(idUv) - neonIdUv.zw;
	vec2 a = (tile + lo + inset) / scale;
	vec2 b = (tile + hi - inset) / scale;
	return vec4(min(a,b), max(a,b));
}
vec2 neonParallax(vec3 view, vec3 normal, float facing) {
	vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
	vec2 ux = dFdx(vNeonUv), uy = dFdy(vNeonUv);
	float handedness = sign(ux.x * uy.y - ux.y * uy.x);
	vec3 tangent = (dx * uy.y - dy * ux.y) * handedness;
	vec3 bitangent = (dy * ux.x - dx * uy.x) * handedness;
	tangent -= normal * dot(normal, tangent);
	vec3 t = tangent / max(length(tangent), 0.000001);
	vec3 b = cross(normal, t) * sign(dot(cross(normal, t), bitangent));
	return clamp(vec2(dot(t, view), dot(b, view)) / max(facing, 0.15), vec2(-4.0), vec2(4.0));
}
float neonCellRandom(uint id) {
	uint h = id * 0x2c9277b5u + 0x3c6ef35fu;
	h = (h ^ (h >> 16)) * 0x85ebca77u;
	h = (h ^ (h >> 13)) * 0xc2b2ae3du;
	return float((h ^ (h >> 16)) >> 8) / 16777216.0;
}
`;

const lcdCore = /* glsl */ `
vec2 shift = neonParallax(view, n, facing);
vec4 bounds = neonPanelBounds(vNeonUv);
vec2 baseUv = clamp(vNeonUv - shift * clamp(neonPanel.z, -0.06, 0.06), bounds.xy, bounds.zw);
vec2 frontUv = clamp(baseUv + shift * clamp(neonDepth.y, 0.0, 0.06), bounds.xy, bounds.zw);
float graphicDepth = clamp(neonDepth.x, -0.25, 0.25);
vec2 graphicUv = clamp(frontUv - shift * graphicDepth, bounds.xy, bounds.zw);
vec3 graphic = texture2D(neonD, graphicUv).rgb * neonTint;
vec2 lineUv = clamp(frontUv - shift * clamp(neonLine.z, -0.25, 0.25), bounds.xy, bounds.zw);
vec3 lines = neonLines(lineUv, facing);
float idByte = round(neonIDs(graphicUv * neonIdUv.xy + neonIdUv.zw).r * 255.0);
float cellPulse = step(1.0 - clamp(neonCell.x, 0.0, 1.0), neonCellRandom(uint(idByte)));
float cellWeight = mix(neonCell.y, 1.0, cellPulse) * step(0.5, idByte) * neonCell.z;
float halfWidth = max(0.5 * clamp(neonSweep.y, 0.0, 1.0), 0.0001);
vec2 sweepUv = clamp(frontUv - shift * clamp(neonPanel.w, -0.25, 0.25), bounds.xy, bounds.zw);
float sweepPhase = abs(fract(sweepUv.y * 0.8 + neonSweep.w) - 0.5);
float sweepWeight = smoothstep(0.0, max(0.0001, halfWidth * clamp(neonSweep.z, 0.0, 1.0)), halfWidth - sweepPhase);
float sweepMask = texture2D(neonT, sweepUv * neonIdUv.xy + neonIdUv.zw).a;
vec3 sweep = neonSweepTint * neonTint * (2.0 * sweepWeight * neonSweep.x * sweepMask);
vec2 pixels = frontUv * max(1.0, neonDisplay.x);
vec2 pixelFootprint = fwidth(pixels);
vec3 stripes = smoothstep(vec3(0.0), vec3(0.12), 0.18 - abs(fract(pixels.x + vec3(0.0, 0.333333, 0.666667)) - 0.5));
float scan = smoothstep(0.0, 0.08, 0.42 - abs(fract(pixels.y) - 0.5));
float cellDetail = (1.0 - smoothstep(0.25, 1.3, max(pixelFootprint.x, pixelFootprint.y))) * neonDisplay.y;
vec3 screen = (graphic + lines + sweep + neonCellTint * cellWeight) * neonEmission;
screen = (screen + vec3(0.85, 0.93, 1.0) * neonDisplay.z) * mix(vec3(1.0), stripes * scan, cellDetail);
float glare = pow(1.0 - clamp(facing, 0.0, 1.0), 1.25) * clamp(neonDepth.z, 0.0, 1.0);
screen = mix(screen, vec3(dot(screen, vec3(.2126,.7152,.0722))), glare * 0.22) * (1.0 - 0.5 * glare);
neonLight = mix((graphic + sweep) * neonEmission, screen * neonDisplay.w, neonCell.w);
diffuseColor.rgb = clamp(mix(graphic, graphic + neonCellTint * cellWeight, neonCell.w) * neonEmission, 0.0, 1.0);
`;

const wrapCore = (glint: boolean) => /* glsl */ `
vec3 local = (vNeonLocal - neonBoundsCenter) / neonBoundsExtent;
local.y = -local.y;
local -= neonWrapCenter;
vec2 lineUv = vec2(atan(local.y, local.x) / 6.28318530718 + 0.5, local.z * 0.5 + 0.5);
vec3 graphic = texture2D(neonD, vNeonUv).rgb * neonTint;
vec3 lines = neonLines(lineUv, facing);
vec3 base = (graphic + lines) * neonEmission;
float rim = pow(1.0 - clamp(facing, 0.0, 1.0), max(0.05, neonRimShape.x));
float start = clamp(neonStops.x, 0.0, 0.998);
float mid = clamp(neonStops.y, start + 0.001, 0.999);
float end = clamp(neonStops.z, mid + 0.001, 1.0);
vec3 rimColor = mix(neonRim0, neonRim1, smoothstep(start, mid, rim));
rimColor = mix(rimColor, neonRim2, smoothstep(mid, end, rim));
rimColor *= smoothstep(max(0.0, start - max(0.001, neonStops.w)), max(start, 0.001), rim);
float outlineMask = texture2D(neonT, vNeonUv).r * clamp(neonOutline.x, 0.0, 1.0);
float outline = smoothstep(0.0, max(outlineMask * neonOutline.y, 0.00001), outlineMask - facing);
neonLight = base + rimColor * neonRimShape.y + neonEdgeColor * outline * neonOutline.z;
diffuseColor.rgb = clamp(base, 0.0, 1.0);
${glint ? `
vec2 glint = texture2D(neonD1, vNeonUv * neonGlintTiling).rg;
glint *= glint;
vec3 glintTint = neonGlint0 * pow(max(glint.r, 0.0), neonGlintWeight.x) +
	neonGlint1 * pow(max(glint.g, 0.0), neonGlintWeight.y);
vec3 halfVector = normalize(neonLightDir + view);
float viewWeight = pow(clamp(dot(halfVector, n), 0.0, 1.0), 2.0) * pow(max(dot(view, n), 0.0), 3.0);
neonLight += glintTint * viewWeight * neonLightColor * neonGlintWeight.z;
` : ''}
`;

export function createEffectNeonMaterial(p: FurnitureEffectNeon, inputs: Partial<Record<string, Texture | null>>): MeshStandardMaterial {
	const roles = neonRoles(p);
	if (roles.some((role) => !inputs[role])) throw new Error('Neon requires its authored graphic and mask textures');

	const textures = roles.map((role) => {
		const texture = inputs[role]!.clone();
		const config = p.textures[role]!;
		const wrap = (mode: string) => mode === 'TA_Clamp' ? ClampToEdgeWrapping : mode === 'TA_Mirror' ? MirroredRepeatWrapping : RepeatWrapping;
		texture.colorSpace = config.srgb ? SRGBColorSpace : NoColorSpace;
		texture.wrapS = wrap(config.addressX);
		texture.wrapT = wrap(config.addressY);
		texture.magFilter = config.filter === 'TF_Nearest' ? NearestFilter : LinearFilter;
		texture.minFilter = config.filter === 'TF_Nearest' ? NearestFilter : config.mipmaps ? LinearMipmapLinearFilter : LinearFilter;
		texture.generateMipmaps = config.mipmaps;
		texture.needsUpdate = true;
		return texture;
	});
	const material = new MeshStandardMaterial({ roughness: p.roughness, metalness: 0 });
	const light = new Vector3(), lightColor = new Vector3();
	const center = new Vector3(), extent = new Vector3(), minExtent = new Vector3(0.0001, 0.0001, 0.0001);
	material.onBeforeRender = (renderer, scene, camera, geometry) => {
		if (p.wrap) {
			if (!geometry.boundingBox) geometry.computeBoundingBox();
			const bounds = geometry.boundingBox!;
			bounds.getCenter(center);
			bounds.getSize(extent).multiplyScalar(0.5).max(minExtent);
		}
		if (p.wrap?.glint) {
			const lighting = getEditorMaterialPreviewContext(renderer, scene).lighting();
			light.fromArray(lighting.primaryDirection).transformDirection(camera.matrixWorldInverse);
			lightColor.fromArray(lighting.primaryColor);
		}
	};
	material.addEventListener('dispose', () => textures.forEach((texture) => texture.dispose()));
	material.customProgramCacheKey = () => `furniture-neon-static-v1:${p.lcd ? 'lcd' : p.wrap?.glint ? 'wrap-glint' : 'wrap'}`;
	material.onBeforeCompile = (shader) => {
		let declarations = 'varying vec2 vNeonUv;\nvarying vec3 vNeonLocal;\n';
		const add = (type: string, name: string, value: unknown) => {
			declarations += `uniform ${type} neon${name};\n`;
			shader.uniforms[`neon${name}`] = { value };
		};
		const arr = (name: string, value: number[]) => add(`vec${value.length}`, name, value);
		roles.forEach((role, i) => add('sampler2D', role, textures[i]));
		arr('Tint', p.tint);
		arr('LineUv', p.lineUv);
		arr('LineGrid', p.lineGrid);
		arr('LineTint', p.lineTint);
		arr('Line', p.line);
		add('float', 'Emission', p.emission);
		if (p.lcd) {
			arr('IdUv', p.lcd.idUv);
			// Older captures did not export native texel padding or layer offsets.
			arr('Panel', p.lcd.panel ?? [0, 0, 0, 0]);
			arr('CellTint', p.lcd.cellTint);
			arr('Cell', p.lcd.cell);
			arr('SweepTint', p.lcd.sweepTint);
			arr('Sweep', p.lcd.sweep);
			arr('Display', p.lcd.display);
			arr('Depth', p.lcd.depth);
		} else if (p.wrap) {
			add('vec3', 'BoundsCenter', center);
			add('vec3', 'BoundsExtent', extent);
			arr('WrapCenter', p.wrap.center);
			p.wrap.rim.forEach((value, i) => arr(`Rim${i}`, value));
			arr('Stops', p.wrap.stops);
			arr('RimShape', p.wrap.rimShape);
			arr('Outline', p.wrap.outline);
			arr('EdgeColor', p.wrap.edgeColor);
			if (p.wrap.glint) {
				p.wrap.glint.color.forEach((value, i) => arr(`Glint${i}`, value));
				add('float', 'GlintTiling', p.wrap.glint.tiling);
				arr('GlintWeight', p.wrap.glint.weight);
				add('vec3', 'LightDir', light);
				add('vec3', 'LightColor', lightColor);
			}
		}

		shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vNeonUv;\nvarying vec3 vNeonLocal;')
			.replace('#include <project_vertex>', '#include <project_vertex>\nvNeonUv=uv; vNeonLocal=transformed;');
		shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
${declarations}
${p.lcd ? lcdSampling : ''}
float neonHash(vec2 id) { return fract(sin(dot(id,vec2(12.9898,78.233))) * 43758.546875); }
vec3 neonLines(vec2 uv, float facing) {
	vec2 grid = ceil(uv * neonLineGrid.xy + neonLineGrid.zw);
	float lit = step(1.0 - max(0.0, neonLine.y), neonHash(grid));
	vec3 pattern = texture2D(neonO, uv * neonLineUv.xy + neonLineUv.zw).rgb;
	float edgeWidth = min(abs(neonLine.z) * neonLine.w, 1.0);
	float edge = edgeWidth > 0.0 ? smoothstep(0.0, edgeWidth, facing) : 1.0;
	return pattern * neonLineTint * (lit * neonLine.x * edge);
}
`).replace('#include <emissivemap_fragment>', `
{
vec3 n = normalize(nonPerturbedNormal);
vec3 view = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
float facing = abs(dot(n, view));
vec3 neonLight;
${p.lcd ? lcdCore : wrapCore(!!p.wrap?.glint)}
totalEmissiveRadiance += max(neonLight, vec3(0.0));
}
`);
	};
	return material;
}
