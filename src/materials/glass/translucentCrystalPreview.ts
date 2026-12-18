import {
	BasicShadowMap,
	Color,
	DirectionalLight,
	Matrix4,
	OneFactor,
	OneMinusSrcAlphaFactor,
	PCFShadowMap,
	RGFormat,
	ShaderChunk,
	Vector2,
	Vector3,
	VSMShadowMap,
	ZeroFactor,
	type MeshBasicMaterial,
	type Scene,
	type Texture,
	type WebGLRenderer,
} from 'three';
import {
	createTranslucentCrystalMaterial,
	type FurnitureTranslucentCrystal,
	type TranslucentCrystalLighting,
	type TranslucentCrystalPreviewShadow,
} from './translucentCrystalShader.js';
import { registerMaterialFinalizer } from '../../runtime/materialPreparation.js';

export interface TranslucentCrystalPreviewDomain {
	version: 1;
	dayNight: number;
	jewelryStrength: number;
	materialTextureMipBias: number;
	collectionStateId: string;
}

export interface TranslucentCrystalPreviewOptions {
	renderer: WebGLRenderer;
	scene: Scene;
	domain: TranslucentCrystalPreviewDomain;
	/** Explicit selection when the scene has multiple visible shadow-casting suns. */
	light?: DirectionalLight;
}

export function readTranslucentCrystalPreviewDomain(value: unknown): TranslucentCrystalPreviewDomain | null {
	if (!value || typeof value !== 'object') return null;

	const domain = value as TranslucentCrystalPreviewDomain;
	return domain.version === 1 &&
		Number.isFinite(domain.dayNight) &&
		domain.dayNight >= -1 &&
		domain.dayNight <= 1 &&
		Number.isFinite(domain.jewelryStrength) &&
		domain.jewelryStrength >= 0 &&
		domain.jewelryStrength <= 1 &&
		Number.isFinite(domain.materialTextureMipBias)
		? domain
		: null;
}

// Saved UE world Location.X/Y/Z stays local X/Y/Z; matrixTransform applies the
// scene parent Scale(1,-1,1). Asset-local CUE/geometry baking is a separate frame.
export function crystalEditorDirectionToNative(direction: Vector3, target = new Vector3()): Vector3 {
	return target.set(direction.x, -direction.y, direction.z);
}

const rendererCanvasAlpha = new WeakMap<WebGLRenderer, boolean>();

function hasCanvasAlpha(renderer: WebGLRenderer): boolean {
	let alpha = rendererCanvasAlpha.get(renderer);
	if (alpha === undefined) {
		alpha = renderer.getContext?.()?.getContextAttributes?.()?.alpha === true;
		rendererCanvasAlpha.set(renderer, alpha);
	}
	return alpha;
}

/** UE destination-alpha transmittance is not transparent-canvas opacity. The
 * preview adapts only target alpha; source RGB/coverage and offscreen ABI stay. */
export function applyCrystalPreviewTargetAlpha(material: MeshBasicMaterial, renderer: WebGLRenderer): void {
	const canvasOpacity = !renderer.getRenderTarget() && hasCanvasAlpha(renderer);
	material.blendSrcAlpha = canvasOpacity ? OneFactor : ZeroFactor;
	material.blendDstAlpha = OneMinusSrcAlphaFactor;
}

const frameLightCache = new WeakMap<WebGLRenderer, { frame: number; scene: Scene; light: DirectionalLight | null }>();

function cachedDirectionalLight(
	renderer: WebGLRenderer,
	scene: Scene,
	requested?: DirectionalLight,
): DirectionalLight | null {
	if (requested) return requested.visible && requested.castShadow ? requested : null;

	const frame = renderer.info?.render?.frame ?? -1;
	const cached = frameLightCache.get(renderer);
	if (cached && cached.frame === frame && cached.scene === scene) return cached.light;

	let found: DirectionalLight | null = null;
	scene.traverseVisible((object) => {
		if (!found && object instanceof DirectionalLight && object.castShadow) found = object;
	});
	frameLightCache.set(renderer, { frame, scene, light: found });
	return found;
}

let cachedShadowKernel: string | undefined;

