import {
	DoubleSide, FrontSide, MeshBasicMaterial, MeshStandardMaterial, Vector3, Vector4, type Texture,
} from 'three';
import { getEditorMaterialPreviewContext } from '../jewel/characterJewelPreview.js';
import { JEWEL_HEIGHT_ATTRIBUTE } from '../jewel/jewelGeometry.js';
import { cloneTextureInput, type TextureInput } from '../textureInputs.js';

type Family = 'cornea' | 'iris' | 'lash';
type EyeTexture = Pick<TextureInput, 'addressX' | 'addressY' | 'mipmaps' | 'nearest'> & { parameter: string; sRGB: boolean };

export interface FurnitureGameplayEye {
	version: 1;
	family: Family;
	blend: 'masked' | 'translucent';
	twoSided: boolean;
	alphaCutoff: number;
	requiredUV: number[];
	scalars: Record<string, number>;
	colors: Record<string, [number, number, number, number]>;
	textures: Record<string, EyeTexture>;
}

const contracts = {
	cornea: {
		roles: ['M'], scalars: ['blur'], colors: ['uvTransform', 'shadow'],
	},
	iris: {
		roles: ['D', 'D1', 'D2', 'N', 'O', 'O1', 'C', 'T1', 'B'],
		scalars: ['scale', 'scaleX', 'pupilScale', 'bias', 'rough', 'emit', 'flowEmit', 'maskIntensity', 'fadeStart', 'fadeEnd', 'normalStrength'],
		colors: ['irisBase', 'irisOffset', 'irisTint', 'brightness', 'scleraColor', 'scleraLight', 'scleraDark', 'rim', 'flowColor',
			'flowMaskUV', 'flowEmiUV', 'flash', 'specLight', 'specOffset', 'mainSpec', 'bottomSpec', 'sideSpec', 'caustic',
			'reflection', 'reflectOffset', 'reflectColor'],
	},
	lash: {
		roles: ['O', 'O1', 'N', 'B'],
		scalars: ['strength', 'opacity', 'ao', 'selfShadow', 'rimPower', 'haloZ', 'haloSize', 'haloPower', 'secondZ', 'viewShift',
			'idShift', 'noiseScale', 'noiseShift', 'gaps', 'glowSplit', 'emitAO', 'topScale', 'sideScale', 'vertexBlue'],
		colors: ['tip', 'root', 'aoTint', 'rimTint', 'halo1', 'halo2'],
	},
};

export function readFurnitureGameplayEye(value: unknown): FurnitureGameplayEye | null {
	if (!value || typeof value !== 'object') return null;
	const p = value as FurnitureGameplayEye;
	if (p.version !== 1 || !Object.hasOwn(contracts, p.family) || typeof p.twoSided !== 'boolean' ||
		p.blend !== (p.family === 'iris' ? 'masked' : 'translucent') || !Number.isFinite(p.alphaCutoff) || p.alphaCutoff < 0 || p.alphaCutoff > 1 ||
		!Array.isArray(p.requiredUV) || p.requiredUV.join(',') !== (p.family === 'iris' ? '0' : '0,1')) return null;
	const c = contracts[p.family];
	if (!c.scalars.every(k => Number.isFinite(p.scalars?.[k])) ||
		!c.colors.every(k => {
			const v = p.colors?.[k];
			return Array.isArray(v) && v.length === 4 && v.every(Number.isFinite);
		}) || !c.roles.every(k => {
		const t = p.textures?.[k];
		return t && typeof t.parameter === 'string' && typeof t.sRGB === 'boolean' &&
				['TA_Wrap', 'TA_Clamp', 'TA_Mirror'].includes(t.addressX ?? '') &&
				['TA_Wrap', 'TA_Clamp', 'TA_Mirror'].includes(t.addressY ?? '') && typeof t.mipmaps === 'boolean' && typeof t.nearest === 'boolean';
	})) return null;
	return p;
}

// Cornea's skin VS forwards UV0/1 unchanged; its PS reads G=shadow,
// B=scene blur radius, A=shadow picking override. The compositor supplies
// the unblurred background implicitly when the overlay is alpha blended.
const cornea = /* glsl */ `
void eyeEvaluate() {
	vec2 uv=(eyeUV.zw+e_uvTransform.xy)*e_uvTransform.zw;
	vec4 m=texture2D(eyeM,uv);
	vec2 footprint=(abs(dFdx(uv))+abs(dFdy(uv)))*m.b*e_blur;
	float shadow=.5*m.g+.25*(texture2D(eyeM,uv+footprint).g+texture2D(eyeM,uv-footprint).g);
	eyeColor=e_shadow.rgb;
	eyeAlpha=clamp(shadow*e_shadow.a,0.0,1.0);
}
`;

