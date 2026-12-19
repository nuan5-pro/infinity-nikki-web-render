import {
	AddEquation,
	Color,
	CustomBlending,
	DoubleSide,
	FrontSide,
	LinearFilter,
	LinearMipmapLinearFilter,
	MeshStandardMaterial,
	NoColorSpace,
	NormalBlending,
	OneFactor,
	OneMinusSrcAlphaFactor,
	RepeatWrapping,
	ShaderChunk,
	SRGBColorSpace,
	Vector2,
	Vector3,
	Vector4,
	type BufferGeometry,
	type Material,
	type Texture,
} from 'three';
import { materialTime, notifyMaterialAnimated } from '../../runtime/materialClock.js';
import { getEditorMaterialPreviewContext } from '../jewel/characterJewelPreview.js';
import {
	readWaterCaustics,
	readWaterCommon,
	waterCommonShader,
	waterCommonUniforms,
	waterNatureCausticsShader,
	type WaterCaustics,
	type WaterCommon,
} from './waterCommon.js';
import {
	readWaterSLW,
	waterSLWShader,
	waterSLWUniforms,
	type WaterSLW,
} from './waterSLW.js';
import {
	readWaterSLWStatic,
	waterSLWStaticShader,
	waterSLWStaticUniforms,
	type WaterSLWStatic,
} from './waterSLWStatic.js';
import { waterPhaseShader, waterVolumeLights } from './waterOptics.js';
import {
	readWaterNatureWave,
	waterNatureWaveShader,
	waterNatureWaveUniforms,
	type WaterNatureWave,
} from './waterNatureWave.js';

export interface FurnitureWater {
	family: 'single-layer-water' | 'translucent-water' | 'flow-water';
	core:
		| 'default'
		| 'slw'
		| 'slw-static'
		| 'nature-pool'
		| 'common-trans'
		| 'glint'
		| 'special-trans'
		| 'flowing-liquid'
		| 'flowing-liquid-surface';
	absorption: [number, number, number];
	scattering: [number, number, number];
	proxyDepth: number;
	transmittance: number;
	baseAlpha: number;
	alphaBlend: number;
	alphaPower: number;
	alphaFresnel: [number, number];
	tint: [number, number, number];
	emissive: [number, number, number];
	textureSRGB: [boolean, boolean, boolean, boolean];
	textureMipmaps: [boolean, boolean, boolean, boolean];
	color: [number, number, number];
	baseBrightness: number;
	basePower: number;
	opacity: [number, number];
	coverage: number;
	metalness: number;
	roughness: number;
	f0: number;
	normalStrength: number;
	uv: [number, number, number, number];
	normalUv: [number, number, number, number];
	flow: [number, number];
	normalFlow: [number, number];
	ripple: [number, number];
	opticalDepth?: { edgeScale: number; edgePower: number; waterTrans: number };
	nature?: WaterNature;
	common?: WaterCommon;
	caustics?: WaterCaustics;
	slw?: WaterSLW;
	slwStatic?: WaterSLWStatic;
	flowSurface?: {
		geometry: [number, number, number, number];
		pattern: [number, number, number, number];
		highlight: [number, number, number];
		starColor: [number, number, number];
		highlightRange: [number, number];
	};
}

interface WaterNature {
	wave?: WaterNatureWave;
	dustUv: [number, number, number, number];
	dustSpeed: [number, number];
	dustBrightness: number;
	noise: [number, number, number];
	nebulaUv: [number, number, number, number];
	nebulaBrightness: number;
	flowUv: [number, number, number, number];
	flow: [number, number, number, number];
	hue: number;
	circle: [number, number, number, number];
	depth: [number, number, number, number];
	opacity: number;
	surfaceOpacity: [number, number];
	anisotropy: number;
}

export function readFurnitureWater(value: unknown): FurnitureWater | null {
	if (!value || typeof value !== 'object') return null;

	const config = value as Record<string, unknown>;
	if (!['single-layer-water', 'translucent-water', 'flow-water'].includes(String(config.family))) return null;
	if (
		![
			'default',
			'slw',
			'slw-static',
			'nature-pool',
			'common-trans',
			'glint',
			'special-trans',
			'flowing-liquid',
			'flowing-liquid-surface',
		].includes(String(config.core))
	) return null;

	if (config.core === 'flowing-liquid-surface' || config.flowSurface !== undefined) {
		if (config.core !== 'flowing-liquid-surface' || config.family !== 'flow-water' ||
			!config.flowSurface || typeof config.flowSurface !== 'object') return null;

		const flow = config.flowSurface as Record<string, unknown>;
		for (const [key, size] of Object.entries({ geometry: 4, pattern: 4, highlight: 3, starColor: 3, highlightRange: 2 })) {
			const array = flow[key];
			if (!Array.isArray(array) || array.length !== size || !array.every(Number.isFinite)) return null;
		}

		const [low, high] = flow.highlightRange as [number, number];
		if (high <= low) return null;
	}

	for (const key of ['textureSRGB', 'textureMipmaps']) {
		const flags = config[key];
		if (
			!Array.isArray(flags) ||
			flags.length !== 4 ||
			!flags.every((flag) => typeof flag === 'boolean')
		) return null;
	}

	for (const [key, size] of [
		['color', 3],
		['opacity', 2],
		['uv', 4],
		['normalUv', 4],
		['flow', 2],
		['normalFlow', 2],
		['ripple', 2],
		['absorption', 3],
		['scattering', 3],
		['alphaFresnel', 2],
		['tint', 3],
		['emissive', 3],
	] as const) {
		const array = config[key];
		if (
			!Array.isArray(array) ||
			array.length !== size ||
			!array.every((component) => typeof component === 'number' && Number.isFinite(component))
		) return null;
	}

	for (const key of [
		'roughness',
		'f0',
		'normalStrength',
		'baseBrightness',
		'basePower',
		'proxyDepth',
		'transmittance',
		'baseAlpha',
		'alphaBlend',
		'alphaPower',
		'coverage',
		'metalness',
	]) {
		if (typeof config[key] !== 'number' || !Number.isFinite(config[key])) return null;
	}

	if (config.opticalDepth) {
		const d = config.opticalDepth as Record<string, unknown>;
		if (
			!['edgeScale', 'edgePower', 'waterTrans'].every((key) => typeof d[key] === 'number' && Number.isFinite(d[key])) ||
			(d.edgeScale as number) <= 0 ||
			(!config.slw &&
				!config.slwStatic &&
				((d.edgePower as number) < 0 ||
					(d.waterTrans as number) < 0 ||
					(d.waterTrans as number) > 1))
		) return null;
	}

	if (config.nature) {
		if (config.core !== 'nature-pool' || typeof config.nature !== 'object') return null;

		const n = config.nature as Record<string, unknown>;
		if (n.wave !== undefined && !readWaterNatureWave(n.wave)) return null;

		for (const [key, size] of Object.entries({
			dustUv: 4,
			dustSpeed: 2,
			noise: 3,
			nebulaUv: 4,
			flowUv: 4,
			flow: 4,
			circle: 4,
			depth: 4,
			surfaceOpacity: 2,
		})) {
			if (
				!Array.isArray(n[key]) ||
				n[key].length !== size ||
				!n[key].every((v) => typeof v === 'number' && Number.isFinite(v))
			) return null;
		}

		for (const key of ['dustBrightness', 'nebulaBrightness', 'hue', 'opacity', 'anisotropy']) {
			if (typeof n[key] !== 'number' || !Number.isFinite(n[key])) return null;
		}
	}

	if (config.common && (config.core !== 'common-trans' || !readWaterCommon(config.common))) return null;
	if (
		config.caustics &&
		((config.core !== 'nature-pool' &&
			!(config.core === 'slw' && config.slw) &&
			!(config.core === 'slw-static' && config.slwStatic)) ||
			!readWaterCaustics(config.caustics))
	) return null;
	if (config.slw && (config.core !== 'slw' || !readWaterSLW(config.slw))) return null;
	if (config.slwStatic && (config.core !== 'slw-static' || !readWaterSLWStatic(config.slwStatic))) return null;
	if (
		config.core === 'slw-static' &&
		(!config.slwStatic || !config.opticalDepth || !config.caustics)
	) return null;

	return value as FurnitureWater;
}

// All water draws share one clock; updating it costs no instance traversal.
const waterTime = { value: 0 };

const WATER_BED_GRID = 12;
const WATER_BED_VEC4_COUNT = (WATER_BED_GRID * WATER_BED_GRID) / 4;

interface WaterBedProfile {
	depth: number;
	horizonVis: number;
	bounds: [number, number, number, number];
	grid: Float32Array;
}

const waterBedProfileCache = new WeakMap<BufferGeometry, Map<number, WaterBedProfile>>();

/**
 * Compute bounded 12x12 spatial bed-depth profile and surrounding-rim horizon visibility
 * from a horizontal water group to solid geometry underneath/around it.
 * Cached once per (geometry, slot).
 */