/** Use the installed renderer's actual directional shadow filtering equation. */
export function crystalPreviewShadowKernel(): string {
	if (cachedShadowKernel !== undefined) return cachedShadowKernel;

	const chunk = ShaderChunk.shadowmap_pars_fragment;
	const start = chunk.indexOf('\t#if defined( SHADOWMAP_TYPE_PCF )', chunk.indexOf('uniform PointLightShadow'));
	const end = chunk.indexOf('\t#if NUM_POINT_LIGHT_SHADOWS > 0', start);
	if (start < 0 || end < 0) throw new Error('[ModelManager][Crystal] unreviewed renderer shadow chunk');

	cachedShadowKernel = chunk
		.slice(start, end)
		.split('SHADOWMAP_TYPE_PCF')
		.join('CRYSTAL_PREVIEW_PCF')
		.split('SHADOWMAP_TYPE_VSM')
		.join('CRYSTAL_PREVIEW_VSM')
		.split('USE_REVERSED_DEPTH_BUFFER')
		.join('CRYSTAL_PREVIEW_REVERSED_DEPTH')
		.split('getShadow(')
		.join('crystalPreviewGetShadow(')
		.split('interleavedGradientNoise')
		.join('crystalPreviewGradientNoise')
		.split('vogelDiskSample')
		.join('crystalPreviewVogelDiskSample');
	return cachedShadowKernel;
}

const shadowVertexDeclarations =
	'uniform mat4 crystalPreviewShadowMatrix;\nuniform float crystalPreviewNormalBias;\nvarying vec4 vCrystalPreviewShadowCoord;\n';

const shadowVertexBody = /* glsl */ `
vec4 crystalPreviewWorld=vec4(transformed,1.0);
#ifdef USE_INSTANCING
crystalPreviewWorld=instanceMatrix*crystalPreviewWorld;
#endif
crystalPreviewWorld=modelMatrix*crystalPreviewWorld;
vec3 crystalPreviewWorldNormal=inverseTransformDirection(transformedNormal,viewMatrix);
vCrystalPreviewShadowCoord=crystalPreviewShadowMatrix*(crystalPreviewWorld+vec4(crystalPreviewWorldNormal*crystalPreviewNormalBias,0.0));
`;

function buildShadowFragment(shadowType: number, reversed: boolean, shadowsEnabled: boolean): string {
	if (!shadowsEnabled) return 'float crystalPreviewShadow() { return 1.0; }';

	const defines = [
		shadowType === PCFShadowMap ? '#define CRYSTAL_PREVIEW_PCF' : '',
		shadowType === VSMShadowMap ? '#define CRYSTAL_PREVIEW_VSM' : '',
		reversed ? '#define CRYSTAL_PREVIEW_REVERSED_DEPTH' : '',
	].join('\n');

	return [
		defines,
		'varying vec4 vCrystalPreviewShadowCoord;',
		`uniform ${shadowType === PCFShadowMap ? 'sampler2DShadow' : 'sampler2D'} crystalPreviewShadowMap;`,
		'uniform vec2 crystalPreviewShadowSize;',
		'uniform float crystalPreviewShadowBias,crystalPreviewShadowRadius,crystalPreviewShadowIntensity,crystalPreviewShadowEnabled;',
		crystalPreviewShadowKernel(),
		'float crystalPreviewShadow() {',
		'if (crystalPreviewShadowEnabled < 0.5) return 1.0;',
		'return crystalPreviewGetShadow(crystalPreviewShadowMap,crystalPreviewShadowSize,crystalPreviewShadowIntensity,crystalPreviewShadowBias,crystalPreviewShadowRadius,vCrystalPreviewShadowCoord);',
		'}',
	].join('\n');
}

