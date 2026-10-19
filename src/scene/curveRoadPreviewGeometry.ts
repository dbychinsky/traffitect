import * as THREE from 'three';
import {
    createCubicBezierArcLengthLookup,
    sampleCubicBezierByDistance,
    type CubicBezierCurve,
} from '#/geometry/cubicBezier';

/** Creates derived preview geometry for a finite-width cubic road corridor. */
export function createCurveRoadPreviewGeometry(
    curve: CubicBezierCurve,
    width: number,
): THREE.BufferGeometry {
    const lookup = createCubicBezierArcLengthLookup(curve, {
        flatteningError: 0.01,
        maxSubdivisionDepth: 10,
    });
    const positions: number[] = [];
    const indices: number[] = [];
    const halfWidth = width / 2;
    for (const point of lookup.points) {
        const sample = sampleCubicBezierByDistance(
            curve,
            lookup,
            point.distance,
        );
        const normal = { x: -sample.tangent.z, z: sample.tangent.x };
        positions.push(
            sample.position.x + normal.x * halfWidth,
            0,
            sample.position.z + normal.z * halfWidth,
            sample.position.x - normal.x * halfWidth,
            0,
            sample.position.z - normal.z * halfWidth,
        );
    }
    for (let index = 0; index < lookup.points.length - 1; index += 1) {
        const first = index * 2;
        const next = first + 2;
        indices.push(first, next, first + 1, first + 1, next, next + 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(positions, 3),
    );
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}
