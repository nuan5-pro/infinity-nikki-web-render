export const intStaticMeshCurrentMath = /* glsl */ `
float intStaticGlintShape(float phase,float width){
  float denominator=phase*phase*(width-1.0)+1.0;
  float shape=width/(denominator*denominator*3.142);shape*=shape;return shape*shape;
}
float intStaticGlintEdge(float ndotv,float scale){float x=1.0-ndotv;x*=x;return clamp(x*x*scale,0.0,1.0);}
vec3 intStaticPositivePow(vec3 c,float e) {
  return vec3(c.x<=0.0?0.0:exp2(log2(c.x)*e),c.y<=0.0?0.0:exp2(log2(c.y)*e),c.z<=0.0?0.0:exp2(log2(c.z)*e));
}
vec2 intStaticMatcapUV(vec3 view,vec3 normal) {
  return vec2(view.x*normal.z-view.z*normal.x,view.z*normal.y-view.y*normal.z)*.5+.5;
}
vec3 intStaticRNM(vec2 baseRG,vec2 detailRG,vec4 m0,vec4 m1) {
  vec2 base=baseRG*2.0-1.0,detail=detailRG*2.0-1.0;
  vec3 a=vec3(base*m0.y,sqrt(max(1.0-dot(base,base),0.0))+1.0);
  vec3 b=vec3(-detail*m1.z,sqrt(1.0-min(dot(detail*m1.w,detail*m1.w),1.0)));
  return a*dot(a,b)-a.z*b;
}
`;