function estimateWaterBedProfile(geometry: BufferGeometry, slot: number, fallbackDepth: number): WaterBedProfile {
	let bySlot = waterBedProfileCache.get(geometry);
	const cached = bySlot?.get(slot);
	if (cached !== undefined) return cached;

	const gridSize = WATER_BED_GRID;
	const cellCount = gridSize * gridSize;
	const packed = new Float32Array(cellCount).fill(fallbackDepth);
	let result: WaterBedProfile = {
		depth: fallbackDepth,
		horizonVis: 1,
		bounds: [0, 0, 0, 0],
		grid: packed,
	};

	const pos = geometry.getAttribute('position');
	const groups = geometry.groups;
	if (pos && groups && groups.length > 1) {
		const index = geometry.getIndex();
		let wMinX = Infinity;
		let wMaxX = -Infinity;
		let wMinY = Infinity;
		let wMaxY = -Infinity;
		let wMinZ = Infinity;
		let wMaxZ = -Infinity;
		let waterVerts = 0;

		for (const g of groups) {
			if (g.materialIndex !== slot || g.count < 3) continue;
			const end = g.start + g.count;
			for (let k = g.start; k < end; k++) {
				const vi = index ? index.getX(k) : k;
				const x = pos.getX(vi);
				const y = pos.getY(vi);
				const z = pos.getZ(vi);
				if (x < wMinX) wMinX = x;
				if (x > wMaxX) wMaxX = x;
				if (y < wMinY) wMinY = y;
				if (y > wMaxY) wMaxY = y;
				if (z < wMinZ) wMinZ = z;
				if (z > wMaxZ) wMaxZ = z;
				waterVerts++;
			}
		}

		const spanX = wMaxX - wMinX;
		const spanY = wMaxY - wMinY;
		const spanZ = wMaxZ - wMinZ;
		if (waterVerts >= 3 && spanZ <= 25 && spanX >= 20 && spanY >= 20) {
			const hasWater = new Uint8Array(cellCount);
			const cellHitZ = new Float32Array(cellCount).fill(-Infinity);
			const cellBlocked = new Uint8Array(cellCount);
			const invSpanX = gridSize / spanX;
			const invSpanY = gridSize / spanY;
			const centerX = (wMinX + wMaxX) * 0.5;
			const centerY = (wMinY + wMaxY) * 0.5;
			const waterRadius = Math.max(spanX, spanY) * 0.5;
			const rimMargin = waterRadius * 0.9;
			const octRimZ = new Float32Array(8);

			// Step 1: mark grid cells whose center is covered by an actual water triangle.
			for (const g of groups) {
				if (g.materialIndex !== slot || g.count < 3) continue;
				const triCount = Math.floor(g.count / 3);
				const triStride = triCount > 1000 ? Math.floor(triCount / 1000) * 3 : 3;
				const end = g.start + g.count - 2;
				for (let k = g.start; k < end; k += triStride) {
					const ia = index ? index.getX(k) : k;
					const ib = index ? index.getX(k + 1) : k + 1;
					const ic = index ? index.getX(k + 2) : k + 2;
					const ax = pos.getX(ia);
					const ay = pos.getY(ia);
					const bx = pos.getX(ib);
					const by = pos.getY(ib);
					const cx = pos.getX(ic);
					const cy = pos.getY(ic);

					const minX = ax < bx ? (ax < cx ? ax : cx) : (bx < cx ? bx : cx);
					const maxX = ax > bx ? (ax > cx ? ax : cx) : (bx > cx ? bx : cx);
					const minY = ay < by ? (ay < cy ? ay : cy) : (by < cy ? by : cy);
					const maxY = ay > by ? (ay > cy ? ay : cy) : (by > cy ? by : cy);

					const gx0 = Math.max(0, Math.floor((minX - wMinX) * invSpanX));
					const gx1 = Math.min(gridSize - 1, Math.floor((maxX - wMinX) * invSpanX));
					const gy0 = Math.max(0, Math.floor((minY - wMinY) * invSpanY));
					const gy1 = Math.min(gridSize - 1, Math.floor((maxY - wMinY) * invSpanY));

					const v0x = cx - ax;
					const v0y = cy - ay;
					const v1x = bx - ax;
					const v1y = by - ay;
					const d00 = v0x * v0x + v0y * v0y;
					const d01 = v0x * v1x + v0y * v1y;
					const d11 = v1x * v1x + v1y * v1y;
					const denom = d00 * d11 - d01 * d01;
					if (Math.abs(denom) < 1e-6) continue;
					const invDenom = 1 / denom;

					for (let gy = gy0; gy <= gy1; gy++) {
						const py = wMinY + ((gy + 0.5) / gridSize) * spanY;
						for (let gx = gx0; gx <= gx1; gx++) {
							const ci = gy * gridSize + gx;
							if (hasWater[ci]) continue;
							const px = wMinX + ((gx + 0.5) / gridSize) * spanX;
							const v2x = px - ax;
							const v2y = py - ay;
							const d20 = v2x * v0x + v2y * v0y;
							const d21 = v2x * v1x + v2y * v1y;
							const u = (d11 * d20 - d01 * d21) * invDenom;
							const v = (d00 * d21 - d01 * d20) * invDenom;
							if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001) hasWater[ci] = 1;
						}
					}
				}
			}

			// Step 2: cast bounded vertical rays through water-covered cells and measure 8-octant basin rim height.
			for (const g of groups) {
				if (g.materialIndex === slot || g.count < 3) continue;
				const triCount = Math.floor(g.count / 3);
				const triStride = triCount > 25000 ? Math.floor(triCount / 25000) * 3 : 3;
				const end = g.start + g.count - 2;
				for (let k = g.start; k < end; k += triStride) {
					const ia = index ? index.getX(k) : k;
					const ib = index ? index.getX(k + 1) : k + 1;
					const ic = index ? index.getX(k + 2) : k + 2;
					const ax = pos.getX(ia);
					const bx = pos.getX(ib);
					const cx = pos.getX(ic);
					const minX = ax < bx ? (ax < cx ? ax : cx) : (bx < cx ? bx : cx);
					const maxX = ax > bx ? (ax > cx ? ax : cx) : (bx > cx ? bx : cx);
					if (maxX < wMinX - rimMargin || minX > wMaxX + rimMargin) continue;

					const ay = pos.getY(ia);
					const by = pos.getY(ib);
					const cy = pos.getY(ic);
					const minY = ay < by ? (ay < cy ? ay : cy) : (by < cy ? by : cy);
					const maxY = ay > by ? (ay > cy ? ay : cy) : (by > cy ? by : cy);
					if (maxY < wMinY - rimMargin || minY > wMaxY + rimMargin) continue;

					const az = pos.getZ(ia);
					const bz = pos.getZ(ib);
					const cz = pos.getZ(ic);
					const maxZ = az > bz ? (az > cz ? az : cz) : (bz > cz ? bz : cz);
					const minZ = az < bz ? (az < cz ? az : cz) : (bz < cz ? bz : cz);
					if (maxZ > wMaxZ + 1.0 && minZ < wMaxZ + waterRadius * 2.2) {
						const tx = (ax + bx + cx) / 3;
						const ty = (ay + by + cy) / 3;
						const rx = tx - centerX;
						const ry = ty - centerY;
						const distSq = rx * rx + ry * ry;
						const minR = waterRadius * 0.45;
						const maxR = waterRadius * 1.85;
						if (distSq >= minR * minR && distSq <= maxR * maxR) {
							const oct = Math.floor(((Math.atan2(ry, rx) + Math.PI) / (2 * Math.PI)) * 8) & 7;
							const h = Math.min(maxZ - wMaxZ, waterRadius * 2.0);
							if (h > octRimZ[oct]!) octRimZ[oct] = h;
						}
					}

					if (maxX < wMinX || minX > wMaxX || maxY < wMinY || minY > wMaxY) continue;
					if (maxZ < wMinZ - 350) continue;

					const gx0 = Math.max(0, Math.floor((minX - wMinX) * invSpanX));
					const gx1 = Math.min(gridSize - 1, Math.floor((maxX - wMinX) * invSpanX));
					const gy0 = Math.max(0, Math.floor((minY - wMinY) * invSpanY));
					const gy1 = Math.min(gridSize - 1, Math.floor((maxY - wMinY) * invSpanY));

					const v0x = cx - ax;
					const v0y = cy - ay;
					const v1x = bx - ax;
					const v1y = by - ay;
					const d00 = v0x * v0x + v0y * v0y;
					const d01 = v0x * v1x + v0y * v1y;
					const d11 = v1x * v1x + v1y * v1y;
					const denom = d00 * d11 - d01 * d01;
					if (Math.abs(denom) < 1e-6) continue;
					const invDenom = 1 / denom;

					for (let gy = gy0; gy <= gy1; gy++) {
						const py = wMinY + ((gy + 0.5) / gridSize) * spanY;
						for (let gx = gx0; gx <= gx1; gx++) {
							const ci = gy * gridSize + gx;
							if (!hasWater[ci]) continue;
							const px = wMinX + ((gx + 0.5) / gridSize) * spanX;
							const v2x = px - ax;
							const v2y = py - ay;
							const d20 = v2x * v0x + v2y * v0y;
							const d21 = v2x * v1x + v2y * v1y;
							const u = (d11 * d20 - d01 * d21) * invDenom;
							const v = (d00 * d21 - d01 * d20) * invDenom;
							if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001) {
								const hz = az + u * (cz - az) + v * (bz - az);
								if (hz > wMaxZ + 1.0) cellBlocked[ci] = 1;
								else if (hz < wMinZ - 1.5 && hz > cellHitZ[ci]!) cellHitZ[ci] = hz;
							}
						}
					}
				}
			}

			const sortedRim = Array.from(octRimZ).sort((a, b) => a - b);
			const medianRim = sortedRim[3]!;
			const rimRatio = Math.max(0, medianRim / Math.max(waterRadius, 15) - 0.08);
			const horizonVis = Math.max(0.22, Math.min(1, 1 / (1 + rimRatio * 3.5)));

			const openDepths: number[] = [];
			const allDepths: number[] = [];
			for (let i = 0; i < cellCount; i++) {
				if (!hasWater[i] || !Number.isFinite(cellHitZ[i])) continue;
				const depth = Math.min(Math.max(wMinZ - cellHitZ[i]!, 2), 350);
				allDepths.push(depth);
				if (!cellBlocked[i]) openDepths.push(depth);
			}
			const chosen = openDepths.length >= 3 ? openDepths : allDepths;
			if (chosen.length >= 1) {
				chosen.sort((a, b) => a - b);
				const medianDepth = chosen[Math.floor(chosen.length / 2)]!;
				const maxValidDepth = Math.min(350, Math.max(medianDepth * 1.6, 35));
				const valid = new Uint8Array(cellCount);
				for (let i = 0; i < cellCount; i++) {
					if (hasWater[i] && Number.isFinite(cellHitZ[i])) {
						packed[i] = Math.min(Math.max(wMinZ - cellHitZ[i]!, 2), maxValidDepth);
						valid[i] = 1;
					} else {
						packed[i] = medianDepth;
					}
				}
				// Dilate valid depths into adjacent non-water cells so bilinear interpolation across
				// concave rims (e.g. crescent basins) preserves true edge depth without bleeding fake values.
				for (let pass = 0; pass < 2; pass++) {
					const prevValid = valid.slice();
					const prevDepth = packed.slice();
					for (let gy = 0; gy < gridSize; gy++) {
						for (let gx = 0; gx < gridSize; gx++) {
							const ci = gy * gridSize + gx;
							if (prevValid[ci]) continue;
							let sum = 0;
							let count = 0;
							if (gx > 0 && prevValid[ci - 1]) { sum += prevDepth[ci - 1]!; count++; }
							if (gx + 1 < gridSize && prevValid[ci + 1]) { sum += prevDepth[ci + 1]!; count++; }
							if (gy > 0 && prevValid[ci - gridSize]) { sum += prevDepth[ci - gridSize]!; count++; }
							if (gy + 1 < gridSize && prevValid[ci + gridSize]) { sum += prevDepth[ci + gridSize]!; count++; }
							if (count > 0) {
								packed[ci] = sum / count;
								valid[ci] = 1;
							}
						}
					}
				}
				result = {
					depth: medianDepth,
					horizonVis,
					bounds: [wMinX, wMinY, 1 / spanX, 1 / spanY],
					grid: packed,
				};
			} else {
				result.horizonVis = horizonVis;
			}
		}
	}

	if (!bySlot) {
		bySlot = new Map();
		waterBedProfileCache.set(geometry, bySlot);
	}
	bySlot.set(slot, result);
	return result;
}

