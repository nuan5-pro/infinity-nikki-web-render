import { describe, expect, it } from 'vitest';
import {
	BufferGeometry,
	Float32BufferAttribute,
	Matrix4,
	MeshBasicMaterial,
	Uint32BufferAttribute,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
	JEWEL_HEIGHT_ATTRIBUTE,
	restoreJewelFPP23OpalHeight,
	restoreJewelGeometryProof,
} from '../../src/materials/jewel/jewelGeometry.js';

const jewel = {
	opal: { parallax: true, heightGradient: true, geometry: 'native-opal-primitive-v1' as const },
};

function source() {
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute([0, 0.07, 0, 1, 0.15, 0, 0, 0.29, 0], 3));
	geometry.setAttribute('tangent', new Float32BufferAttribute([1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1], 4));
	geometry.setAttribute(JEWEL_HEIGHT_ATTRIBUTE, new Float32BufferAttribute([7, 15, 29], 1));
	geometry.setAttribute('_jewel_proof_index', new Uint32BufferAttribute([1, 1, 1], 1));
	geometry.setIndex([0, 1, 2]);

	const material = new MeshBasicMaterial();
	return { geometry, material };
}

describe('Opal native geometry transport', () => {
	it('preserves native centimetre heights while baking source transforms and strips proof index', () => {
		const { geometry, material } = source();
		restoreJewelGeometryProof(geometry, material, jewel);
		geometry.applyMatrix4(new Matrix4().makeScale(-200, 300, 400).setPosition(100, 200, 300));
		expect(Array.from(geometry.getAttribute(JEWEL_HEIGHT_ATTRIBUTE).array)).toEqual([7, 15, 29]);
		expect(geometry.hasAttribute('_jewel_proof_index')).toBe(false);
		geometry.dispose();
		material.dispose();
	});

	it('captures local centimetre heights from glTF Y meters before baking transforms', () => {
		const geometry = new BufferGeometry();
		geometry.setAttribute('position', new Float32BufferAttribute([0, 0.07, 0, 1, 0.15, 0, 0, 0.29, 0], 3));
		restoreJewelFPP23OpalHeight(geometry);
		geometry.applyMatrix4(new Matrix4().makeScale(-2, 3, 4).setPosition(10, 20, 30));
		const heights = Array.from(geometry.getAttribute(JEWEL_HEIGHT_ATTRIBUTE).array);
		expect(heights[0]).toBeCloseTo(7, 4);
		expect(heights[1]).toBeCloseTo(15, 4);
		expect(heights[2]).toBeCloseTo(29, 4);
		geometry.dispose();
	});

	it.each(['missing-height', 'missing-tangent'])('rejects missing required opal stream: %s', (kind) => {
		const { geometry, material } = source();
		if (kind === 'missing-height') geometry.deleteAttribute(JEWEL_HEIGHT_ATTRIBUTE);
		else geometry.deleteAttribute('tangent');

		expect(() => restoreJewelGeometryProof(geometry, material, jewel)).toThrow();
		geometry.dispose();
		material.dispose();
	});

	it('merges opal height attributes cleanly across sibling primitives', () => {
		const { geometry, material } = source();
		restoreJewelGeometryProof(geometry, material, jewel);

		const ordinary = geometry.clone();
		ordinary.getAttribute(JEWEL_HEIGHT_ATTRIBUTE).array.fill(0);

		const merged = mergeGeometries([ordinary, geometry], true)!;
		expect(Array.from(merged.getAttribute(JEWEL_HEIGHT_ATTRIBUTE).array)).toEqual([0, 0, 0, 7, 15, 29]);
		merged.dispose();
		ordinary.dispose();
		geometry.dispose();
		material.dispose();
	});
});
