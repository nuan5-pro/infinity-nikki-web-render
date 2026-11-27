const glassInterior = /* glsl */ `
vec2 jewelGlassRotate(vec2 p, float turn) {
  float angle = turn*6.28318530718;
  return mat2(cos(angle),-sin(angle),sin(angle),cos(angle))*p;
}
vec3 jewelGlassEffect(vec4 texel, float phase, float huePhase) {
  float weight = abs(sin(phase*6.28318530718));
  vec3 rgb = texel.rgb*weight;
  float grey = dot(rgb,vec3(.3,.59,.11));
  return mix(rgb,vec3(grey),abs(sin(huePhase*6.28318530718))*jEffectHueShiftIntensity);
}
`;

export const fakeTransparentGlassCore = /* glsl */ `
mat3 frame = jewelFrame(normalize(vJewelNormal));
vec3 view = jewelView();
vec2 normalUV = vJewelUV0*jUV_Tiling_RG_Tiling_BA_Offset_.xy+jUV_Tiling_RG_Tiling_BA_Offset_.zw;
vec3 normal = jewelNormal(texture2D(jewelN,normalUV).rg,1.0-jBase_Normal_Intensity,frame);
vec3 interfaceNormal = normalize(mix(normal,frame[2],jRefractionFlatten));
float edge = jewelEdge(interfaceNormal,view,jFresnelRefractionExp);
float ratio = mix(jFresnelRefractionFracIn,1.0,edge)*jFresnelRefractionIntensity;
vec3 bent = normalize(mix(normalize(-view-interfaceNormal*jRefractionRatio),-normal,ratio));
float thickness = max(dot(interfaceNormal,view),0.0);
float thicknessTint = exp2(-thickness*jThickness_Darken);
vec3 interior = clamp(jewelCube(jewelS,bent,jewelScaleS,jFakeTransSharpness)-
  thicknessTint*jThickness_Opacity,0.0,1.0)*jSceneColorTint.rgb;

// The native sky-plane intersection is replaced by a view-plane displacement
// of the same clamped artist image, not a scene-color read.
vec2 interiorUV = (vJewelUV0-0.5)*(jInnerMaskUVScale/25.0) + jInnerTexOffset.xy;
interiorUV += vec2(dot(frame[0],bent),-dot(frame[1],bent))*jRefractionRatio;
vec4 inner = texture2D(jewelD,clamp(interiorUV,0.0,1.0));
if (any(lessThan(interiorUV,vec2(0.0))) || any(greaterThan(interiorUV,vec2(1.0)))) inner.a = 0.0;
interior = mix(interior,inner.rgb*jInnerTexTint.rgb,inner.a);
vec2 effectUV = interiorUV-0.5;
vec4 first = texture2D(jewelD1,effectUV*jEffectScaleOffset+0.5);
vec4 second = texture2D(jewelD1,jewelGlassRotate(effectUV*(jEffectScaleOffset+0.5*jEffectScale),jEffectRotateOffset)+0.5);
vec3 stars = jewelGlassEffect(first,0.0,0.0)+jewelGlassEffect(second,0.25,jEffectHueShiftOffset);
float starAlpha = second.a;
float blink = (sin((starAlpha+0.3)*6.28318530718)+jBlinkOffset)*jBlinkIntensity;
stars += starAlpha*blink*jInnerTexEffect_AlphaTint.rgb;
float radial = length(effectUV)*inversesqrt(jEffectRadius);
interior += stars*stars*(jEffectDensity > 0.0 ? exp(-pow(radial*jEffectDensity,4.0)) : 1.0);

vec4 mask = texture2D(jewelO,vJewelUV0);
float maskOpacity = clamp(mask.r+jMask_Opacity_intensity-1.0,0.0,1.0);
float thicknessOpacity = min(exp2(-thickness*jThickness),1.0);
float tintWeight = clamp(mix(max(jBase_Opacity-0.5,0.0),jThickness_Opacity,thicknessOpacity)+maskOpacity+jOpacity_Offset,0.0,1.0);
vec3 glass = mix(mix(interior,jTint_Color.rgb,tintWeight),jMask_Color.rgb,maskOpacity);
vec3 thicknessColor = mix(jThickness_Color.rgb,jTint_Color.rgb,1.0-thicknessOpacity);
glass = mix(glass,clamp(thicknessColor,0.0,1.0),jOpacity);
vec3 emission = glass*(1.0-jUseBaseColorTrans);
float flash = pow(clamp(sin(mask.a*6.28318530718)+jFlashOffset,0.0,1.0),jFlashPower);
emission += mask.b*flash*jEmissiveColor.rgb;

vec3 flowNormal = jewelNormal(texture2D(jewelN1,vJewelUV0*jFlowTexTiling.xy).rg,jFlowTexFlatten,frame);
float flowEdge = jewelEdge(flowNormal,view,jFresnel_Setting.x);
float ramp = smoothstep(jFresnel_Setting.z,jFresnel_Setting.z+jFresnel_Setting.w,
  mix(flowEdge,1.0,jFresnel_Setting.y));
vec3 low = mix(jFresnel_Color_Inner.rgb,jFresnel_Color_Mid.rgb,min(2.0*ramp,1.0));
vec3 high = mix(jFresnel_Color_Mid.rgb,jFresnel_Color_Outer.rgb,max(2.0*ramp-1.0,0.0));
vec3 jewelColor = max(emission+mix(low,high,ramp)*ramp,vec3(0.0))+clamp(glass*jUseBaseColorTrans,0.0,1.0);
`;

