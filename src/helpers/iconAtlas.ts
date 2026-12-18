import { DataArrayTexture, RGBAFormat, LinearFilter, ClampToEdgeWrapping } from 'three';

/** Store resized icons and placeholder layers in a growable 2D texture array. */
export function createIconAtlas(
	loadIcon: (id: number) => Promise<HTMLImageElement | null>,
	maxLayers = 2048,
) {
	const ICON_SIZE = 256;
	const INITIAL_CAPACITY = 32;
	const BLOCK_SIZE = 32;
	const MAX_CAPACITY = Math.max(2, Math.floor(Number.isFinite(maxLayers) ? maxLayers : 2048));

	let textureArray: DataArrayTexture | null = null;
	const textureIndexMap = new Map<number, number>();
	const pendingLoads = new Map<number, Promise<boolean>>();
	// Reserve layer 0 strictly for the '?' placeholder.
	let nextIndex = 1;
	let generation = 0;
	let textureData: Uint8Array | null = null;
	let currentCapacity = 0;
	let textureUploaded = false;

	let scratchCtx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null = null;

	function getScratchContext() {
		if (scratchCtx) return scratchCtx;

		if (typeof OffscreenCanvas !== 'undefined') {
			scratchCtx = new OffscreenCanvas(ICON_SIZE, ICON_SIZE).getContext('2d', { willReadFrequently: true });
		} else if (typeof document !== 'undefined') {
			const canvas = document.createElement('canvas');
			canvas.width = ICON_SIZE;
			canvas.height = ICON_SIZE;
			scratchCtx = canvas.getContext('2d', { willReadFrequently: true });
		}

		return scratchCtx;
	}

	function createArrayTexture(data: Uint8Array, capacity: number): DataArrayTexture {
		const texture = new DataArrayTexture(data, ICON_SIZE, ICON_SIZE, capacity);
		texture.format = RGBAFormat;
		texture.minFilter = LinearFilter;
		texture.magFilter = LinearFilter;
		texture.wrapS = ClampToEdgeWrapping;
		texture.wrapT = ClampToEdgeWrapping;
		texture.generateMipmaps = false;
		texture.flipY = false;
		texture.needsUpdate = true;
		textureUploaded = false;
		texture.onUpdate = () => {
			textureUploaded = true;
		};
		return texture;
	}

	/** Keep pending and failed icon layers visible. */
	function getPlaceholderPixelData(): Uint8ClampedArray {
		const ctx = getScratchContext();

		if (ctx) {
			ctx.clearRect(0, 0, ICON_SIZE, ICON_SIZE);
			const gradient = ctx.createLinearGradient(0, 0, ICON_SIZE, ICON_SIZE);
			gradient.addColorStop(0, '#94a3b8'); // slate-400
			gradient.addColorStop(1, '#64748b'); // slate-500
			ctx.fillStyle = gradient;
			ctx.fillRect(0, 0, ICON_SIZE, ICON_SIZE);

			ctx.strokeStyle = '#475569'; // slate-600
			const lineWidth = Math.max(4, ICON_SIZE / 32);
			ctx.lineWidth = lineWidth;

			const offset = lineWidth / 2;
			ctx.strokeRect(offset, offset, ICON_SIZE - lineWidth, ICON_SIZE - lineWidth);

			ctx.fillStyle = '#ffffff';
			ctx.font = `bold ${ICON_SIZE / 2}px Arial`;
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';
			ctx.fillText('?', ICON_SIZE / 2, ICON_SIZE / 2);

			return ctx.getImageData(0, 0, ICON_SIZE, ICON_SIZE).data;
		}

		// Use a solid placeholder when canvas rendering is unavailable.
		const size = ICON_SIZE * ICON_SIZE * 4;
		const data = new Uint8ClampedArray(size);
		for (let i = 0; i < size; i += 4) {
			data[i] = 148; // R
			data[i + 1] = 163; // G
			data[i + 2] = 184; // B
			data[i + 3] = 255; // A
		}

		return data;
	}

	// Reuse placeholder pixels across capacity changes.
	let cachedPlaceholderData: Uint8ClampedArray | null = null;

	function getCachedPlaceholderData() {
		if (!cachedPlaceholderData) {
			cachedPlaceholderData = getPlaceholderPixelData();
		}

		return cachedPlaceholderData;
	}

	function initTextureArray(capacity: number = INITIAL_CAPACITY): DataArrayTexture {
		if (textureArray && currentCapacity >= capacity) return textureArray;

		if (textureArray) {
			textureArray.dispose();
			textureArray = null;
		}

		// Grow in fixed blocks to limit unused texture memory.
		const alignedCapacity = Math.ceil(capacity / BLOCK_SIZE) * BLOCK_SIZE;
		currentCapacity = Math.min(alignedCapacity, MAX_CAPACITY);

		const size = ICON_SIZE * ICON_SIZE * currentCapacity * 4;
		textureData = new Uint8Array(size);

		const placeholderData = getCachedPlaceholderData();
		const layerSize = ICON_SIZE * ICON_SIZE * 4;

		for (let i = 0; i < currentCapacity; i++) {
			textureData.set(placeholderData, i * layerSize);
		}

		textureArray = createArrayTexture(textureData, currentCapacity);

		const memoryMB = (size / (1024 * 1024)).toFixed(2);
		console.log(`[IconManager] Texture ready: ${ICON_SIZE}x${ICON_SIZE}x${currentCapacity}, ${memoryMB} MiB`);

		return textureArray;
	}

	function expandCapacity(newCapacity: number): boolean {
		if (!textureData || !textureArray) {
			console.error('[IconManager] Texture initialization required');
			return false;
		}

		if (newCapacity <= currentCapacity) return true;

		if (newCapacity > MAX_CAPACITY) {
			console.warn(`[IconManager] Capacity ${newCapacity} exceeds ${MAX_CAPACITY}`);
			newCapacity = MAX_CAPACITY;
			if (currentCapacity >= MAX_CAPACITY) return false;
		}

		const alignedCapacity = Math.ceil(newCapacity / BLOCK_SIZE) * BLOCK_SIZE;
		const targetCapacity = Math.min(alignedCapacity, MAX_CAPACITY);

		console.log(`[IconManager] Capacity: ${currentCapacity} -> ${targetCapacity}`);

		const oldData = textureData;
		const oldCapacity = currentCapacity;

		const newSize = ICON_SIZE * ICON_SIZE * targetCapacity * 4;
		textureData = new Uint8Array(newSize);

		const oldSize = ICON_SIZE * ICON_SIZE * oldCapacity * 4;
		textureData.set(oldData.subarray(0, oldSize));

		// Fill newly allocated layers before asynchronous icon loads finish.
		const placeholderData = getCachedPlaceholderData();
		const layerSize = ICON_SIZE * ICON_SIZE * 4;

		for (let i = oldCapacity; i < targetCapacity; i++) {
			textureData.set(placeholderData, i * layerSize);
		}

		textureArray.dispose();
		textureArray = createArrayTexture(textureData, targetCapacity);

		currentCapacity = targetCapacity;

		const memoryMB = (newSize / (1024 * 1024)).toFixed(2);
		console.log(`[IconManager] Texture resized: ${memoryMB} MiB`);

		return true;
	}

	function ensureCapacity(requiredCapacity: number): boolean {
		if (currentCapacity >= requiredCapacity) return true;

		return expandCapacity(requiredCapacity);
	}

	async function addIconToArray(itemId: number): Promise<boolean> {
		if (!textureData || !textureArray) {
			console.error('[IconManager] Texture initialization required');
			return false;
		}

		if (textureIndexMap.has(itemId)) return true;

		const existing = pendingLoads.get(itemId);
		if (existing) return existing;

		const runGeneration = generation;
		const task = (async () => {
			try {
				const icon = await loadIcon(itemId);

				if (runGeneration !== generation || !textureData || !textureArray) return false;

				if (!icon || !icon.complete) {
					console.warn(`[IconManager] Icon ${itemId} keeps its placeholder`);
					return false;
				}

				const ctx = getScratchContext();

				if (!ctx) {
					console.error('[IconManager] Canvas context required');
					return false;
				}

				if (textureIndexMap.has(itemId)) return true;

				if (nextIndex >= currentCapacity && !ensureCapacity(nextIndex + 1)) {
					console.warn(`[IconManager] Icon ${itemId} exceeds capacity ${MAX_CAPACITY}`);
					return false;
				}

				const targetIndex = nextIndex++;
				ctx.clearRect(0, 0, ICON_SIZE, ICON_SIZE);
				ctx.drawImage(icon, 0, 0, ICON_SIZE, ICON_SIZE);

				const imageData = ctx.getImageData(0, 0, ICON_SIZE, ICON_SIZE);
				const pixels = imageData.data;

				const layerOffset = targetIndex * ICON_SIZE * ICON_SIZE * 4;

				textureData.set(pixels, layerOffset);
				textureIndexMap.set(itemId, targetIndex);

				// Once GPU storage exists, upload only this slice instead of the whole array.
				if (textureUploaded) textureArray.addLayerUpdate(targetIndex);
				textureArray.needsUpdate = true;
				return true;
			} catch (error) {
				console.error(`[IconManager] Icon ${itemId} failed`, error);
				return false;
			}
		})();
		const loadPromise: Promise<boolean> = task.finally(() => {
			if (pendingLoads.get(itemId) === loadPromise) pendingLoads.delete(itemId);
		});

		pendingLoads.set(itemId, loadPromise);
		return loadPromise;
	}

	function getUnloadedIcons(itemIds: number[]): number[] {
		const uniqueIds = Array.from(new Set(itemIds));
		return uniqueIds.filter((id) => !textureIndexMap.has(id));
	}

	async function preloadIcons(itemIds: number[], onProgress?: (current: number, total: number, failed: number) => void): Promise<void> {
		const uniqueIds = Array.from(new Set(itemIds));

		const unloadedIds = uniqueIds.filter((id) => !textureIndexMap.has(id));

		if (unloadedIds.length === 0) {
			// Report completion for an already populated atlas.
			onProgress?.(0, 0, 0);
			return;
		}

		// Reserve all pending layers in one capacity change (layer 0 is the placeholder).
		const requiredCapacity = nextIndex + unloadedIds.length;
		if (!ensureCapacity(requiredCapacity)) {
			console.warn('[IconManager] Pending icons exceed atlas capacity');
		}

		let completed = 0;
		let failed = 0;

		const promises = unloadedIds.map(async (id) => {
			try {
				const success = await addIconToArray(id);
				if (!success) {
					failed++;
				}

				completed++;
				onProgress?.(completed, unloadedIds.length, failed);
			} catch (error) {
				console.error(`[IconManager] Error loading icon ${id}:`, error);
				failed++;
				completed++;
				onProgress?.(completed, unloadedIds.length, failed);
			}
		});

		await Promise.all(promises);

		const successCount = completed - failed;
		console.log(`[IconManager] Icons ready: ${successCount}/${unloadedIds.length}`);
	}

	/** Unknown icons use the placeholder layer. */
	function getTextureIndex(itemId: number): number {
		return textureIndexMap.get(itemId) ?? 0;
	}

	function getTextureArray(): DataArrayTexture | null {
		return textureArray;
	}

	function getCurrentCapacity(): number {
		return currentCapacity;
	}

	function getStats() {
		const memoryMB = currentCapacity > 0 ? (ICON_SIZE * ICON_SIZE * currentCapacity * 4) / (1024 * 1024) : 0;
		return {
			currentCapacity,
			maxCapacity: MAX_CAPACITY,
			usedTextures: nextIndex,
			loadedIcons: textureIndexMap.size,
			iconSize: ICON_SIZE,
			memoryMB: memoryMB.toFixed(2),
		};
	}

	function dispose() {
		if (textureArray) {
			textureArray.dispose();
			// Release the CPU buffer retained by the texture image.
			if (textureArray.image) {
				textureArray.image.data = null;
			}

			textureArray = null;
		}

		generation++;
		pendingLoads.clear();
		textureData = null;
		textureIndexMap.clear();
		cachedPlaceholderData = null;
		if (scratchCtx) {
			scratchCtx.canvas.width = scratchCtx.canvas.height = 1;
			scratchCtx = null;
		}
		currentCapacity = 0;
		textureUploaded = false;
		nextIndex = 1;
		console.log('[IconManager] Atlas disposed');
	}

	return {
		initTextureArray,
		addIconToArray,
		getUnloadedIcons,
		preloadIcons,
		getTextureIndex,
		getTextureArray,
		getCurrentCapacity,
		getStats,
		dispose,
	};
}
