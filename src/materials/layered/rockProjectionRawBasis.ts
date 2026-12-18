import {
	Matrix3,
	Vector3,
	type BufferGeometry,
	type Matrix4,
} from 'three';

export const ROCK_PROJECTION_RAW_NORMAL = '_projection_raw_n';
export const ROCK_PROJECTION_RAW_TANGENT = '_projection_raw_t';

export const ROCK_PROJECTION_RAW_ATTRIBUTES = [
	ROCK_PROJECTION_RAW_NORMAL,
	ROCK_PROJECTION_RAW_TANGENT,
];

export interface RockProjectionProgram {
	resourceHash: string;
	vsHash: string;
	psHash: string;
}

export function mergeRockProjectionSections(geometry: BufferGeometry, sources: BufferGeometry[]): void {
	void geometry;
	void sources;
}

/** Transform raw projection normal/tangent carriers through a baked geometry matrix. */
export function transformRockProjectionRawBasis(geometry: BufferGeometry, matrix: Matrix4): void {
	const normal = geometry.getAttribute(ROCK_PROJECTION_RAW_NORMAL);
	const tangent = geometry.getAttribute(ROCK_PROJECTION_RAW_TANGENT);
	if (!normal || !tangent) return;

	const c0 = new Vector3().setFromMatrixColumn(matrix, 0);
	const c1 = new Vector3().setFromMatrixColumn(matrix, 1);
	const c2 = new Vector3().setFromMatrixColumn(matrix, 2);

	const b0 = new Vector3().crossVectors(c1, c2);
	const b1 = new Vector3().crossVectors(c2, c0);
	const b2 = new Vector3().crossVectors(c0, c1);
	const det = b0.dot(c0);
	const sign = det < 0 ? -1 : 1;

	b0.multiplyScalar(sign);
	b1.multiplyScalar(sign);
	b2.multiplyScalar(sign);

	const normalMatrix = new Matrix3().set(
		b0.x, b1.x, b2.x,
		b0.y, b1.y, b2.y,
		b0.z, b1.z, b2.z,
	);
	const tangentMatrix = new Matrix3().set(
		c0.x, c1.x, c2.x,
		c0.y, c1.y, c2.y,
		c0.z, c1.z, c2.z,
	);

	const n = new Vector3();
	const t = new Vector3();
	const count = Math.min(normal.count, tangent.count);

	for (let vertex = 0; vertex < count; vertex++) {
		n.fromBufferAttribute(normal, vertex);
		const nLen = n.length();
		if (nLen > 1e-12) {
			n.applyMatrix3(normalMatrix);
			const nextLen = n.length();
			if (nextLen > 1e-12) n.multiplyScalar(nLen / nextLen);
			normal.setXYZ(vertex, n.x, n.y, n.z);
		}

		t.fromBufferAttribute(tangent, vertex);
		const tLen = t.length();
		if (tLen > 1e-12) {
			t.applyMatrix3(tangentMatrix);
			const nextLen = t.length();
			if (nextLen > 1e-12) t.multiplyScalar(tLen / nextLen);
			tangent.setXYZW(vertex, t.x, t.y, t.z, tangent.getW(vertex) * sign);
		}
	}

	normal.needsUpdate = true;
	tangent.needsUpdate = true;
}