export const blueCrystalGlintCore = (translucent: boolean) => /* glsl */ `
vec2 glintUV = jewelUV(jGlint_TextureUVSelect)*jGlint_TextureTiling;
vec2 sparkleOffset = tangentView*jGlint_HeightRatio*(jGlint_TextureDepth-0.5);
vec2 a = texture2D(jewelD1,glintUV+sparkleOffset).rg;
vec3 nativeView = normalize(furnitureNativeWorld(transpose(mat3(viewMatrix))*view));
vec2 b = texture2D(jewelD1,glintUV+sparkleOffset+nativeView.xy*jGlint_ShiningSpeed).rg;
vec2 sparkle = a*b;
float glintMask = texture2D(jewelB,vJewelUV0).r;
vec3 sparkleRGB = (pow(max(sparkle.r,0.0),jGlint_Size1)*jGlint_Color1.rgb*jGlint_Color1.a+
  pow(max(sparkle.g,0.0),jGlint_Size2)*jGlint_Color2.rgb*jGlint_Color2.a)*glintMask;
float crystalFacing = max(dot(normal,view),0.0);
vec3 crystalLight = max(sparkleRGB*jGlint_TotalEmissiveControl,0.0);
jewelColor += crystalLight*(1.0+jGlint_TotalBaseColorControl)+body.rgb*max(jShinningPointIntensity,0.0);
${translucent ? `float jewelOpacity = clamp(jOpacicyFresnelBase+(1.0-jOpacicyFresnelBase)*
  pow(max(1.0-crystalFacing,0.0001),jOpacityFresnelExp),0.0,1.0);` : ''}
`;