export function estimateWaterBedDepth(geometry: BufferGeometry, slot: number, fallbackDepth: number): number {
	return estimateWaterBedProfile(geometry, slot, fallbackDepth).depth;
}

function hasWaterAnimation(config: FurnitureWater): boolean {
	return Boolean(
		config.flow[0] !== 0 ||
		config.flow[1] !== 0 ||
		config.normalFlow[0] !== 0 ||
		config.normalFlow[1] !== 0 ||
		(config.slw && (
			config.slw.procedural[0] !== 0 ||
			config.slw.directional[0][3] !== 0 ||
			config.slw.directional[1][3] !== 0 ||
			config.slw.waveSpeed[0] !== 0 ||
			config.slw.waveSpeed[1] !== 0
		)) ||
		(config.slwStatic && (
			config.slwStatic.detailSpeed !== 0 ||
			(config.slwStatic.base?.speed ?? 0) !== 0
		)) ||
		(config.common && (
			config.common.waveSpeed[0] !== 0 ||
			config.common.waveSpeed[1] !== 0 ||
			config.common.causticsAtlas[2] !== 0
		)) ||
		(config.caustics && config.caustics.causticsAtlas[2] !== 0) ||
		(config.nature && (
			config.nature.dustSpeed[0] !== 0 ||
			config.nature.dustSpeed[1] !== 0 ||
			config.nature.noise[1] !== 0 ||
			config.nature.flow[1] !== 0 ||
			(config.nature.wave?.speed ?? 0) !== 0
		)),
	);
}