const lit = /* glsl */ `
varying vec3 eyeViewPos, eyeViewNormal;
uniform vec3 eyeLight;
uniform float eyeClock;
vec3 eyeN, eyeEmission;
float eyeRough;
mat3 eyeFrame(vec3 n) {
	vec3 dx=dFdx(eyeViewPos), dy=dFdy(eyeViewPos);
	vec2 du=dFdx(eyeUV.xy), dv=dFdy(eyeUV.xy);
	vec3 t=cross(dy,n)*du.x+cross(n,dx)*dv.x;
	vec3 b=cross(dy,n)*du.y+cross(n,dx)*dv.y;
	float scale=max(dot(t,t),dot(b,b));
	if (scale<1.e-12) {
		t=normalize(cross(abs(n.z)>.9?vec3(0,1,0):vec3(0,0,1),n));
		return mat3(t,cross(n,t),n);
	}
	return mat3(t*inversesqrt(scale),b*inversesqrt(scale),n);
}
vec3 eyeDecode(vec2 rg,float strength) {
	vec2 n=rg*2.0-1.0;
	return normalize(vec3(n*strength,sqrt(max(1.0-dot(n,n),.00001))));
}
`;

const iris = /* glsl */ `
void eyeEvaluate() {
	vec2 uv=eyeUV.xy, centered=uv-.5;
	vec3 n=normalize(eyeViewNormal);
	mat3 basis=eyeFrame(n);
	vec3 view=isOrthographic?vec3(0,0,1):normalize(-eyeViewPos);
	vec2 tv=vec2(dot(view,basis[0]),dot(view,basis[1]));
	vec2 size=e_irisBase.y*(e_scale+1.0)*vec2(1.0+e_scaleX,1.0);
	vec2 irisUV=.5+centered/size;
	float parallax=clamp((1.0-2.0*length(centered/(size*e_irisOffset.z)))/max(1.0-e_irisOffset.w,.00001),0.0,1.0);
	irisUV+=tv*parallax*e_irisOffset.y;
	vec2 pupilUV=.5+centered/(size*((1.0+e_pupilScale)*e_irisBase.x))+tv*e_irisOffset.x;
	float mask=clamp((1.0-2.0*length(centered/size))/max(1.0-e_irisBase.z,.00001),0.0,1.0);
	vec4 iris=texture2D(eyeD,irisUV,e_bias);
	vec3 pupil=texture2D(eyeD1,pupilUV,e_bias).rgb;
	float daylight=clamp(dot(n,eyeLight)*.5+.5,0.0,1.0);
	vec3 sclera=texture2D(eyeD2,uv).rgb*e_scleraColor.rgb*mix(e_scleraDark.rgb,e_scleraLight.rgb,daylight);
	vec3 base=mix(sclera,pupil*iris.rgb*e_irisTint.rgb*mix(e_brightness.y,e_brightness.x,daylight),mask);

	vec2 centeredIris=irisUV-.5;
	vec2 polar=vec2(length(centeredIris),dot(centeredIris,centeredIris)>.00000001?atan(centeredIris.y,centeredIris.x):0.0);
	vec2 maskUV=(polar-eyeClock*e_flowMaskUV.zw)*vec2(e_flowMaskUV.x,e_flowMaskUV.y/6.2831853);
	vec2 noiseUV=(polar-eyeClock*e_flowEmiUV.zw)*vec2(e_flowEmiUV.x,e_flowEmiUV.y/6.2831853);
	float noise=texture2D(eyeB,noiseUV).r*clamp(texture2D(eyeB,maskUV).g*e_maskIntensity+1.0-e_maskIntensity,0.0,1.0);
	vec3 flow=base*e_flowColor.rgb*e_flowColor.a*noise*mask*clamp((polar.x-e_fadeStart)/(e_fadeEnd-e_fadeStart),0.0,1.0);

	eyeN=normalize(basis*eyeDecode(texture2D(eyeNMap,irisUV).rg,e_normalStrength*mask));
	float facing=clamp(dot(view,n),0.0,1.0);
	vec3 rim=iris.rgb*pow(1.0-facing,8.0)*clamp(2.0*(1.0-length(centered)/max(e_rim.x,.00001)),0.0,1.0);
	vec3 highlights=rim*mix(e_rim.z,e_rim.y,daylight);
	// A zero flash scale has no finite footprint; retain the static phase at the texture origin.
	vec2 flashUV=abs(e_flash.x)>.00001?.5+centered/e_flash.x+tv*e_flash.y:vec2(0);
	highlights+=texture2D(eyeT1,flashUV,e_bias).rgb*mix(e_flash.w,e_flash.z,daylight);
	vec4 spark=vec4(texture2D(eyeO,uv+e_mainSpec.xy+tv*e_specOffset.x,e_bias).r,
		texture2D(eyeO,uv+e_bottomSpec.xy+tv*e_specOffset.y,e_bias).g,
		texture2D(eyeO,uv+vec2(e_sideSpec.x,-e_sideSpec.y)+tv*e_specOffset.z,e_bias).b,
		texture2D(eyeO,uv+tv*e_specOffset.w,e_bias).a);
	highlights+=dot(spark,vec4(mix(1.0,e_mainSpec.z,daylight),1,1,1))*e_specLight.rgb*daylight;
	vec2 gb=texture2D(eyeO1,irisUV,e_bias).gb;
	highlights+=gb.x*gb.y*e_caustic.rgb*mask*mix(e_caustic.w,1.0,max(dot(eyeN,eyeLight),0.0));
	vec2 reflectUV=.5+centered/e_reflection.x+e_reflectOffset.xy+tv*e_reflection.y;
	highlights+=texture2D(eyeC,reflectUV,e_bias).rgb*e_reflectColor.rgb*mix(e_reflection.z,1.0,daylight);
	eyeColor=clamp(base+highlights*(1.0-e_emit)+flow*(1.0-e_flowEmit),0.0,1.0);
	eyeEmission=highlights*e_emit+flow*e_flowEmit;
	eyeRough=mix(e_rough,1.0,mask);
	// The depth shader clips actor/plane dissolve, not the pupil/iris textures.
	eyeAlpha=1.0;
}
`;

