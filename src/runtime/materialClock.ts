import type { WebGLRenderer } from 'three';

const now = () => performance.now() * .001;

export function createMaterialClock(clock = now, enabled = true) {
	let running = enabled;
	let anchor = clock();
	let elapsed = enabled ? anchor : 0;

	return {
		get enabled() { return running; },
		read: () => elapsed + (running ? clock() - anchor : 0),
		setEnabled(value: boolean) {
			if (running === value) return false;

			const time = clock();
			if (running) elapsed += time - anchor;
			anchor = time;
			running = value;
			return true;
		},
	};
}

interface InstalledClock {
	clock: ReturnType<typeof createMaterialClock>;
	onAnimate?: () => void;
	pending?: number;
	active: boolean;
}

const clocks = new WeakMap<WebGLRenderer, InstalledClock>();

export function installMaterialClock(
	renderer: WebGLRenderer,
	clock: ReturnType<typeof createMaterialClock>,
	onAnimate?: () => void,
) {
	const entry: InstalledClock = { clock, onAnimate, active: true };
	clocks.set(renderer, entry);
	return () => {
		entry.active = false;
		if (entry.pending !== undefined && typeof cancelAnimationFrame === 'function')
			cancelAnimationFrame(entry.pending);
		entry.pending = undefined;
		if (clocks.get(renderer) === entry) clocks.delete(renderer);
	};
}

/** Schedule at most one next-frame redraw when an animated material renders. */
export function notifyMaterialAnimated(renderer: WebGLRenderer): void {
	const entry = clocks.get(renderer);
	if (!entry?.active || !entry.onAnimate || !entry.clock.enabled || entry.pending !== undefined) return;
	if (typeof requestAnimationFrame !== 'function') return;

	entry.pending = requestAnimationFrame(() => {
		entry.pending = undefined;
		if (entry.active && entry.clock.enabled) entry.onAnimate?.();
	});
}

/** Materials outside a render context retain their standalone wall-clock behaviour. */
export function materialTime(renderer: WebGLRenderer) {
	return clocks.get(renderer)?.clock.read() ?? now();
}