export const jewelryOrnamentCore = (lines: boolean) => /* glsl */ `
mat3 frame = jewelFrame(normalize(vJewelNormal));
vec3 view = jewelView();
vec2 uv2u = vJewelUV1*vec2(jJewel_2U_TilingU,jJewel_2U_TilingV);
vec2 bodyUV = vJewelUV0*jJewel_D_Tiling*vec2(1.0,jJewel_D_Tiling_Y);
vec4 secondSample = texture2D(jewelT,uv2u);
vec4 bodySample = texture2D(jewelD,bodyUV);
${lines ? `
vec3 bodyNormal = jewelNormal(texture2D(jewelN,vJewelUV0*jJewel_N_Tiling).rg,0.0,frame);
vec3 secondNormal = jewelNormal(texture2D(jewelN1,uv2u).rg,1.0-jJewel_2UColor_N_Intensity,frame);
vec2 lineUV = vJewelUV0*jLine_TilingOffset.xy+jLine_TilingOffset.zw;
float lineWeight = texture2D(jewelB,vJewelUV2).r;
vec3 lineNormal = jewelNormal(texture2D(jewelN2,lineUV).rg,0.0,frame);
vec3 normal = normalize(mix(normalize(bodyNormal+secondNormal),lineNormal,lineWeight));` : `
// c809e7aa reorients the UV0 normal about the authored UV1 normal.
vec2 twoRG = texture2D(jewelN1,uv2u).rg*2.0-1.0;
vec2 bodyRG = texture2D(jewelN,vJewelUV0*jJewel_N_Tiling,-1.0).rg*2.0-1.0;
vec3 two = mix(vec3(0.0,0.0,1.0),vec3(twoRG*vec2(1.0,-1.0),sqrt(max(1.0-dot(twoRG,twoRG),0.0))),jJewel_2UColor_N_Intensity);
two.z += 1.0;
vec3 bodyDetail = vec3(bodyRG*vec2(-1.0,1.0),sqrt(max(1.0-dot(bodyRG,bodyRG),0.0)));
vec3 normal = normalize(frame*(two*dot(two,bodyDetail)-bodyDetail*two.z));`}
float edge = max(1.0-max(dot(normal,view),0.0),0.0001);
vec3 reflected = reflect(-view,normal);

float mask = texture2D(jewelM,vJewelUV1*vec2(jJewel_BlendMask_TilingU,jJewel_BlendMask_TilingV)).r;
float blend = clamp((1.0-clamp((mask-0.5)*max(jJewel_BlendMask_Contrast,0.0)+0.5+jJewel_BlendMask_Bias,0.0,1.0))*
  jJewel_ColorBlendStrength,0.0,1.0);
vec3 body = mix(bodySample.rgb,secondSample.rgb,blend);
vec3 matcap = texture2D(jewelC,normal.xy*vec2(.5,-.5)+.5).rgb*jJewel_MatcapColor.rgb;
vec3 strip = jJewel_StripSpecularColor.rgb*pow(max(1.0-abs(reflected.y),0.0),jJewel_StripSpecularWidth);
vec3 edgeLight = jJewel_EdgeLightColor.rgb*pow(edge,jJewel_EdgeLightRange);
vec4 srma = texture2D(jewelO,vJewelUV0);
float roughness = srma.g*jJewel_SRM_Adjust.g;
vec3 colour = body*(matcap+strip+edgeLight)*(1.0-roughness*jJewel_RoughnessOnSpec);
vec3 hdr = jewelPowPositive(jewelCube(jewelS,reflect(-view,frame[2]),jewelScaleS),jJewel_HDR_Attributes.r);
colour += body*(jJewel_D_Tint.rgb+hdr*jJewel_HDRColorTint.rgb*(0.1+0.9*edge*edge*edge));

vec2 causticsUV = jewelUV(jCaustics_SelectUV);
vec2 tangentView = vec2(dot(frame[0],view),-dot(frame[1],view));
vec2 flow = (texture2D(jewelO2,causticsUV*jCaustics_FlowmapTiling.xy).rg*2.0-1.0)*jCaustics_FlowmapIntensity;
causticsUV += tangentView*(jCaustics_Depth*0.05-0.025);
vec3 caustics = texture2D(jewelD2,causticsUV*jCaustics_Tiling_1.xy+flow).rgb+
  texture2D(jewelD2,causticsUV*jCaustics_Tiling_2.xy+flow).rgb;
vec3 emission = (colour*jJewel_Emissive+caustics*jCaustics_Color.rgb)*jEmissive_Day.rgb;
${lines ? `
vec3 line = texture2D(jewelD1,lineUV).rgb;
vec4 lineORM = texture2D(jewelO1,lineUV);
vec3 jewelColor = mix(max(colour+emission,0.0),
  max(line*(1.0-lineORM.g*jJewel_SRM_Adjust.g)+line*jLine_EmissiveColor.rgb,0.0),lineWeight);` : `
vec3 jewelColor = clamp(colour,0.0,1.0)+max(emission,0.0);`}
`;

export { glassInterior as jewelGlassInteriorDeclarations };
