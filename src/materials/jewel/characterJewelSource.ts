export type CharacterJewelVec3 = readonly [number, number, number];

export type CharacterJewelVec4 = readonly [number, number, number, number];

/** Directions and the frame use the same source space. The environment owner
 * supplies the actual editor primary light and explicit source-MPC values. */
export interface CharacterJewelLighting {
	primaryDirection: CharacterJewelVec3;
	primaryColor: CharacterJewelVec3;
	ready: number;
	dirLightVectorLimited: CharacterJewelVec3;
	resolvedSunColor: CharacterJewelVec3;
	fillIntensity: number;
	fillSkyColor: CharacterJewelVec3;
	fillGroundColor: CharacterJewelVec3;
}

/** Shared GPU equations; the material and scene provider own texture sampling
 * and current primitive/View/TOD inputs. */
export const characterJewelNativeMath = /* glsl */ `
vec3 characterJewelSourceLight(vec3 primary, vec3 limited, float ready) {
  return abs(ready)>0.00001 && ready>=0.0 ? limited : primary;
}
float characterJewelPositivePower(float value, float exponent) {
  return value<=0.0 ? 0.0 : exp2(log2(value)*exponent);
}
vec3 characterJewelSourceNormal(vec2 rg, float flatness, mat3 frame,
    float nativeSign, float fixTwoSide, bool twoSided, vec4 normalOverride) {
  vec2 xy=rg*2.0-1.0;
  vec3 n=vec3(xy,sqrt(max(1.0-dot(xy,xy),0.0)));
  n=mix(n,vec3(0.0,0.0,1.0),flatness);
  float sign=twoSided?nativeSign:1.0;
  float fix=twoSided?mix(sign,1.0,fixTwoSide):1.0;
  n=normalize(n*fix*normalOverride.w+normalOverride.xyz);
  return normalize(frame*n)*sign;
}
vec3 characterJewelSourceRefractionDirection(vec2 rg, mat3 frame, vec3 view, float distortion) {
  vec2 xy=rg*2.0-1.0;
  vec3 n=vec3(xy,sqrt(max(1.0-dot(xy,xy),0.0)));
  return -normalize(view+frame*n*distortion);
}
vec3 characterJewelSourceHighlights(vec3 n, vec3 view, vec3 light, vec4 strip, vec4 sphere) {
  vec3 reflected=2.0*dot(n,view)*n-view;
  float stripAmount=characterJewelPositivePower(1.0-abs(dot(normalize(light+0.01),reflected)),strip.x);
  float sphereAmount=characterJewelPositivePower(clamp(dot(normalize(view+light),n),0.0,1.0),sphere.x);
  return stripAmount*strip.yzw+sphereAmount*sphere.yzw;
}
vec3 characterJewelSourceFill(float sourceNormalZ, vec3 sky, vec3 ground, float intensity, vec3 lightColor) {
  float t=clamp(sourceNormalZ+0.5,0.0,1.0);
  float blend=t*t*(3.0-2.0*t);
  return mix(ground,sky,blend)*intensity*min(length(max(lightColor,vec3(0.12))),1.0);
}
vec3 characterJewelSourceGlint(vec3 localCM, float maskGreen, float ndotv, float distanceBlend,
    float vertexFactor, float gameTime, int aaMethod, float globalFactor, float swapLightFactor,
    vec3 diffuse, vec4 material[39]) {
  vec4 a=vec4(material[11].x,maskGreen*material[10].w,material[11].yz);
  a=mix(a,a*material[12],distanceBlend);
  uvec3 cell=uvec3(ivec3(floor(localCM*a.x)));
  cell=cell*1664525u+1013904223u;
  cell.x+=cell.y*cell.z;
  cell.y+=cell.z*cell.x;
  cell.z+=cell.x*cell.y;
  cell.x+=cell.y*cell.z;
  cell.y+=cell.z*cell.x;
  cell.z+=cell.x*cell.y;
  vec3 random=vec3(cell>>16u)*(1.0/65536.0);
  vec3 gate=step(random.zxy,vec3(a.y));
  vec3 triangle=abs(fract(fract(random+a.w*gameTime)*ndotv*6.0)-0.5)*2.0;
  vec3 denominator=max(triangle*(triangle*a.z-triangle)+1.0,vec3(0.005));
  vec3 weights=a.z/(denominator*denominator*3.141592653589793)*gate;
  float intensity=dot(weights,weights)*mix(1.0,material[13].x,distanceBlend);
  if(aaMethod==9) intensity=min(intensity,50.0);
  float scale=intensity/max(intensity,0.001);
  float sign=intensity*inversesqrt(max(intensity*intensity,0.001));
  float result=intensity;
  if(aaMethod==5) result*=mix(material[13].w,mix(material[13].z,material[13].y,vertexFactor),globalFactor);
  if(aaMethod==1) result=min(sign*((swapLightFactor+1.0)*0.5*50.0+50.0),intensity*material[14].x);
  if(aaMethod==9) result=min(intensity,sign*material[14].y);
  if(aaMethod==11) result=min(max(intensity,0.001),99999.0)*scale;
  if(aaMethod==10) result=min(max(intensity,0.001),15.0)*scale;
  return result*diffuse*material[15].rgb;
}
vec3 characterJewelSourceHDR(vec3 sampleColor, float hueRadians, float desaturation) {
  vec3 axis=vec3(0.57735);
  vec3 center=axis*dot(axis,sampleColor);
  vec3 c=sampleColor-center;
  c=c*cos(hueRadians)+cross(axis,c)*sin(hueRadians)+center;
  return mix(c,vec3(dot(c,vec3(0.3,0.59,0.11))),desaturation);
}
vec3 characterJewelSourceColor(vec4 diffuse, vec3 twoUColor, vec3 refraction, vec3 reflection,
    vec3 bump, float ndotv, vec3 highlights, vec3 glint, vec4 material[39]) {
  vec3 base=clamp(twoUColor+material[9].x,0.0,1.0)*diffuse.rgb;
  refraction=characterJewelSourceHDR(refraction,material[15].w,material[16].z);
  refraction=vec3(characterJewelPositivePower(refraction.r,material[16].w),
    characterJewelPositivePower(refraction.g,material[16].w),characterJewelPositivePower(refraction.b,material[16].w));
  vec3 color=mix(base*refraction*material[17].xyz,base*material[18].xyz,diffuse.a*material[18].w);
  reflection=characterJewelSourceHDR(reflection,material[15].w,material[16].z);
  float edge=max(abs(1.0-max(ndotv,0.0)),0.0001);
  float amount=exp2(log2(edge)*material[19].x)*material[19].y+material[19].z;
  color+=reflection*amount*material[20].rgb*mix(vec3(1.0),base,material[20].a);
  color+=mix(bump.rrr,bump,material[21].z)*material[22].rgb*mix(vec3(1.0),base,material[22].a);
  return color+highlights*mix(vec3(1.0),base,material[10].z)+glint;
}
`;