const lash = /* glsl */ `
varying float eyeLocalHeight;
void eyeEvaluate() {
	vec2 uv=eyeUV.xy;
	vec4 mask=texture2D(eyeO,uv), aux=texture2D(eyeO1,eyeUV.zw);
	vec3 n=normalize(eyeViewNormal);
	if (!gl_FrontFacing) n=-n;
	eyeN=normalize(eyeFrame(n)*eyeDecode(texture2D(eyeNMap,uv).rg,e_strength));
	vec3 view=isOrthographic?vec3(0,0,1):normalize(-eyeViewPos);
	float facing=abs(dot(view,eyeN));
	float ao=mix(1.0,mix(1.0,mask.g,e_vertexBlue),e_ao)*mix(1.0,aux.r,e_selfShadow);
	vec3 base=e_tip.rgb*mix(e_root.rgb,vec3(1),mask.b)*mix(e_aoTint.rgb,vec3(1),ao);
	vec2 shift=texture2D(eyeB,uv*vec2(1,e_noiseScale)).rg;
	float center=e_haloZ+e_viewShift*dot(view,eyeN)+(shift.r-.5)*2.0*e_noiseShift+(aux.a-.5)*2.0*e_idShift;
	float width=max(.0001,e_haloSize*mix(1.0,e_topScale,clamp(.666667*(view.y+.5),0.0,1.0))*mix(e_sideScale,1.0,facing));
	float first=pow(max(0.0,1.0-abs(eyeLocalHeight-center)/width),e_haloPower);
	float second=pow(max(0.0,1.0-abs(eyeLocalHeight-center-e_secondZ)/width),e_haloPower);
	vec3 glow=(first*e_halo1.rgb+second*e_halo2.rgb)*mix(1.0,shift.g,e_gaps)*base;
	glow+=e_rimTint.rgb*pow(max(0.0,1.0-facing),e_rimPower)*base;
	glow*=mix(1.0,aux.r,e_emitAO);
	eyeColor=clamp(base+glow*e_glowSplit,0.0,1.0);
	eyeEmission=glow*(1.0-e_glowSplit);
	eyeRough=aux.b;
	eyeAlpha=clamp(mask.r*e_opacity,0.0,1.0);
}
`;

