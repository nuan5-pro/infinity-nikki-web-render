import {
	WebGLRenderTarget,
	Scene,
	OrthographicCamera,
	PlaneGeometry,
	ShaderMaterial,
	Mesh,
	Color,
	NearestFilter,
	InstancedMesh,
	DoubleSide,
	DynamicDrawUsage,
	Sphere,
	Vector3,
	CustomBlending,
	MaxEquation,
	OneFactor,
	Matrix4,
	type WebGLRenderer,
	type Camera,
} from 'three';
import { nextInstancedPoolCapacity } from './instanceCapacity.js';

const MODEL_FALLBACK_MESH_KEY = '-1';

const SELECTED_COLOR = new Color(0x60a5fa);
const HOVER_COLOR = new Color(0xf59e0b);

/** Render constant-pixel outlines from an offscreen selection mask. */
export function createSelectionOutline() {
	const scratchColor = new Color();
	const clearColorScratch = new Color();
	const rtOptions = {
		minFilter: NearestFilter,
		magFilter: NearestFilter,
		depthBuffer: false,
		stencilBuffer: false,
	};
	// Size offscreen targets to the drawing buffer during rendering.
	const maskRT = new WebGLRenderTarget(1, 1, rtOptions);
	const horizRT = new WebGLRenderTarget(1, 1, rtOptions);

	const maskScene = new Scene();

	const maskMeshMap = new Map<string, InstancedMesh>();
	// Source instance indices in packed mask-slot order (1=selected, 2=hover).
	let maskStateByKey = new Map<string, Map<number, number>>();
	const maskMatrix = new Matrix4();

	// Encode selection in R and hover in G. Depth stays independent of scene occlusion.
	const maskMaterial = new ShaderMaterial({
		vertexShader: `
        varying vec3 vInstanceColor;
        void main() {
          // Instance colors carry the mask state when available.
          #ifdef USE_INSTANCING_COLOR
            vInstanceColor = instanceColor;
          #else
            vInstanceColor = vec3(0.0);
          #endif
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }
      `,
		fragmentShader: `
        varying vec3 vInstanceColor;
        void main() {
          // Keep highlighted fragments.
          if (vInstanceColor.r < 0.001 && vInstanceColor.g < 0.001) {
            discard;
          }
          gl_FragColor = vec4(vInstanceColor, 1.0);
        }
      `,
		side: DoubleSide,
		depthTest: false,
		depthWrite: false,
		// Preserve both mask channels where highlighted instances overlap.
		blending: CustomBlending,
		blendEquation: MaxEquation,
		blendSrc: OneFactor,
		blendDst: OneFactor,
	});

	const horizScene = new Scene();
	const overlayScene = new Scene();
	const overlayCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

	// Cache mask visibility across frames.
	let hasMaskContent = false;

	const resolution = [1, 1];
	const outlineWidthUniform = { value: 5.0 };

	const quadVertexShader = `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `;

	// Pass 1: exact 1D horizontal distance to nearest selected (R) and hovered (G) pixel.
	const horizShader = new ShaderMaterial({
		uniforms: {
			uMask: { value: maskRT.texture },
			uResolution: { value: resolution },
			uOutlineWidth: outlineWidthUniform,
		},
		vertexShader: quadVertexShader,
		fragmentShader: `
      precision highp float;

      uniform sampler2D uMask;
      uniform vec2 uResolution;
      uniform float uOutlineWidth;

      varying vec2 vUv;

      void main() {
        float texelX = 1.0 / uResolution.x;
        vec2 center = texture2D(uMask, vUv).rg;
        float minDxSel = center.r > 0.5 ? 0.0 : 255.0;
        float minDxHov = center.g > 0.5 ? 0.0 : 255.0;
        int maxW = int(ceil(uOutlineWidth));

        for (int dx = 1; dx <= maxW; dx++) {
          float fdx = float(dx);
          if (minDxSel <= fdx && minDxHov <= fdx) break;

          float offset = fdx * texelX;
          vec2 left = texture2D(uMask, vUv - vec2(offset, 0.0)).rg;
          vec2 right = texture2D(uMask, vUv + vec2(offset, 0.0)).rg;

          if (minDxSel > fdx && (left.r > 0.5 || right.r > 0.5)) minDxSel = fdx;
          if (minDxHov > fdx && (left.g > 0.5 || right.g > 0.5)) minDxHov = fdx;
        }

        gl_FragColor = vec4(
          minDxSel / 255.0,
          minDxHov / 255.0,
          center.r > 0.5 ? 1.0 : 0.0,
          center.g > 0.5 ? 1.0 : 0.0
        );
      }
    `,
		transparent: false,
		depthTest: false,
		depthWrite: false,
	});

	// Pass 2: combine vertical offset with exact horizontal distance for true Euclidean outline.
	const outlineShader = new ShaderMaterial({
		uniforms: {
			uHoriz: { value: horizRT.texture },
			uResolution: { value: resolution },
			uSelectedColor: { value: SELECTED_COLOR },
			uHoverColor: { value: HOVER_COLOR },
			uOutlineWidth: outlineWidthUniform,
			uCoreWidth: { value: 2.5 },
		},
		vertexShader: quadVertexShader,
		fragmentShader: `
      precision highp float;

      uniform sampler2D uHoriz;
      uniform vec2 uResolution;
      uniform vec3 uSelectedColor;
      uniform vec3 uHoverColor;
      uniform float uOutlineWidth;
      uniform float uCoreWidth;

      varying vec2 vUv;

      void main() {
        float texelY = 1.0 / uResolution.y;

        // Read center mask flags from B (selected) and A (hovered).
        vec4 center = texture2D(uHoriz, vUv);
        bool isInSelected = center.b > 0.5;
        bool isInHovered = center.a > 0.5;

        // Hover uses an exterior outline.
        if (isInHovered) {
          discard;
        }

        float selectedDist = 1000.0;
        float hoverDist = 1000.0;
        bool hasSelected = false;
        bool hasHover = false;

        int maxW = int(ceil(uOutlineWidth));
        for (int dy = -maxW; dy <= maxW; dy++) {
          vec2 hDist = dy == 0
            ? center.rg * 255.0
            : texture2D(uHoriz, vUv + vec2(0.0, float(dy)) * texelY).rg * 255.0;
          float fdy = float(dy);

          // Hover edges remain visible inside selected objects.
          if (hDist.g < 254.5) {
            float dist = length(vec2(hDist.g, fdy));
            if (dist <= uOutlineWidth && dist < hoverDist) {
              hoverDist = dist;
              hasHover = true;
            }
          }

          // Selection uses an exterior outline.
          if (!isInSelected && hDist.r < 254.5) {
            float dist = length(vec2(hDist.r, fdy));
            if (dist <= uOutlineWidth && dist < selectedDist) {
              selectedDist = dist;
              hasSelected = true;
            }
          }
        }

        // Keep interior pixels only for overlapping hover edges.
        if (isInSelected && !hasHover) {
          discard;
        }

        if (!hasSelected && !hasHover) {
          discard;
        }

        vec3 finalColor = vec3(0.0);
        float finalAlpha = 0.0;
        float range = max(uOutlineWidth - uCoreWidth, 0.0001);

        // Selection forms the base outline.
        if (hasSelected) {
          float selectedAlpha = selectedDist <= uCoreWidth
            ? 1.0
            : pow(clamp(1.0 - (selectedDist - uCoreWidth) / range, 0.0, 1.0), 2.0);
          finalColor = uSelectedColor;
          finalAlpha = selectedAlpha;
        }

        // Hover takes color priority over selection.
        if (hasHover) {
          float hoverAlpha = hoverDist <= uCoreWidth
            ? 1.0
            : pow(clamp(1.0 - (hoverDist - uCoreWidth) / range, 0.0, 1.0), 2.0);
          finalColor = uHoverColor;
          finalAlpha = max(finalAlpha, hoverAlpha);
        }

        gl_FragColor = vec4(finalColor, finalAlpha);
      }
    `,
		transparent: true,
		depthTest: false,
		depthWrite: false,
	});

	const quadGeometry = new PlaneGeometry(2, 2);
	const horizQuad = new Mesh(quadGeometry, horizShader);
	horizScene.add(horizQuad);
	const overlayQuad = new Mesh(quadGeometry, outlineShader);
	overlayScene.add(overlayQuad);

	/** Reuse masks while source geometry and capacity remain compatible. */
	function initMaskMesh(meshKey: string, originalMesh: InstancedMesh, requiredCount: number = 1): InstancedMesh {
		const existingMask = maskMeshMap.get(meshKey);

		if (existingMask) {
			const geometryMatch = existingMask.geometry === originalMesh.geometry;
			const capacityMatch = existingMask.instanceMatrix.count >= requiredCount;

			if (geometryMatch && capacityMatch) return existingMask;

			disposeMaskMesh(meshKey);
		}

		const capacity = nextInstancedPoolCapacity(requiredCount, existingMask?.instanceMatrix.count ?? 0);
		const maskMesh = new InstancedMesh(originalMesh.geometry, maskMaterial, capacity);

		maskMesh.frustumCulled = false;
		maskMesh.boundingSphere = new Sphere(new Vector3(0, 0, 0), Infinity);
		maskMesh.instanceMatrix.setUsage(DynamicDrawUsage);
		maskMesh.setColorAt(0, scratchColor.setRGB(0, 0, 0));
		maskMesh.instanceColor!.setUsage(DynamicDrawUsage);
		maskMesh.count = 0;
		maskMesh.visible = false;

		const raw = maskMesh;
		maskMeshMap.set(meshKey, raw);
		maskScene.add(raw);

		return raw;
	}

	/** Retire stale masks and rebuild changed geometry on demand. */
	function reconcileMaskMeshes(meshMap: Map<string, InstancedMesh>, fallbackMesh: InstancedMesh | null) {
		const activeKeys = new Set<string>(meshMap.keys());
		if (fallbackMesh) {
			activeKeys.add(MODEL_FALLBACK_MESH_KEY);
		}

		for (const meshKey of Array.from(maskMeshMap.keys())) {
			if (!activeKeys.has(meshKey)) {
				disposeMaskMesh(meshKey);
			}
		}

		// Allocate masks for highlighted groups.
		for (const [meshKey, maskMesh] of maskMeshMap) {
			const source = meshKey === MODEL_FALLBACK_MESH_KEY ? fallbackMesh : meshMap.get(meshKey);
			if (source && maskMesh.geometry !== source.geometry) {
				disposeMaskMesh(meshKey);
			}
		}
	}

	function updateMatrices(meshMap: Map<string, InstancedMesh>, fallbackMesh: InstancedMesh | null) {
		for (const [meshKey, state] of maskStateByKey) {
			const source = meshKey === MODEL_FALLBACK_MESH_KEY ? fallbackMesh : meshMap.get(meshKey);
			const maskMesh = maskMeshMap.get(meshKey);
			if (!source || !maskMesh || !maskMesh.visible) continue;

			let slot = 0;
			for (const localIndex of state.keys()) {
				source.getMatrixAt(localIndex, maskMatrix);
				maskMesh.setMatrixAt(slot++, maskMatrix);
			}

			maskMesh.instanceMatrix.needsUpdate = true;
		}
	}

	/** Combine selection and hover bits for each highlighted instance. */
	function updateMasks(
		selectedIds: Set<string>,
		hoveredIds: Set<string> | null,
		meshMap: Map<string, InstancedMesh>,
		internalIdToMeshInfo: Map<string, { meshKey: string; localIndex: number }>,
		fallbackMesh: InstancedMesh | null,
	) {
		const nextStateByKey = new Map<string, Map<number, number>>();

		const setNextMaskState = (id: string, bit: number) => {
			const info = internalIdToMeshInfo.get(id);
			if (!info) return;

			const { meshKey, localIndex } = info;
			const source = meshKey === MODEL_FALLBACK_MESH_KEY ? fallbackMesh : meshMap.get(meshKey);
			if (!source || localIndex < 0 || localIndex >= source.count) return;

			let stateMap = nextStateByKey.get(meshKey);
			if (!stateMap) {
				stateMap = new Map<number, number>();
				nextStateByKey.set(meshKey, stateMap);
			}

			const prev = stateMap.get(localIndex) ?? 0;
			stateMap.set(localIndex, prev | bit);
		};

		for (const id of selectedIds) {
			setNextMaskState(id, 1);
		}

		if (hoveredIds && hoveredIds.size > 0) {
			for (const hoveredId of hoveredIds) {
				setNextMaskState(hoveredId, 2);
			}
		}

		const setMaskColorFromBits = (maskMesh: InstancedMesh, localIndex: number, bits: number) => {
			if (bits === 0) {
				scratchColor.setRGB(0.0, 0.0, 0.0);
			} else if (bits === 1) {
				scratchColor.setRGB(1.0, 0.0, 0.0);
			} else if (bits === 2) {
				scratchColor.setRGB(0.0, 1.0, 0.0);
			} else {
				scratchColor.setRGB(1.0, 1.0, 0.0);
			}

			maskMesh.setColorAt(localIndex, scratchColor);
		};

		for (const [meshKey, maskMesh] of maskMeshMap) {
			if (nextStateByKey.has(meshKey)) continue;
			maskMesh.count = 0;
			maskMesh.visible = false;
		}

		// Pack highlighted instances to limit vertex work and draw submission.
		for (const [meshKey, state] of nextStateByKey) {
			const source = meshKey === MODEL_FALLBACK_MESH_KEY ? fallbackMesh! : meshMap.get(meshKey)!;
			const maskMesh = initMaskMesh(meshKey, source, state.size);
			maskMesh.count = state.size;
			maskMesh.visible = true;

			let slot = 0;
			for (const bits of state.values()) {
				setMaskColorFromBits(maskMesh, slot++, bits);
			}

			maskMesh.instanceColor!.needsUpdate = true;
		}

		maskStateByKey = nextStateByKey;
		updateMatrices(meshMap, fallbackMesh);
		hasMaskContent = nextStateByKey.size > 0;
	}

	/** Render the mask before the main scene. Canvas dimensions use CSS pixels. */
	function renderMaskPass(renderer: WebGLRenderer, camera: Camera, canvasWidth: number, canvasHeight: number) {
		if (!hasMaskContent || canvasWidth <= 0 || canvasHeight <= 0) return false;

		// Match the drawing buffer's pixel ratio.
		const pixelRatio = renderer.getPixelRatio();
		const width = Math.floor(canvasWidth * pixelRatio);
		const height = Math.floor(canvasHeight * pixelRatio);
		if (width <= 0 || height <= 0) return false;

		if (maskRT.width !== width || maskRT.height !== height) {
			maskRT.setSize(width, height);
			horizRT.setSize(width, height);
			resolution[0] = width;
			resolution[1] = height;
		}

		const oldRT = renderer.getRenderTarget();
		const oldClearColor = renderer.getClearColor(clearColorScratch);
		const oldClearAlpha = renderer.getClearAlpha();
		const oldAutoClear = renderer.autoClear;

		renderer.setRenderTarget(maskRT);
		renderer.setClearColor(0x000000, 0);
		renderer.clear();
		renderer.render(maskScene, camera);

		renderer.autoClear = false;
		renderer.setRenderTarget(horizRT);
		renderer.render(horizScene, overlayCamera);

		renderer.autoClear = oldAutoClear;
		renderer.setRenderTarget(oldRT);
		renderer.setClearColor(oldClearColor, oldClearAlpha);

		return true;
	}

	/** Composite outlines onto the current target after the main scene. */
	function renderOverlay(renderer: WebGLRenderer) {
		const oldAutoClear = renderer.autoClear;
		renderer.autoClear = false;
		renderer.render(overlayScene, overlayCamera);
		renderer.autoClear = oldAutoClear;
	}

	/** Match the source scene's Y reflection. */
	function syncSceneTransform(scaleY: number) {
		maskScene.scale.set(1, scaleY, 1);
		maskScene.updateMatrixWorld(true);
	}

	function disposeMaskMesh(meshKey: string) {
		const mesh = maskMeshMap.get(meshKey);
		if (mesh) {
			maskScene.remove(mesh);
			mesh.dispose();
			mesh.geometry = null as any;
			mesh.material = null as any;
			maskMeshMap.delete(meshKey);
			maskStateByKey.delete(meshKey);
		}
	}

	function dispose() {
		for (const [meshKey] of maskMeshMap.entries()) {
			disposeMaskMesh(meshKey);
		}

		maskMeshMap.clear();
		maskStateByKey.clear();

		maskRT.dispose();
		horizRT.dispose();
		maskMaterial.dispose();
		horizShader.dispose();
		outlineShader.dispose();
		quadGeometry.dispose();
	}

	return {
		initMaskMesh,
		reconcileMaskMeshes,
		updateMasks,
		updateMatrices,
		renderMaskPass,
		renderOverlay,
		syncSceneTransform,
		disposeMaskMesh,
		dispose,
		maskScene,
		overlayScene,
	};
}
