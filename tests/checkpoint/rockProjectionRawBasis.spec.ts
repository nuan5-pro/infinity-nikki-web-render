import { describe, expect, it } from 'vitest';
import { BufferGeometry, Float32BufferAttribute, Matrix4, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
	mergeRockProjectionSections,
	ROCK_PROJECTION_RAW_NORMAL,
	ROCK_PROJECTION_RAW_TANGENT,
	transformRockProjectionRawBasis,
} from '../../src/materials/layered/rockProjectionRawBasis.js';

function fixture() {
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0], 3));
	geometry.setAttribute(ROCK_PROJECTION_RAW_NORMAL, new Float32BufferAttribute([0, 0.8, 0], 3));
	geometry.setAttribute(ROCK_PROJECTION_RAW_TANGENT, new Float32BufferAttribute([0.4, 0, 0, -1], 4));
	return geometry;
}

describe('rock projection raw basis bake', () => {
	it('leaves unrelated geometry unchanged', () => {
		expect(() => transformRockProjectionRawBasis(new BufferGeometry(), new Matrix4())).not.toThrow();
	});

	it('transforms rock vertices in a mixed furniture draw while leaving zero-padded vertices untouched', () => {
		const other = fixture();
		const rock = fixture();
		other.getAttribute(ROCK_PROJECTION_RAW_NORMAL).setXYZ(0, 0, 0, 0);
		other.getAttribute(ROCK_PROJECTION_RAW_TANGENT).setXYZW(0, 0, 0, 0, 0);

		const sources = [other, rock, rock];
		const merged = mergeGeometries(sources, true)!;
		mergeRockProjectionSections(merged, sources);
		transformRockProjectionRawBasis(merged, new Matrix4().makeScale(-1, 1, 1));

		const tangent = merged.getAttribute(ROCK_PROJECTION_RAW_TANGENT);
		expect([0, 1, 2].map((i) => tangent.getW(i))).toEqual([0, 1, 1]);
		expect(tangent.getX(0)).toBe(0);
		expect(tangent.getX(1)).toBeCloseTo(-0.4);
		expect(rock.getAttribute(ROCK_PROJECTION_RAW_TANGENT).getW(0)).toBe(-1);
	});

	it('handles nonuniform axis scale and shear via cofactor+linear basis without throwing', () => {
		const aligned = fixture();
		transformRockProjectionRawBasis(aligned, new Matrix4().makeScale(2, 3, 4));
		expect(aligned.getAttribute(ROCK_PROJECTION_RAW_NORMAL).getY(0)).toBeCloseTo(0.8);
		expect(aligned.getAttribute(ROCK_PROJECTION_RAW_TANGENT).getX(0)).toBeCloseTo(0.4);
		expect(aligned.getAttribute(ROCK_PROJECTION_RAW_TANGENT).getW(0)).toBe(-1);

		// Tilted orthogonal N/T under nonuniform scale and shear must remain orthogonal and preserve lengths.
		const tilted = new BufferGeometry();
		tilted.setAttribute('position', new Float32BufferAttribute([0, 0, 0], 3));
		tilted.setAttribute(ROCK_PROJECTION_RAW_NORMAL, new Float32BufferAttribute([0.6, 0.8, 0], 3));
		tilted.setAttribute(ROCK_PROJECTION_RAW_TANGENT, new Float32BufferAttribute([-0.4, 0.3, 0, 1], 4));

		const sheared = new Matrix4().makeScale(2, 0.5, 1);
		sheared.elements[4] = 0.25;
		expect(() => transformRockProjectionRawBasis(tilted, sheared)).not.toThrow();

		const n = new Vector3().fromBufferAttribute(tilted.getAttribute(ROCK_PROJECTION_RAW_NORMAL), 0);
		const t = new Vector3().fromBufferAttribute(tilted.getAttribute(ROCK_PROJECTION_RAW_TANGENT), 0);
		expect(n.length()).toBeCloseTo(1.0, 6);
		expect(t.length()).toBeCloseTo(0.5, 6);
		expect(Math.abs(n.dot(t))).toBeLessThan(1e-6);
	});

	it('derives mirror parity from the affine matrix, once per bake', () => {
		const geometry = fixture();
		transformRockProjectionRawBasis(geometry, new Matrix4().makeScale(-2, 3, 4));
		expect(geometry.getAttribute(ROCK_PROJECTION_RAW_TANGENT).getX(0)).toBeCloseTo(-0.4);
		expect(geometry.getAttribute(ROCK_PROJECTION_RAW_TANGENT).getW(0)).toBe(1);

		transformRockProjectionRawBasis(geometry, new Matrix4().makeScale(-1, 1, 1));
		expect(geometry.getAttribute(ROCK_PROJECTION_RAW_TANGENT).getW(0)).toBe(-1);
	});

	it('transports the complete root mirror/Y/X frame', () => {
		const geometry = fixture();
		transformRockProjectionRawBasis(geometry, new Matrix4().makeScale(-1, 1, 1));
		transformRockProjectionRawBasis(geometry, new Matrix4().makeRotationY(Math.PI / 2));
		transformRockProjectionRawBasis(geometry, new Matrix4().makeRotationX(Math.PI / 2));

		const n = geometry.getAttribute(ROCK_PROJECTION_RAW_NORMAL);
		const t = geometry.getAttribute(ROCK_PROJECTION_RAW_TANGENT);
		expect(n.getX(0)).toBeCloseTo(0);
		expect(n.getY(0)).toBeCloseTo(0);
		expect(n.getZ(0)).toBeCloseTo(0.8);
		expect(t.getX(0)).toBeCloseTo(0);
		expect(t.getY(0)).toBeCloseTo(-0.4);
		expect(t.getZ(0)).toBeCloseTo(0);
		expect(t.getW(0)).toBe(1);
	});
});