export function createGameplayEyeMaterial(p: FurnitureGameplayEye, sources: Partial<Record<string, Texture | null>>) {
	if (!readFurnitureGameplayEye(p)) throw new Error('[GameplayEye] invalid profile');
	const cfg = contracts[p.family];
	const side = p.twoSided ? DoubleSide : FrontSide;
	const transparent = p.blend === 'translucent';
	const material = p.family === 'cornea'
		? new MeshBasicMaterial({ side, transparent, depthWrite: false })
		: new MeshStandardMaterial({
			side,
			transparent,
			depthWrite: !transparent,
			alphaTest: p.family === 'lash' ? (p.alphaCutoff > 0 ? p.alphaCutoff : 0.3333) : (transparent ? 0 : p.alphaCutoff),
		});
	material.forceSinglePass = true;
	material.userData.gameplayEye = p;

	const uniforms: Record<string, { value: unknown }> = {};
	let decl = '';
	const maps: Texture[] = [];
	const texturesByRole: Partial<Record<string, Texture>> = {};
	if (!cfg.roles.every(k => sources[k]?.isTexture)) throw new Error('[GameplayEye] missing source texture');
	for (const k of cfg.roles) {
		const t = p.textures[k]!;
		const texture = cloneTextureInput(sources[k]!, { ...t, images: [], srgb: t.sRGB, usage: 'data' });
		texture.flipY = false;
		texture.needsUpdate = true;
		maps.push(texture);
		texturesByRole[k] = texture;
		const key = k === 'N' ? 'eyeNMap' : `eye${k}`;
		uniforms[key] = { value: texture };
		decl += `uniform sampler2D ${key};\n`;
	}
	if (material instanceof MeshStandardMaterial && material.alphaTest > 0) {
		if (texturesByRole.D) material.map = texturesByRole.D;
		else if (p.family === 'lash' && texturesByRole.O) material.alphaMap = texturesByRole.O;
	}
	for (const k of cfg.scalars) {
		uniforms[`e_${k}`] = { value: p.scalars[k] };
		decl += `uniform float e_${k};\n`;
	}
	for (const k of cfg.colors) {
		uniforms[`e_${k}`] = { value: new Vector4(...p.colors[k]!) };
		decl += `uniform vec4 e_${k};\n`;
	}
	const light = new Vector3();
	uniforms.eyeClock = { value: 0 };
	uniforms.eyeLight = { value: light };
	const secondaryUV = p.requiredUV.includes(1);
	const flowActive = p.family === 'iris' && p.colors.flowColor![3] !== 0 &&
		p.colors.flowColor!.slice(0, 3).some(v => v !== 0) &&
		[p.colors.flowMaskUV!, p.colors.flowEmiUV!].some(v => v[2] !== 0 || v[3] !== 0);
	material.onBeforeRender = (renderer, scene, camera, geometry, object) => {
		const n = geometry.getAttribute('position').count;
		for (const uv of p.requiredUV) {
			const a = geometry.getAttribute(uv === 0 ? 'uv' : 'uv1');
			if (a?.count !== n || a.itemSize !== 2) throw new Error(`[GameplayEye] missing UV${uv}`);
		}
		if (p.family === 'lash' && geometry.getAttribute(JEWEL_HEIGHT_ATTRIBUTE)?.count !== n) throw new Error('[GameplayEye] missing source height');
		if (p.family !== 'iris') return;
		const context = getEditorMaterialPreviewContext(renderer, scene);
		light.fromArray(context.lighting().primaryDirection).transformDirection(camera.matrixWorldInverse);
		uniforms.eyeClock!.value = context.clock();
		if (flowActive && object.visible && !renderer.getRenderTarget()) context.draw();
	};
	material.onBeforeCompile = shader => {
		const isLit = p.family !== 'cornea';
		Object.assign(shader.uniforms, uniforms);
		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', `#include <common>
varying vec4 eyeUV;
${secondaryUV ? '#ifndef USE_UV1\nattribute vec2 uv1;\n#endif' : ''}
${isLit ? 'varying vec3 eyeViewPos, eyeViewNormal;' : ''}
${p.family === 'lash' ? `attribute float ${JEWEL_HEIGHT_ATTRIBUTE}; varying float eyeLocalHeight;` : ''}`)
			.replace('#include <project_vertex>', `#include <project_vertex>
eyeUV=vec4(uv,${secondaryUV ? 'uv1' : 'vec2(0)'});
${isLit ? 'eyeViewPos=mvPosition.xyz; eyeViewNormal=transformedNormal;' : ''}
${p.family === 'lash' ? `eyeLocalHeight=${JEWEL_HEIGHT_ATTRIBUTE};` : ''}`);
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', `#include <common>
varying vec4 eyeUV; vec3 eyeColor; float eyeAlpha;
${decl}${isLit ? lit : ''}${p.family === 'iris' ? iris : p.family === 'lash' ? lash : cornea}`)
			.replace('#include <map_fragment>', 'eyeEvaluate();diffuseColor=vec4(eyeColor,eyeAlpha);')
			.replace('#include <color_fragment>', '');
		if (p.family === 'lash') shader.fragmentShader = shader.fragmentShader
			.replace('#include <alphamap_fragment>', '')
			.replace('#include <alphatest_fragment>', '');
		if (isLit) shader.fragmentShader = shader.fragmentShader
			.replace('#include <normal_fragment_maps>', 'normal=eyeN;')
			.replace('#include <roughnessmap_fragment>', 'float roughnessFactor=eyeRough;')
			.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance=eyeEmission;');
	};
	material.customProgramCacheKey = () => `gameplay-eye-v1:${p.family}`;
	material.addEventListener('dispose', () => maps.forEach(texture => texture.dispose()));
	return material;
}
