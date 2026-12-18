type Vec2 = [number, number];

type Vec3 = [number, number, number];

type Vec4 = [number, number, number, number];

interface StaticFields {
	detailWave01: Vec4;
	detailWave02: Vec4;
	detailSpeed: number;
	detailIntensity: Vec2;
	distanceFade: Vec4;
	normalFlatten: Vec3;
	heightFade: Vec4;
	horizon: Vec3;
	finalFlatten: number;
	anisotropy: number;
}

export type WaterSLWStatic = StaticFields &
	(
		| { mode: 'detail'; base?: never }
		| { mode: 'base-detail'; base: { wave01: Vec4; wave02: Vec4; speed: number; intensity: Vec2 } }
	);

export function readWaterSLWStatic(value: unknown): WaterSLWStatic | null {
	if (!value || typeof value !== 'object') return null;

	const row = value as Record<string, unknown>;

	const vector = (value: unknown, size: number) =>
		Array.isArray(value) &&
		value.length === size &&
		value.every((v) => typeof v === 'number' && Number.isFinite(v));

	const finite = (value: unknown) => typeof value === 'number' && Number.isFinite(value);
	for (const [key, size] of Object.entries({
		detailWave01: 4,
		detailWave02: 4,
		detailIntensity: 2,
		distanceFade: 4,
		normalFlatten: 3,
		heightFade: 4,
		horizon: 3,
	})) {
		if (!vector(row[key], size)) return null;
	}

	for (const key of ['detailSpeed', 'finalFlatten', 'anisotropy'])
		if (!finite(row[key])) return null;

	if (row.mode === 'detail') return row.base === undefined ? (value as WaterSLWStatic) : null;
	if (row.mode !== 'base-detail' || !row.base || typeof row.base !== 'object') return null;

	const base = row.base as Record<string, unknown>;
	return vector(base.wave01, 4) &&
		vector(base.wave02, 4) &&
		vector(base.intensity, 2) &&
		finite(base.speed)
		? (value as WaterSLWStatic)
		: null;
}

export function waterSLWStaticUniforms(config: WaterSLWStatic) {
	const values: Record<string, unknown> = {
		detailWave01: config.detailWave01,
		detailWave02: config.detailWave02,
		detailSpeed: config.detailSpeed,
		detailIntensity: config.detailIntensity,
		distanceFade: config.distanceFade,
		normalFlatten: config.normalFlatten,
		heightFade: config.heightFade,
		horizon: config.horizon,
		finalFlatten: config.finalFlatten,
	};
	if (config.base) {
		values.baseWave01 = config.base.wave01;
		values.baseWave02 = config.base.wave02;
		values.baseSpeed = config.base.speed;
		values.baseIntensity = config.base.intensity;
	}

	return Object.fromEntries(
		Object.entries(values).map(([key, value]) => [`waterSLWStatic${key[0]!.toUpperCase()}${key.slice(1)}`, { value }]),
	);
}

