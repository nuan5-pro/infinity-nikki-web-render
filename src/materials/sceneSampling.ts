export interface SceneEdge {
	color: [number, number, number, number];
	range: number;
	useCoatingMask: number;
}

export interface SceneDetailNormal {
	adjust: [number, number, number, number];
	mipmaps: boolean;
	srgb?: boolean;
}

export const sceneSamplingShader = /* glsl */ `
vec3 sceneSourceDetailNormal(vec2 baseRG, vec2 detailRG, float baseIntensity, float detailIntensity, float maskAlpha) {
  vec2 baseXY = baseRG * 2.0 - 1.0;
  float baseZ = sqrt(max(1.0 - dot(baseXY, baseXY), 0.0));
  vec3 t = vec3(baseXY * baseIntensity, baseZ + 1.0);
  vec2 detailXY = detailRG * 2.0 - 1.0;
  detailXY.y = -detailXY.y;
  vec2 detailZXY = detailXY * clamp(detailIntensity, 0.0, 1.0);
  vec3 u = vec3(-detailXY * detailIntensity, sqrt(1.0 - min(dot(detailZXY, detailZXY), 1.0)));
  // Native c9f8/63dad L96-103 retains the RNM numerator before the ORM.a
  // lerp. Dividing by t.z or normalizing either endpoint changes that blend.
  vec3 rnm = t * dot(t, u) - u * t.z;
  return mix(vec3(t.xy, baseZ), rnm, maskAlpha);
}
vec3 sceneSourceEdgeRGB(vec3 color, float range, float useCoatingMask, float maskAlpha, float dotNV) {
  float base = 1.0 - clamp(dotNV, 0.0, 1.0);
  float fresnel = base <= 0.0 ? 0.0 : pow(base, range);
  return color * (1.0 + (maskAlpha - 1.0) * useCoatingMask) * fresnel;
}
`;