function createPreviewCrystalMaterialInternal(
	profile: FurnitureTranslucentCrystal,
	sources: Partial<Record<string, Texture | null>>,
	domain: TranslucentCrystalPreviewDomain,
	initialRenderer?: WebGLRenderer,
	initialScene?: Scene,
	requestedLight?: DirectionalLight,
): MeshBasicMaterial {
	const position = new Vector3();
	const target = new Vector3();
	const direction = new Vector3();
	const color = new Color();
	const nativeLightDirection = new Vector3(0, 0, 1);
	const nativeLightColor = new Vector3(1, 1, 1);

	let shadowType: number = initialRenderer?.shadowMap.type ?? PCFShadowMap;
	let reversed = Boolean(initialRenderer?.capabilities?.reversedDepthBuffer);
	let shadowsEnabled = Boolean(initialRenderer?.shadowMap.enabled);

	const uniforms = {
		crystalPreviewShadowMap: { value: null as Texture | null },
		crystalPreviewShadowMatrix: { value: new Matrix4() },
		crystalPreviewShadowSize: { value: new Vector2(1, 1) },
		crystalPreviewShadowBias: { value: 0 },
		crystalPreviewNormalBias: { value: 0 },
		crystalPreviewShadowRadius: { value: 1 },
		crystalPreviewShadowIntensity: { value: 1 },
		crystalPreviewShadowEnabled: { value: 0 },
	};

	const updateLightFrom = (light: DirectionalLight | null) => {
		if (!light) return;
		light.updateWorldMatrix(true, false);
		light.target.updateWorldMatrix(true, false);
		light.getWorldPosition(position);
		light.target.getWorldPosition(target);
		direction.subVectors(position, target);
		if (direction.lengthSq() > 0) {
			crystalEditorDirectionToNative(direction.normalize(), nativeLightDirection);
		}
		color.copy(light.color).multiplyScalar(Math.max(0, light.intensity));
		nativeLightColor.set(color.r, color.g, color.b);
	};

	if (initialRenderer && initialScene) {
		updateLightFrom(cachedDirectionalLight(initialRenderer, initialScene, requestedLight));
	}

	const syncRendererConfig = (renderer: WebGLRenderer) => {
		const nextType = renderer.shadowMap.type;
		const nextReversed = Boolean(renderer.capabilities?.reversedDepthBuffer);
		const nextEnabled =
			renderer.shadowMap.enabled &&
			(nextType === BasicShadowMap || nextType === PCFShadowMap || nextType === VSMShadowMap);
		if (nextType !== shadowType || nextReversed !== reversed || nextEnabled !== shadowsEnabled) {
			shadowType = nextType;
			reversed = nextReversed;
			shadowsEnabled = nextEnabled;
			material.needsUpdate = true;
		}
	};

	const shadow: TranslucentCrystalPreviewShadow = {
		kind: 'editor-directional-shadow',
		get programKey() {
			return `editor-shadow-${shadowType}-${reversed}-${shadowsEnabled}`;
		},
		uniforms,
		get vertexDeclarations() {
			return shadowsEnabled ? shadowVertexDeclarations : '';
		},
		get vertexBody() {
			return shadowsEnabled ? shadowVertexBody : '';
		},
		get fragment() {
			return buildShadowFragment(shadowType, reversed, shadowsEnabled);
		},
		update(renderer, scene) {
			syncRendererConfig(renderer);
			const light = cachedDirectionalLight(renderer, scene, requestedLight);
			updateLightFrom(light);

			const map = light?.shadow.map;
			const texture = map?.texture.format === RGFormat ? map.texture : (map?.depthTexture ?? map?.texture);
			const ready = Boolean(
				shadowsEnabled &&
				light &&
				map &&
				texture &&
				(shadowType !== PCFShadowMap || (map.depthTexture && map.depthTexture.compareFunction !== null)),
			);

			if (ready) {
				uniforms.crystalPreviewShadowEnabled.value = 1;
				uniforms.crystalPreviewShadowMap.value = texture!;
				uniforms.crystalPreviewShadowMatrix.value.copy(light!.shadow.matrix);
				uniforms.crystalPreviewShadowSize.value.set(map!.width, map!.height);
				uniforms.crystalPreviewShadowBias.value = light!.shadow.bias;
				uniforms.crystalPreviewNormalBias.value = light!.shadow.normalBias;
				uniforms.crystalPreviewShadowRadius.value = light!.shadow.radius;
				uniforms.crystalPreviewShadowIntensity.value = light!.shadow.intensity;
			} else {
				uniforms.crystalPreviewShadowEnabled.value = 0;
				uniforms.crystalPreviewShadowMap.value = null;
			}

			applyCrystalPreviewTargetAlpha(material, renderer);
		},
	};

	const lighting: TranslucentCrystalLighting = {
		nativeLightDirection,
		nativeLightColor,
		shadow,
		dayNight: domain.dayNight,
		jewelryStrength: domain.jewelryStrength,
		materialTextureMipBias: domain.materialTextureMipBias,
	};

	const material = createTranslucentCrystalMaterial(profile, sources, lighting);
	if (!initialRenderer) {
		registerMaterialFinalizer(material, (renderer, scene) => {
			syncRendererConfig(renderer);
			updateLightFrom(cachedDirectionalLight(renderer, scene, requestedLight));
		});
	}
	return material;
}

export function createTranslucentCrystalPreviewMaterial(
	profile: FurnitureTranslucentCrystal,
	sources: Partial<Record<string, Texture | null>>,
	options: TranslucentCrystalPreviewOptions,
): MeshBasicMaterial {
	if (!readTranslucentCrystalPreviewDomain(options.domain)) throw new Error('[ModelManager][Crystal] evidenced static preview domain required');

	return createPreviewCrystalMaterialInternal(
		profile,
		sources,
		options.domain,
		options.renderer,
		options.scene,
		options.light,
	);
}

export function createDeferredTranslucentCrystalPreviewMaterial(
	profile: FurnitureTranslucentCrystal,
	sources: Partial<Record<string, Texture | null>>,
): MeshBasicMaterial {
	if (!readTranslucentCrystalPreviewDomain(profile.preview)) throw new Error('[ModelManager][Crystal] source preview domain missing');

	return createPreviewCrystalMaterialInternal(profile, sources, profile.preview!);
}