export function waterSLWStaticShader(config: WaterSLWStatic): string {
	return /* glsl */ `
uniform sampler2D waterSLWStaticDetailNormal;
uniform vec4 waterSLWStaticDetailWave01, waterSLWStaticDetailWave02;
uniform float waterSLWStaticDetailSpeed;
uniform vec2 waterSLWStaticDetailIntensity;
uniform vec4 waterSLWStaticDistanceFade, waterSLWStaticHeightFade;
uniform vec3 waterSLWStaticNormalFlatten, waterSLWStaticHorizon;
uniform float waterSLWStaticFinalFlatten;
${
	config.base
		? `uniform sampler2D waterSLWStaticBaseNormal;
uniform vec4 waterSLWStaticBaseWave01, waterSLWStaticBaseWave02;
uniform float waterSLWStaticBaseSpeed;
uniform vec2 waterSLWStaticBaseIntensity;`
		: ''
}
vec3 waterSLWStaticDecode(vec2 rg) {
  vec2 xy = rg * 2.0 - 1.0;
  return normalize(vec3(xy, sqrt(max(1.0 - dot(xy, xy), 0.0))));
}
vec3 waterSLWStaticRNM(vec3 base, vec3 detail) {
  vec3 t = base + vec3(0.0, 0.0, 1.0);
  vec3 u = detail * vec3(-1.0, -1.0, 1.0);
  return t * (dot(t, u) / t.z) - u;
}
vec2 waterSLWStaticUV(vec2 worldCm, vec4 wave, float speed, float seconds) {
  return worldCm * 1e-6 * wave.zw + seconds * speed * wave.xy;
}
vec3 waterSLWStaticSourceNormal(vec3 worldCm, vec3 cameraCm, vec3 toCameraUE, float seconds) {
  float distanceCm = length(worldCm - cameraCm);
  vec2 fade = clamp(max(vec2(distanceCm) - waterSLWStaticDistanceFade.xz, vec2(0.0)) * waterSLWStaticDistanceFade.yw, 0.0, 1.0);
  float nearWeight = 1.0 - fade.x, midWeight = fade.x - fade.y;
  ${
		config.base
			? `vec3 b1 = waterSLWStaticDecode(texture2D(waterSLWStaticBaseNormal, waterSLWStaticUV(worldCm.xy, waterSLWStaticBaseWave01, waterSLWStaticBaseSpeed, seconds)).rg);
  vec3 b2 = waterSLWStaticDecode(texture2D(waterSLWStaticBaseNormal, waterSLWStaticUV(worldCm.xy, waterSLWStaticBaseWave02, waterSLWStaticBaseSpeed, seconds)).rg);
  vec3 base = waterSLWStaticRNM(b1, b2);
  base.xy *= mix(waterSLWStaticBaseIntensity.x, waterSLWStaticBaseIntensity.y, midWeight);
  base = normalize(base);`
			: ''
	}
  vec3 d2 = waterSLWStaticDecode(texture2D(waterSLWStaticDetailNormal, waterSLWStaticUV(worldCm.xy, waterSLWStaticDetailWave02, waterSLWStaticDetailSpeed, seconds)).rg);
  vec3 d1 = waterSLWStaticDecode(texture2D(waterSLWStaticDetailNormal, waterSLWStaticUV(worldCm.xy, waterSLWStaticDetailWave01, waterSLWStaticDetailSpeed, seconds)).rg);
  vec3 detail = waterSLWStaticRNM(d2, d1);
  detail.xy *= mix(waterSLWStaticDetailIntensity.y, waterSLWStaticDetailIntensity.x, nearWeight);
  vec3 n = normalize(${config.base ? 'waterSLWStaticRNM(base, detail)' : 'detail'});
  n = mix(n, vec3(0.0, 0.0, 1.0), nearWeight * waterSLWStaticNormalFlatten.x);
  n = mix(n, vec3(0.0, 0.0, 1.0), midWeight * waterSLWStaticNormalFlatten.y);
  float heightFade = clamp(max(abs(cameraCm.z - worldCm.z) - waterSLWStaticHeightFade.x, 0.0) * waterSLWStaticHeightFade.y, 0.0, 1.0);
  float farFlatten = waterSLWStaticNormalFlatten.z - mix(waterSLWStaticHeightFade.z, waterSLWStaticHeightFade.w, heightFade);
  n = mix(n, vec3(0.0, 0.0, 1.0), fade.y * farFlatten);
  vec3 v = normalize(toCameraUE);
  float horizon = mix(clamp(v.z, 0.0, 1.0), 1.0, waterSLWStaticHorizon.x) * waterSLWStaticHorizon.y;
  horizon += clamp(v.z - 2.0 * dot(n, v) * n.z, 0.0, 1.0);
  n = normalize(n + v * horizon * waterSLWStaticHorizon.z);
  return mix(n, vec3(0.0, 0.0, 1.0), waterSLWStaticFinalFlatten);
}
vec3 waterSLWStaticWaveNormal(vec3 worldCm, vec3 cameraCm, vec3 toCameraUE, mat3 sourceTBN, float seconds) {
  vec3 worldNormal = waterSLWStaticSourceNormal(worldCm, cameraCm, toCameraUE, seconds);
  vec3 tangentNormal = vec3(dot(sourceTBN[0], worldNormal), dot(sourceTBN[1], worldNormal), dot(sourceTBN[2], worldNormal));
  return normalize(sourceTBN * tangentNormal);
}
`;
}