/** Single-pass water material with local optical composition and standard instancing support. */
export function createWaterMaterial(
	config: FurnitureWater,
	diffuse: Texture | null,
	normal: Texture | null,
	source?: Material,
	packed?: Texture | null,
	tint?: Texture | null,
	caustics?: Texture | null,
	natureNormal?: Texture | null,
): MeshStandardMaterial {
	if (config.nature && (!diffuse || !normal || !packed || !tint)) throw new Error('Nature water requires its four captured emission resources');
	if (config.common && (!normal || !packed || !tint)) throw new Error('Common water requires its captured wave and caustics resources');
	if (config.caustics && !caustics) throw new Error('Nature caustics requires its independent captured atlas');
	const flowSurface = config.flowSurface;
	if (flowSurface && (!diffuse || !normal || !packed || !tint || !caustics))
		throw new Error('Opaque flowing liquid requires its five source resources');
	if (config.slw && (!normal || !packed)) throw new Error('SLW water requires both captured wave normal resources');
	if (config.slwStatic && (!packed || (config.slwStatic.base && !normal))) throw new Error('Static SLW requires its actual captured wave normal resources');
	if (config.slwStatic?.mode === 'detail' && normal) throw new Error('Detail-only SLW has no source base normal sampler');

	const natureWave = config.nature?.wave;
	if (natureWave && !natureNormal) throw new Error('Nature water requires its independent captured wave normal');

	const unlitCore = config.core === 'flowing-liquid';
	const opticalCore = !flowSurface && !unlitCore && config.core !== 'default';
	const singleLayer = opticalCore && config.family === 'single-layer-water';
	const defaultSingleLayer = !opticalCore && !flowSurface && !unlitCore && config.family === 'single-layer-water';
	const premultipliedSLW = singleLayer || defaultSingleLayer;
	const commonLit = config.core === 'common-trans';
	const commonTrans = !singleLayer && (Boolean(config.common) || commonLit);
	const waveTBN = !!(config.slw || config.slwStatic || natureWave);
	const boundsSampling = !!(config.common || config.caustics);
	const worldSampling = boundsSampling || waveTBN;
	const animated = hasWaterAnimation(config);

	const textures = [
		diffuse,
		normal,
		packed ?? null,
		tint ?? null,
		caustics ?? null,
		natureNormal ?? null,
	].map((texture, slot) => {
		if (!texture) return null;

		const owned = texture.clone();
		const srgb = slot === 5 ? false : slot === 4 ? true : config.textureSRGB[slot];
		const mipmaps = slot === 5 ? true : slot === 4 ? !!flowSurface : config.textureMipmaps[slot]!;
		owned.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
		owned.magFilter = LinearFilter;
		owned.minFilter = mipmaps ? LinearMipmapLinearFilter : LinearFilter;
		owned.generateMipmaps = mipmaps;
		if (config.nature || config.common || waveTBN || flowSurface) {
			owned.wrapS = RepeatWrapping;
			owned.wrapT = RepeatWrapping;
		}

		owned.needsUpdate = true;
		return owned;
	});

	const material = new MeshStandardMaterial({
		color: new Color().setRGB(...config.color),
		map: config.nature ? null : textures[0],
		normalMap: config.nature || config.common || waveTBN ? null : textures[1],
		normalScale: new Vector2(config.normalStrength, config.normalStrength),
		roughness: config.roughness,
		metalness: premultipliedSLW ? 0 : config.metalness,
		transparent: !flowSurface,
		opacity: 1,
		depthWrite: !!flowSurface,
		alphaTest: 0,
		blending: premultipliedSLW ? CustomBlending : NormalBlending,
		...(premultipliedSLW
			? {
				blendEquation: AddEquation,
				blendSrc: OneFactor,
				blendDst: OneMinusSrcAlphaFactor,
				blendEquationAlpha: AddEquation,
				blendSrcAlpha: OneFactor,
				blendDstAlpha: OneMinusSrcAlphaFactor,
				premultipliedAlpha: true,
			}
			: {}),
		side:
			(waveTBN || defaultSingleLayer) && typeof source?.userData.render?.twoSided === 'boolean'
				? source.userData.render.twoSided
					? DoubleSide
					: FrontSide
				: (source?.side ?? DoubleSide),
		forceSinglePass: true,
	});
	material.addEventListener('dispose', () => textures.forEach((texture) => texture?.dispose()));
	if (source) {
		material.name = source.name;
		material.userData = { ...source.userData };
		material.depthTest = source.depthTest;
		material.colorWrite = source.colorWrite;
		material.toneMapped = source.toneMapped;
		material.visible = source.visible;

		const standard = source as MeshStandardMaterial;
		if (standard.isMeshStandardMaterial) {
			const original = standard.userData.waterNormalScale;
			const baseScale =
				Array.isArray(original) &&
				original.length === 2 &&
				original.every((value: unknown) => typeof value === 'number' && Number.isFinite(value))
					? new Vector2(original[0], original[1])
					: standard.normalScale.clone();
			material.userData.waterNormalScale = baseScale.toArray();
			material.normalScale.copy(baseScale).multiplyScalar(config.normalStrength);
			material.normalMapType = standard.normalMapType;
			material.flatShading = standard.flatShading;
		}
	}

	material.userData.water = config;

	let sampleCore = '';
	switch (config.core) {
	case 'glint':
		sampleCore = `
diffuseColor.rgb *= waterSample.rgb;`;
		break;
	case 'flowing-liquid':
		sampleCore = `
diffuseColor.rgb = clamp(waterSample.rgb * diffuseColor.rgb, 0.0, 1.0)
  + waterSample.rgb * waterSample.a * waterEmissive;`;
		break;
	}

	const waterObjectCenter = { value: new Vector3() };
	const waterEffectiveDepth = { value: config.proxyDepth };
	const waterHorizonVis = { value: 1 };
	const waterBedBounds = { value: new Vector4(0, 0, 0, 0) };
	const waterBedDepthGrid = {
		value: Array.from(
			{ length: WATER_BED_VEC4_COUNT },
			() => new Vector4(config.proxyDepth, config.proxyDepth, config.proxyDepth, config.proxyDepth),
		),
	};
	let lastProfile: WaterBedProfile | null = null;
	const flowLight = { value: new Vector3(0, 0, 1) };
	material.onBeforeRender = (renderer, scene, camera, geometry, object, group) => {
		waterTime.value = materialTime(renderer);
		if (flowSurface) {
			const lighting = getEditorMaterialPreviewContext(renderer, scene).lighting();
			flowLight.value.fromArray(lighting.primaryDirection).transformDirection(camera.matrixWorldInverse);
		}

		if (animated && object.visible && !renderer.getRenderTarget()) notifyMaterialAnimated(renderer);

		const slot =
			group && 'materialIndex' in group && typeof group.materialIndex === 'number'
				? group.materialIndex
				: 0;
		if (opticalCore && geometry) {
			const profile = estimateWaterBedProfile(geometry, slot, config.proxyDepth);
			if (profile !== lastProfile) {
				lastProfile = profile;
				waterEffectiveDepth.value = profile.depth;
				waterHorizonVis.value = profile.horizonVis;
				if (singleLayer) {
					waterBedBounds.value.set(...profile.bounds);
					const src = profile.grid;
					const dst = waterBedDepthGrid.value;
					for (let i = 0; i < WATER_BED_VEC4_COUNT; i++) {
						const o = i * 4;
						dst[i]!.set(src[o]!, src[o + 1]!, src[o + 2]!, src[o + 3]!);
					}
				}
			}
		}

		if (!boundsSampling) return;

		const center = geometry.userData.waterObjectCenters?.[slot];
		if (
			!Array.isArray(center) ||
			center.length !== 3 ||
			!center.every((value) => typeof value === 'number' && Number.isFinite(value))
		) throw new Error('Water world sampling requires its imported component bounds');

		waterObjectCenter.value.fromArray(center);
	};

	material.onBeforeCompile = (shader) => {
		shader.uniforms.waterSceneUnits = { value: 1 };
		if (flowSurface) {
			shader.uniforms.waterFlowMap = { value: textures[2] };
			shader.uniforms.waterFlowStars = { value: textures[3] };
			shader.uniforms.waterFlowHeight = { value: textures[4] };
			shader.uniforms.waterFlowGeometry = { value: new Vector4(...flowSurface.geometry) };
			shader.uniforms.waterFlowPattern = { value: new Vector4(...flowSurface.pattern) };
			shader.uniforms.waterFlowHighlight = { value: new Vector3(...flowSurface.highlight) };
			shader.uniforms.waterFlowStarColor = { value: new Vector3(...flowSurface.starColor) };
			shader.uniforms.waterFlowHighlightRange = { value: new Vector2(...flowSurface.highlightRange) };
			shader.uniforms.waterFlowKey = flowLight;
		}

		const depth = config.opticalDepth;
		shader.uniforms.waterDepthEdge = {
			value: new Vector2(depth?.edgeScale ?? 1, depth?.edgePower ?? 1),
		};
		shader.uniforms.waterDepthTrans = { value: depth?.waterTrans ?? config.coverage };
		shader.uniforms.waterTime = waterTime;
		shader.uniforms.waterUv = { value: new Vector4(...config.uv) };
		shader.uniforms.waterNormalUv = { value: new Vector4(...config.normalUv) };
		shader.uniforms.waterFlow = { value: new Vector2(...config.flow) };
		shader.uniforms.waterNormalFlow = { value: new Vector2(...config.normalFlow) };
		shader.uniforms.waterOpacity = { value: new Vector2(...config.opacity) };
		shader.uniforms.waterCoverageFactor = { value: config.coverage };
		shader.uniforms.waterSourceMetalness = { value: config.metalness };
		shader.uniforms.waterF0 = { value: config.f0 };
		shader.uniforms.waterAnisotropy = {
			value: config.slwStatic?.anisotropy ?? config.nature?.anisotropy ?? 0,
		};
		shader.uniforms.waterAbsorption = { value: new Color().setRGB(...config.absorption) };
		shader.uniforms.waterScattering = { value: new Color().setRGB(...config.scattering) };
		shader.uniforms.waterProxyDepth = { value: config.proxyDepth };
		shader.uniforms.waterEffectiveDepth = waterEffectiveDepth;
		shader.uniforms.waterHorizonVis = waterHorizonVis;
		if (singleLayer) {
			shader.uniforms.waterBedBounds = waterBedBounds;
			shader.uniforms.waterBedDepthGrid = waterBedDepthGrid;
		}
		shader.uniforms.waterTransmittance = { value: config.transmittance };
		shader.uniforms.waterTint = { value: new Color().setRGB(...config.tint) };
		shader.uniforms.waterEmissive = { value: new Color().setRGB(...config.emissive) };

		const nature = config.nature;
		if (natureWave)
			Object.assign(shader.uniforms, waterNatureWaveUniforms(natureWave, textures[5]!));

		if (config.common) {
			Object.assign(shader.uniforms, waterCommonUniforms(config.common));
			shader.uniforms.waterCommonDetailIntensity = {
				value: [
					Math.min(config.common.detailIntensity[0], 1.2),
					Math.min(config.common.detailIntensity[1], 1.2),
				],
			};
			shader.uniforms.waterCommonBaseNormal = { value: textures[1] };
			shader.uniforms.waterCommonDetailNormal = { value: textures[2] };
			shader.uniforms.waterCommonCausticsTex = { value: textures[3] };
		}

		if (config.slw) {
			Object.assign(shader.uniforms, waterSLWUniforms(config.slw));
			shader.uniforms.waterSLWBaseNormal = { value: textures[1] };
			shader.uniforms.waterSLWDetailNormal = { value: textures[2] };
		}

		if (config.slwStatic) {
			Object.assign(shader.uniforms, waterSLWStaticUniforms(config.slwStatic));
			if (config.slwStatic.base) shader.uniforms.waterSLWStaticBaseNormal = { value: textures[1] };
			shader.uniforms.waterSLWStaticDetailNormal = { value: textures[2] };
		}

		if (boundsSampling) shader.uniforms.waterObjectCenter = waterObjectCenter;
		if (config.caustics) {
			shader.uniforms.waterNatureCausticsTex = { value: textures[4] };
			shader.uniforms.waterNatureCausticsProject = {
				value: new Vector3(...config.caustics.causticsProject),
			};
			shader.uniforms.waterNatureCausticsAtlas = {
				value: new Vector4(...config.caustics.causticsAtlas),
			};
			shader.uniforms.waterNatureCausticsBrightness = { value: config.caustics.brightness };
		}

		if (nature) {
			for (const [name, value] of Object.entries({
				waterDust: textures[0],
				waterDustNoise: textures[1],
				waterNebula: textures[2],
				waterFlowMap: textures[3],
				waterDustUv: new Vector4(...nature.dustUv),
				waterDustSpeed: new Vector2(...nature.dustSpeed),
				waterDustBrightness: nature.dustBrightness,
				waterNoise: new Vector3(...nature.noise),
				waterNebulaUv: new Vector4(...nature.nebulaUv),
				waterNebulaBrightness: nature.nebulaBrightness,
				waterFlowUv: new Vector4(...nature.flowUv),
				waterNatureFlow: new Vector4(...nature.flow),
				waterHue: nature.hue,
				waterCircle: new Vector4(...nature.circle),
				waterDustDepth: new Vector4(...nature.depth),
				waterDustOpacity: nature.opacity,
				waterSurfaceOpacity: new Vector2(...nature.surfaceOpacity),
			}))
				shader.uniforms[name] = { value };
		}

		shader.vertexShader = shader.vertexShader
			.replace(
				'#include <common>',
				`#include <common>
uniform float waterTime;
uniform vec4 waterUv;
uniform vec4 waterNormalUv;
uniform vec2 waterFlow;
uniform vec2 waterNormalFlow;
${
	worldSampling
		? `uniform float waterSceneUnits;
varying vec3 vWaterWorldCm;`
		: ''
}
${
	boundsSampling
		? `uniform vec3 waterObjectCenter;
varying float vWaterObjectCenterZ;`
		: ''
}
${
	waveTBN
		? `#ifndef USE_TANGENT
attribute vec4 tangent;
#endif
varying vec3 vWaterSLWTangentUE, vWaterSLWNormalUE;
varying float vWaterSLWBitangentSign;`
		: ''
}
varying vec2 vWaterUv;
varying vec2 vWaterNormalUv;
${singleLayer ? 'varying vec2 vWaterLocalXY;' : ''}
${flowSurface ? 'varying vec2 vWaterFlowUV;' : ''}`,
			)
			.replace(
				'#include <begin_vertex>',
				`#include <begin_vertex>
vWaterUv = (uv + waterFlow * waterTime) * waterUv.xy + waterUv.zw;
vWaterNormalUv = (uv + waterNormalFlow * waterTime) * waterNormalUv.xy + waterNormalUv.zw;
${singleLayer ? 'vWaterLocalXY = transformed.xy;' : ''}
${flowSurface ? 'vWaterFlowUV = uv;' : ''}`,
			);
		if (worldSampling) {
			shader.vertexShader = shader.vertexShader.replace(
				'#include <worldpos_vertex>',
				`#include <worldpos_vertex>
vec4 waterWorldPosition = vec4(transformed, 1.0);
${boundsSampling ? 'vec4 waterCenterPosition = vec4(waterObjectCenter, 1.0);' : ''}
#ifdef USE_BATCHING
waterWorldPosition = batchingMatrix * waterWorldPosition;
${boundsSampling ? 'waterCenterPosition = batchingMatrix * waterCenterPosition;' : ''}
#endif
#ifdef USE_INSTANCING
waterWorldPosition = instanceMatrix * waterWorldPosition;
${boundsSampling ? 'waterCenterPosition = instanceMatrix * waterCenterPosition;' : ''}
#endif
waterWorldPosition = modelMatrix * waterWorldPosition;
${boundsSampling ? 'waterCenterPosition = modelMatrix * waterCenterPosition;' : ''}
vWaterWorldCm = vec3(waterWorldPosition.x, -waterWorldPosition.y, waterWorldPosition.z) * waterSceneUnits;
${boundsSampling ? 'vWaterObjectCenterZ = waterCenterPosition.z * waterSceneUnits;' : ''}`,
			);
		}

		if (waveTBN) {
			shader.vertexShader = shader.vertexShader.replace(
				'#include <defaultnormal_vertex>',
				`#include <defaultnormal_vertex>
mat4 waterSLWWorldMatrix = modelMatrix;
#ifdef USE_INSTANCING
waterSLWWorldMatrix = waterSLWWorldMatrix * instanceMatrix;
#endif
#ifdef USE_BATCHING
waterSLWWorldMatrix = waterSLWWorldMatrix * batchingMatrix;
#endif
mat3 waterSLWLinear = mat3(waterSLWWorldMatrix);
mat3 waterSLWRotation = mat3(
  waterSLWWorldMatrix[0].xyz / max(length(waterSLWWorldMatrix[0].xyz), 0.00001),
  waterSLWWorldMatrix[1].xyz / max(length(waterSLWWorldMatrix[1].xyz), 0.00001),
  waterSLWWorldMatrix[2].xyz / max(length(waterSLWWorldMatrix[2].xyz), 0.00001));
vec3 waterSLWLocalT = cross(cross(objectNormal, tangent.xyz), objectNormal);
vec3 waterSLWWorldN = waterSLWRotation * objectNormal;
vec3 waterSLWWorldT = waterSLWRotation * waterSLWLocalT;
float waterSLWParity = determinant(waterSLWLinear) < 0.0 ? -1.0 : 1.0;
vWaterSLWTangentUE = vec3(waterSLWWorldT.x, -waterSLWWorldT.y, waterSLWWorldT.z);
vWaterSLWNormalUE = vec3(waterSLWWorldN.x, -waterSLWWorldN.y, waterSLWWorldN.z);
vWaterSLWBitangentSign = -waterSLWParity * tangent.w;`,
			);
		}

		shader.fragmentShader = shader.fragmentShader
			.replace(
				'#include <common>',
				`#include <common>
uniform float waterTime;
uniform vec2 waterOpacity;
uniform vec2 waterDepthEdge;
uniform float waterSceneUnits, waterDepthTrans;
uniform float waterCoverageFactor;
uniform float waterSourceMetalness;
uniform float waterF0;
uniform float waterAnisotropy;
uniform vec3 waterAbsorption;
uniform vec3 waterScattering;
uniform float waterProxyDepth;
uniform float waterEffectiveDepth;
uniform float waterHorizonVis;
uniform float waterTransmittance;
uniform vec3 waterTint;
uniform vec3 waterEmissive;
${
	singleLayer
		? `uniform vec4 waterBedBounds;
uniform vec4 waterBedDepthGrid[${WATER_BED_VEC4_COUNT}];
varying vec2 vWaterLocalXY;
float waterGridCell(int ci) {
  int q = ci / 4;
  int r = ci - q * 4;
  vec4 v = waterBedDepthGrid[q];
  return r == 0 ? v.x : (r == 1 ? v.y : (r == 2 ? v.z : v.w));
}
float waterSampleBedDepth(vec2 localXY, float fallbackDepth) {
  if (waterBedBounds.z <= 0.0) return fallbackDepth;
  vec2 g = clamp((localXY - waterBedBounds.xy) * waterBedBounds.zw * ${WATER_BED_GRID}.0 - 0.5, 0.0, ${WATER_BED_GRID - 1}.0);
  vec2 f = fract(g);
  ivec2 i0 = ivec2(floor(g));
  ivec2 i1 = min(i0 + 1, ivec2(${WATER_BED_GRID - 1}));
  float d00 = waterGridCell(i0.y * ${WATER_BED_GRID} + i0.x);
  float d10 = waterGridCell(i0.y * ${WATER_BED_GRID} + i1.x);
  float d01 = waterGridCell(i1.y * ${WATER_BED_GRID} + i0.x);
  float d11 = waterGridCell(i1.y * ${WATER_BED_GRID} + i1.x);
  return mix(mix(d00, d10, f.x), mix(d01, d11, f.x), f.y);
}`
		: ''
}
${worldSampling ? 'varying vec3 vWaterWorldCm;' : ''}
${boundsSampling ? 'varying float vWaterObjectCenterZ;' : ''}
${waveTBN ? 'varying vec3 vWaterSLWTangentUE, vWaterSLWNormalUE;\nvarying float vWaterSLWBitangentSign;' : ''}
${config.slw ? waterSLWShader : config.slwStatic ? waterSLWStaticShader(config.slwStatic) : natureWave ? waterNatureWaveShader : ''}
${config.common ? waterCommonShader : ''}
${config.caustics ? waterNatureCausticsShader : ''}
${
	nature
		? `uniform sampler2D waterDust, waterDustNoise, waterNebula, waterFlowMap;
uniform vec4 waterDustUv, waterNebulaUv, waterFlowUv, waterNatureFlow, waterCircle, waterDustDepth;
uniform vec2 waterDustSpeed, waterSurfaceOpacity;
uniform vec3 waterNoise;
uniform float waterDustBrightness, waterNebulaBrightness, waterHue, waterDustOpacity;`
		: ''
}
float waterSafePow(float value, float power) {
  return value > 0.0 ? pow(value, power) : 0.0;
}
${singleLayer ? waterPhaseShader : ''}
varying vec2 vWaterUv;
varying vec2 vWaterNormalUv;
${flowSurface ? `
varying vec2 vWaterFlowUV;
uniform sampler2D waterFlowMap, waterFlowStars, waterFlowHeight;
uniform vec4 waterFlowGeometry, waterFlowPattern, waterNormalUv;
uniform vec3 waterFlowHighlight, waterFlowStarColor, waterFlowKey;
uniform vec2 waterFlowHighlightRange;` : ''}`,
			)
			.replace(
				'#include <map_fragment>',
				`
vec4 waterSample = vec4(1.0);
${flowSurface ? `
vec2 waterDistort = (texture2D(waterFlowMap, vWaterFlowUV * waterFlowGeometry.x).rg * 2.0 - 1.0) * waterFlowGeometry.y;
float waterHeight = texture2D(waterFlowHeight, vWaterFlowUV * waterFlowGeometry.z).b;
vec3 waterEye = isOrthographic ? vec3(0,0,1) : normalize(vViewPosition);
vec2 waterPaintUv = vWaterUv + waterDistort * .5 - waterEye.xy * (waterHeight * waterFlowGeometry.w);
waterSample = texture2D(map, waterPaintUv);
vec4 waterStars = texture2D(waterFlowStars, vWaterFlowUV * waterFlowPattern.x);
float waterFlash = clamp((abs(cos(waterStars.a * 6.2831853)) - waterFlowPattern.z) / max(1.0 - waterFlowPattern.z, .0001), 0.0, 1.0);
float waterGrain = fract(cos(dot(vWaterFlowUV, vec2(12.083533,38.036007))*6.2831853)*50000.0) * .3 + waterFlowPattern.w;`
	: ShaderChunk.map_fragment.split('vMapUv').join('vWaterUv').replace('diffuseColor *= sampledDiffuseColor;', 'waterSample = sampledDiffuseColor;')}
${sampleCore}
vec3 waterRawColor = diffuseColor.rgb;`,
			)
			.replace(
				'#include <normal_fragment_begin>',
				ShaderChunk.normal_fragment_begin.split('vNormalMapUv').join('vWaterNormalUv'),
			)
			.replace(
				'#include <normal_fragment_maps>',
				ShaderChunk.normal_fragment_maps
					.split('vNormalMapUv')
					.join('vWaterNormalUv')
					.replace(
						'vec3 mapN = texture2D( normalMap, vWaterNormalUv ).xyz * 2.0 - 1.0;',
						`vec2 waterRG = texture2D(normalMap, ${flowSurface ? 'vWaterNormalUv + waterDistort * (.5 * waterNormalUv.xy)' : 'vWaterNormalUv'}).rg * 2.0 - 1.0;
${flowSurface ? 'waterRG.y = -waterRG.y;\n' : ''}vec3 mapN = vec3(waterRG, sqrt(max(1.0 - dot(waterRG, waterRG), 0.0)));`,
					)
					.replace(
						'mapN.xy *= normalScale;',
						`mapN.xy *= normalScale;
${
	config.core === 'flowing-liquid' ||
	!!flowSurface ||
	config.core === 'special-trans'
		? `
mapN.z = sqrt(max(1.0 - dot(mapN.xy, mapN.xy), 0.0));`
		: ''
}`,
					) +
					(config.common
						? `
vec3 waterCameraUE = vec3(cameraPosition.x, -cameraPosition.y, cameraPosition.z) * waterSceneUnits;
vec3 waterViewWorld = transpose(mat3(viewMatrix)) * (isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition));
vec3 waterViewUE = vec3(waterViewWorld.x, -waterViewWorld.y, waterViewWorld.z);
vec3 waterNormalUE = waterCommonWaveNormal(vWaterWorldCm, waterCameraUE, waterViewUE, waterTime);
normal = normalize(mat3(viewMatrix) * vec3(waterNormalUE.x, -waterNormalUE.y, waterNormalUE.z));
`
						: '') +
					(config.slw
						? `
vec3 waterCameraUE = vec3(cameraPosition.x, -cameraPosition.y, cameraPosition.z) * waterSceneUnits;
vec3 waterViewWorld = transpose(mat3(viewMatrix)) * (isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition));
vec3 waterViewUE = vec3(waterViewWorld.x, -waterViewWorld.y, waterViewWorld.z);
mat3 waterSourceTBN = mat3(vWaterSLWTangentUE, -cross(vWaterSLWNormalUE, vWaterSLWTangentUE) * vWaterSLWBitangentSign, vWaterSLWNormalUE);
vec3 waterNormalUE = waterSLWWaveNormal(vWaterWorldCm, waterCameraUE, waterViewUE, waterSourceTBN, waterTime);
normal = normalize(mat3(viewMatrix) * vec3(waterNormalUE.x, -waterNormalUE.y, waterNormalUE.z));
`
						: config.slwStatic
							? `
vec3 waterCameraUE = vec3(cameraPosition.x, -cameraPosition.y, cameraPosition.z) * waterSceneUnits;
vec3 waterViewWorld = transpose(mat3(viewMatrix)) * (isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition));
vec3 waterViewUE = vec3(waterViewWorld.x, -waterViewWorld.y, waterViewWorld.z);
mat3 waterSourceTBN = mat3(vWaterSLWTangentUE, -cross(vWaterSLWNormalUE, vWaterSLWTangentUE) * vWaterSLWBitangentSign, vWaterSLWNormalUE);
vec3 waterNormalUE = waterSLWStaticWaveNormal(vWaterWorldCm, waterCameraUE, waterViewUE, waterSourceTBN, waterTime);
normal = normalize(mat3(viewMatrix) * vec3(waterNormalUE.x, -waterNormalUE.y, waterNormalUE.z));
`
							: natureWave
								? `
vec3 waterCameraUE = vec3(cameraPosition.x, -cameraPosition.y, cameraPosition.z) * waterSceneUnits;
mat3 waterSourceTBN = mat3(vWaterSLWTangentUE, -cross(vWaterSLWNormalUE, vWaterSLWTangentUE) * vWaterSLWBitangentSign, vWaterSLWNormalUE);
vec3 waterNormalUE = waterNatureWaveNormal(vWaterWorldCm, waterCameraUE, waterSourceTBN, waterTime);
normal = normalize(mat3(viewMatrix) * vec3(waterNormalUE.x, -waterNormalUE.y, waterNormalUE.z));
`
								: '') +
					(flowSurface ? `
vec3 waterHalf = waterFlowKey + waterEye;
float waterFacing = clamp(dot(normal, waterHalf) * inversesqrt(max(dot(waterHalf, waterHalf), 1e-8)), 0.0, 1.0);
vec3 waterNoise = clamp((waterSample.rgb * waterFacing - waterFlowHighlightRange.x) /
  (waterFlowHighlightRange.y - waterFlowHighlightRange.x), 0.0, 1.0);
vec3 waterFlowEmission = waterSample.rgb * waterSample.a * waterEmissive +
  waterFlowHighlight * waterNoise * waterGrain + waterStars.rgb * waterFlowStarColor * waterFlash * waterFacing;
diffuseColor.rgb = clamp(diffuseColor.rgb * waterSample.rgb * mix(waterFacing, 1.0, waterFlowPattern.y), 0.0, 1.0);
waterRawColor = diffuseColor.rgb;` : ''),
			)
			.replace('#include <emissivemap_fragment>',
				flowSurface ? '#include <emissivemap_fragment>\ntotalEmissiveRadiance += waterFlowEmission;' : '#include <emissivemap_fragment>')
			.replace(
				'#include <lights_physical_fragment>',
				`#include <lights_physical_fragment>
${
	singleLayer && !nature && config.opticalDepth
		? `float waterSpecEdge = clamp(waterSafePow(max(waterEffectiveDepth, 0.0) / max(waterDepthEdge.x, 1e-5), waterDepthEdge.y), 0.0, 1.0);
float waterEffF0 = ${config.slwStatic ? 'min(waterF0, 0.025)' : 'waterF0'} * waterSpecEdge;`
		: unlitCore
			? 'float waterEffF0 = waterF0 > 0.0 ? waterF0 : 0.04;'
			: 'float waterEffF0 = waterF0;'
}
material.specularColor = vec3(waterEffF0);
material.specularColorBlended = ${premultipliedSLW ? 'vec3(waterEffF0)' : 'mix(vec3(waterEffF0), waterRawColor, metalnessFactor)'};
${
	opticalCore || defaultSingleLayer
		? `material.specularF90 = clamp(waterEffF0 / 0.0204, 0.25, 1.0);
material.diffuseColor = vec3(1.0);
material.diffuseContribution = vec3(1.0);`
		: ''
}
`,
			)
			.replace(
				'#include <lights_fragment_begin>',
				singleLayer
					? waterVolumeLights(ShaderChunk.lights_fragment_begin)
					: commonTrans || config.caustics
						? waterVolumeLights(ShaderChunk.lights_fragment_begin, false)
						: '#include <lights_fragment_begin>',
			)
			.replace(
				'#include <opaque_fragment>',
				`
vec3 waterView = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
float waterCos = clamp(abs(dot(normal, waterView)), 0.0, 1.0);
float waterGrazing = pow(1.0 - waterCos, 5.0);
float waterCoverage = mix(waterOpacity.x, waterOpacity.y, waterGrazing);
${
	opticalCore
		? `
${
	singleLayer
		? `float waterDepthVert = max(waterSampleBedDepth(vWaterLocalXY, waterEffectiveDepth), 0.0);
${
	nature
		? 'float waterDepthRay = waterDepthVert / max(waterCos, 0.45);'
		: 'float waterRefractCos = sqrt(1.0 - (1.0 - waterCos * waterCos) * 0.5625);\nfloat waterDepthRay = waterDepthVert / waterRefractCos;'
}
vec3 waterExtinction = waterAbsorption + waterScattering;
vec3 waterTransEye = exp(-waterDepthRay * waterExtinction);
vec3 waterTransmission = waterTransEye;`
		: 'float waterDepthVert = max(waterEffectiveDepth, 0.0);\nvec3 waterTransmission = exp(-waterDepthVert * (waterAbsorption + waterScattering));'
}
vec3 waterLight = max(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, vec3(0.0));
vec3 waterBackground = max(reflectedLight.indirectDiffuse, vec3(0.0));
float waterSourceCoverage = clamp(waterCoverageFactor, 0.0, 1.0);
vec3 waterNatureEmission = vec3(0.0);
${
	nature
		? `
vec2 waterDustCoord = vWaterUv * waterDustUv.xy + waterDustUv.zw + waterDustSpeed * waterTime;
vec3 waterDustRgb = textureLod(waterDust, waterDustCoord, 0.0).rgb * waterDustBrightness;
float waterNoiseR = texture2D(waterDustNoise, vWaterUv * waterNoise.x + waterTime * waterNoise.y).r * waterNoise.z;
waterDustRgb *= waterNoiseR;
vec3 waterNebulaRgb = texture2D(waterNebula, vWaterUv * waterNebulaUv.xy + waterNebulaUv.zw).rgb * waterNebulaBrightness;
vec3 waterHueInput = waterDustRgb + waterNebulaRgb;
vec3 waterHueAxis = vec3(0.57735026919);
vec3 waterHueAxial = waterHueAxis * dot(waterHueAxis, waterHueInput);
vec3 waterHueRgb = waterHueAxial + (waterHueInput - waterHueAxial) * cos(waterHue) + cross(waterHueAxis, waterHueInput) * sin(waterHue);
vec2 waterFlowCoord = vWaterUv * waterFlowUv.xy + waterFlowUv.zw;
vec2 waterFlowVector = (texture2D(waterFlowMap, waterFlowCoord).rg - 0.5) * 2.0 * waterNatureFlow.x * vec2(-1.0, 1.0);
float waterPhase = fract(waterTime * waterNatureFlow.y);
float waterSecondPhase = fract(waterTime * waterNatureFlow.y - 0.5);
vec3 waterFlowA = texture2D(waterNebula, waterFlowCoord + waterFlowVector * waterSecondPhase + waterNatureFlow.z).rgb;
vec3 waterFlowB = texture2D(waterNebula, waterFlowCoord + waterFlowVector * waterPhase).rgb;
vec3 waterFlowRgb = mix(waterFlowA, waterFlowB, 1.0 - abs(2.0 * waterPhase - 1.0)) * waterNatureFlow.w;
float waterCircleEdge = 1.0 - length(vWaterUv - waterCircle.xy) * waterCircle.z;
float waterCircleMask = waterSafePow(waterCircleEdge > 0.0 ? 1.0 - exp(-pow(waterCircleEdge * 2.333, 2.0)) : 0.0, waterCircle.w);
float waterDustDepthFade = min(waterSafePow(waterDepthVert * waterDustDepth.x, waterDustDepth.y), 1.0);
float waterNatureEdge = min(waterSafePow(waterDepthVert * waterDustDepth.z, waterDustDepth.w), 1.0);
float waterDustMask = waterCircleMask * waterDustDepthFade * waterNatureEdge;
waterSourceCoverage = clamp(mix(waterSurfaceOpacity.x, waterSurfaceOpacity.y, waterNatureEdge), 0.0, 1.0);
waterNatureEmission = max((waterHueRgb + waterFlowRgb) * (waterDustRgb + waterFlowRgb) * waterDustMask * waterDustOpacity, vec3(0.0));
`
		: ''
}
${
	boundsSampling
		? `
vec3 waterCausticsViewWorld = transpose(mat3(viewMatrix)) * waterView;
vec3 waterCausticsViewUE = vec3(waterCausticsViewWorld.x, -waterCausticsViewWorld.y, waterCausticsViewWorld.z);
float waterCausticsDepthCm = waterDepthVert;
vec3 waterCausticsBehindCm = vWaterWorldCm - waterCausticsViewUE * waterCausticsDepthCm;`
		: ''
}
vec3 waterEmission;
vec3 waterDestination;
${
	singleLayer
		? `
float waterFresnel = waterEffF0 + (1.0 - waterEffF0) * waterGrazing;
vec3 waterScatter = clamp(waterScattering * (1.0 - waterTransEye)
  / max(waterExtinction, vec3(1e-5)), 0.0, 1.0);
#ifndef USE_SHADOWMAP
float waterSlwSunScale = mix(0.55, 1.0, waterHorizonVis);
#else
float waterSlwSunScale = 1.0;
#endif
float waterSlwTurbidity = ${config.slwStatic ? '0.0' : 'smoothstep(0.99, 0.80, min(min(waterTransEye.r, waterTransEye.g), waterTransEye.b))'};
float waterSurfacePaint = ${
	nature
		? 'waterSourceCoverage'
		: config.slwStatic
			? config.opticalDepth
				? 'clamp(waterSpecEdge * clamp(waterDepthTrans, 0.0, 1.0), 0.0, 1.0) * 0.15'
				: 'waterSourceCoverage * 0.15'
			: config.opticalDepth
				? 'clamp(waterSpecEdge * clamp(waterDepthTrans, 0.0, 1.0), 0.0, 1.0) * mix(0.20, 1.0, waterSlwTurbidity)'
				: 'waterSourceCoverage * mix(0.20, 1.0, waterSlwTurbidity)'
};
float waterVisibility = 1.0 - waterSurfacePaint;
waterDestination = waterVisibility * waterTransmission;
vec3 waterSurfaceLight = max(reflectedLight.directDiffuse * (0.55 * waterSlwTurbidity * waterSlwSunScale) + waterBackground, vec3(0.0));
vec3 waterVolumeIncoming = waterBackground * 0.25 + waterDirectionalScatter * (${nature ? '0.55' : '0.35'} * waterSlwSunScale);
${
	config.caustics
		? `
vec3 waterCausticsScale = waterNatureColorScaleBehindWater(
  waterCausticsBehindCm, vWaterObjectCenterZ, waterCausticsDepthCm, waterCausticsDepthCm, waterTime);
waterEmission = waterSurfaceLight * waterRawColor * waterSurfacePaint * (1.0 - waterSourceMetalness)
  + waterVolumeIncoming * waterScatter * (1.0 - waterFresnel) * waterVisibility
  + waterDestination * min(max(waterCausticsScale - vec3(1.0), vec3(0.0)), vec3(1.2)) * (waterDirectSun * RECIPROCAL_PI * (${config.slw ? '0.012' : '0.008'} * waterSlwSunScale));`
		: `
waterEmission = waterSurfaceLight * waterRawColor * waterSurfacePaint * (1.0 - waterSourceMetalness)
  + waterVolumeIncoming * waterScatter * (1.0 - waterFresnel) * waterVisibility;`
}
float waterTransmissionScalar = min(min(waterDestination.r, waterDestination.g), waterDestination.b);
waterCoverage = 1.0 - waterTransmissionScalar;
vec3 waterResidual = (waterDestination - waterTransmissionScalar)
  * (max(reflectedLight.directDiffuse, vec3(0.0)) * (${nature ? '0.14' : '0.08'} * waterSlwSunScale) + waterBackground * 0.06);
vec3 waterDirectSpec = reflectedLight.directSpecular / (vec3(1.0) + 0.35 * reflectedLight.directSpecular);
float waterSkyReflectScale = 0.62 * mix(waterHorizonVis * waterHorizonVis, waterHorizonVis, waterCos);
vec3 waterReflection = waterDirectSpec * waterHorizonVis + reflectedLight.indirectSpecular * waterSkyReflectScale;
vec3 waterPremultiplied = waterEmission + waterResidual + waterReflection + waterNatureEmission;
#if defined(USE_COLOR) || defined(USE_COLOR_ALPHA) || defined(USE_INSTANCING_COLOR) || defined(USE_BATCHING_COLOR)
waterPremultiplied *= vColor.rgb;
#endif
outgoingLight = waterPremultiplied;`
		: commonTrans
			? `
vec3 waterBehind = waterTransmission * waterBackground;
float waterLoss = 1.0 - max(max(waterBehind.r, waterBehind.g), waterBehind.b);
float waterWeight = clamp(waterLoss * waterTransmittance, 0.0, 1.0);
waterWeight *= waterWeight;
vec3 waterBaseColor = clamp(mix(waterRawColor, waterBehind, waterWeight), 0.0, 1.0);
float waterCommonEdge = ${
	config.opticalDepth
		? 'clamp(waterSafePow(waterDepthVert / max(waterDepthEdge.x, 1e-5), waterDepthEdge.y), 0.0, 1.0)'
		: '1.0'
};
float waterNativeAlpha = clamp(waterLoss * waterCommonEdge * clamp(waterDepthTrans, 0.0, 0.99), 0.0, 1.0);
#ifndef USE_SHADOWMAP
vec3 waterCommonLight = max(reflectedLight.directDiffuse * 0.06 + reflectedLight.indirectDiffuse * 1.25, vec3(0.0));
float waterCommonNoShadow = 0.55;
#else
vec3 waterCommonLight = max(reflectedLight.directDiffuse * 0.09 + reflectedLight.indirectDiffuse * 1.25, vec3(0.0));
float waterCommonNoShadow = 1.0;
#endif
waterEmission = waterCommonLight * waterBaseColor;
${
	config.common
		? `
vec3 waterBedLight = waterDirectSun * RECIPROCAL_PI * 0.06 + waterBackground * 0.04;
float waterCausticsEdge = clamp(waterSafePow(waterCausticsDepthCm / max(waterDepthEdge.x, 1e-5), waterDepthEdge.y), 0.0, 1.0);
vec3 waterCommonSunScale = clamp(waterDirectSun * RECIPROCAL_PI * 0.14, vec3(0.0), vec3(0.16)) * waterCommonNoShadow;
waterEmission += waterCommonSunScale * min(waterCommonCausticsEmission(
  waterCausticsBehindCm, vWaterObjectCenterZ, waterBedLight, waterCausticsDepthCm, waterCausticsEdge, waterTime), vec3(0.65));`
		: ''
}
vec3 waterCommonDirectSpec = reflectedLight.directSpecular / (vec3(1.0) + 0.45 * reflectedLight.directSpecular);
#ifndef USE_SHADOWMAP
waterCommonDirectSpec *= 0.55;
#endif
vec3 waterReflection = waterCommonDirectSpec + reflectedLight.indirectSpecular * 1.15;
vec3 waterStraight = waterEmission + waterReflection;
#if defined(USE_COLOR) || defined(USE_COLOR_ALPHA) || defined(USE_INSTANCING_COLOR) || defined(USE_BATCHING_COLOR)
waterStraight *= vColor.rgb;
#endif
waterCoverage = waterNativeAlpha;
outgoingLight = waterStraight;`
			: config.core === 'glint'
				? `
vec3 waterGlintTrans = exp(-waterDepthVert * waterAbsorption);
vec3 waterSceneEst = waterGlintTrans * max(waterLight * 0.72, vec3(0.22));
float waterLoss = clamp(1.0 - max(max(waterGlintTrans.r, waterGlintTrans.g), waterGlintTrans.b) * 1.15, 0.0, 1.0);
float waterGlintEdge = ${
	config.opticalDepth
		? 'clamp(waterSafePow(waterDepthVert / max(waterDepthEdge.x, 1e-5), waterDepthEdge.y), 0.0, 1.0)'
		: '1.0'
};
float waterNativeAlpha = clamp(waterLoss * waterGlintEdge * waterSourceCoverage, 0.0, 1.0);
vec3 waterNativeRgb = clamp(mix(waterRawColor, waterSceneEst, clamp(waterTransmittance, 0.0, 1.0)) * waterTint, 0.0, 1.25);
#ifndef USE_SHADOWMAP
vec3 waterGlintLight = max(reflectedLight.directDiffuse * 0.65 + reflectedLight.indirectDiffuse, vec3(0.0));
#else
vec3 waterGlintLight = waterLight;
#endif
waterEmission = waterGlintLight * waterNativeRgb;
vec3 waterReflection = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
vec3 waterGlintStraight = waterEmission + waterReflection;
#if defined(USE_COLOR) || defined(USE_COLOR_ALPHA) || defined(USE_INSTANCING_COLOR) || defined(USE_BATCHING_COLOR)
waterGlintStraight *= vColor.rgb;
#endif
waterCoverage = clamp(waterNativeAlpha, 0.08, 0.90);
outgoingLight = waterGlintStraight;`
				: `
vec3 waterBehind = waterTransmission * waterBackground;
float waterLoss = 1.0 - max(max(waterBehind.r, waterBehind.g), waterBehind.b);
float waterNativeAlpha = clamp(max(waterLoss, 0.58) * waterSourceCoverage, 0.0, 1.0);
float waterWeight = clamp(waterLoss * waterTransmittance, 0.0, 1.0);
waterWeight *= waterWeight;
vec3 waterNativeRgb = clamp(mix(waterRawColor, waterBehind, waterWeight), 0.0, 1.0);
vec3 waterTransport = waterTransmission * waterWeight;
waterTransport = min(waterTransport, waterNativeRgb / max(waterBackground, vec3(1e-6)));
vec3 waterIntrinsic = max(waterNativeRgb - waterTransport * waterBackground, vec3(0.0));
waterDestination = clamp(vec3(1.0 - waterNativeAlpha) + waterNativeAlpha * waterTransport, 0.0, 1.0);
float waterNightFactor = 1.0 - clamp(max3(reflectedLight.directDiffuse) * 0.5, 0.0, 1.0);
waterEmission = waterNativeAlpha * (waterLight * waterIntrinsic + waterRawColor * (0.55 * waterNightFactor));
${
	config.caustics
		? `
vec3 waterCausticsScale = waterNatureColorScaleBehindWater(
  waterCausticsBehindCm, vWaterObjectCenterZ, waterCausticsDepthCm, waterCausticsDepthCm, waterTime);
waterEmission += waterDestination * min(max(waterCausticsScale - vec3(1.0), vec3(0.0)), vec3(1.8)) * (waterDirectSun * RECIPROCAL_PI * 0.022 + waterBackground * 0.22);`
		: ''
}
float waterTransmissionScalar = min(min(waterDestination.r, waterDestination.g), waterDestination.b);
waterCoverage = 1.0 - waterTransmissionScalar;
vec3 waterResidual = (waterDestination - waterTransmissionScalar) * waterBackground * 0.15;
vec3 waterReflection = reflectedLight.directSpecular + reflectedLight.indirectSpecular * (1.0 + 0.45 * waterNightFactor);
vec3 waterPremultiplied = waterEmission + waterResidual + waterReflection + waterNatureEmission;
#if defined(USE_COLOR) || defined(USE_COLOR_ALPHA) || defined(USE_INSTANCING_COLOR) || defined(USE_BATCHING_COLOR)
waterPremultiplied *= vColor.rgb;
#endif
outgoingLight = waterCoverage > 0.0 ? waterPremultiplied / waterCoverage : vec3(0.0);`
}`
		: flowSurface
			? 'outgoingLight -= totalEmissiveRadiance * (1.0 - mix(0.62, 1.0, clamp(max3(reflectedLight.directDiffuse) * 0.5, 0.0, 1.0)));'
			: unlitCore
				? `vec3 waterFlowDirectSpec = reflectedLight.directSpecular / (vec3(1.0) + 0.25 * reflectedLight.directSpecular);
outgoingLight = diffuseColor.rgb + waterFlowDirectSpec + reflectedLight.indirectSpecular * mix(0.65, 1.45, pow(1.0 - waterCos, 3.0));`
				: defaultSingleLayer
					? `
#ifndef USE_SHADOWMAP
vec3 waterDefaultLight = max(reflectedLight.directDiffuse * 0.60 + reflectedLight.indirectDiffuse, vec3(0.0));
vec3 waterDefaultDirectSpec = (reflectedLight.directSpecular * 0.60) / (vec3(1.0) + 0.35 * reflectedLight.directSpecular);
#else
vec3 waterDefaultLight = max(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, vec3(0.0));
vec3 waterDefaultDirectSpec = reflectedLight.directSpecular / (vec3(1.0) + 0.35 * reflectedLight.directSpecular);
#endif
float waterDefaultBodyAlpha = waterOpacity.x * 0.30;
float waterDefaultFresnel = waterEffF0 + (1.0 - waterEffF0) * waterGrazing;
waterCoverage = clamp(waterDefaultBodyAlpha + waterDefaultFresnel * 0.40, 0.0, 0.50);
vec3 waterDefaultReflection = waterDefaultDirectSpec + reflectedLight.indirectSpecular * 0.72;
vec3 waterDefaultBody = waterDefaultLight * waterRawColor * waterDefaultBodyAlpha;
vec3 waterDefaultPremult = waterDefaultBody + waterDefaultReflection;
#if defined(USE_COLOR) || defined(USE_COLOR_ALPHA) || defined(USE_INSTANCING_COLOR) || defined(USE_BATCHING_COLOR)
waterDefaultPremult *= vColor.rgb;
#endif
outgoingLight = waterDefaultPremult;`
					: `
vec3 waterDefaultReflection = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
#if defined(USE_COLOR) || defined(USE_COLOR_ALPHA) || defined(USE_INSTANCING_COLOR) || defined(USE_BATCHING_COLOR)
waterDefaultReflection *= vColor.rgb;
#endif
outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse
  + waterDefaultReflection;`
}
diffuseColor.a = clamp(diffuseColor.a * waterCoverage, 0.0, 1.0);
#include <opaque_fragment>`,
			)
			.replace(
				'#include <fog_fragment>',
				premultipliedSLW
					? ShaderChunk.fog_fragment.replace(
						'gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );',
						'gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor * gl_FragColor.a, fogFactor );',
					)
					: '#include <fog_fragment>',
			)
			.replace(
				'#include <premultiplied_alpha_fragment>',
				premultipliedSLW ? '' : '#include <premultiplied_alpha_fragment>',
			);
	};

	const sourceProgramKey = () =>
		config.slwStatic
			? `furniture_water_slw_static_v1_${config.slwStatic.mode}_${!!normal}_${!!packed}`
			: config.slw
				? `furniture_water_slw_${config.opticalDepth ? 'v3' : 'v2'}_${config.core}_${!!normal}_${!!packed}`
				: commonLit
					? `furniture_water_common_v10_${config.core}_${!!normal}_${!!config.opticalDepth}_${!!config.common}`
					: `furniture_water_v9_${config.core}_${!!normal}_${!!config.opticalDepth}_${!!config.nature}_${!!config.common}_${!!config.caustics}`;

	material.customProgramCacheKey = () =>
		`local_optics_v27_wave_${!!natureWave}_caustics_${!!config.caustics}_${sourceProgramKey()}${waveTBN ? '_localvf-frame-v1' : ''}${defaultSingleLayer ? '_default-slw' : ''}`;
	return material;
}
