import * as THREE from 'three';
import type { CubicBezierCurve } from '#/geometry/cubicBezier';
import {
    createRoadCorridorSamples,
    ROAD_CORRIDOR_GEOMETRY_OPTIONS,
} from '#/geometry/roadCorridorGeometry';

/** Creates derived preview geometry for a finite-width cubic road corridor. */
export function createCurveRoadPreviewGeometry(
    curve: CubicBezierCurve,
    width: number,
): THREE.BufferGeometry {
    const result = createRoadCorridorSamples(
        { kind: 'cubic-bezier', curve },
        width,
        ROAD_CORRIDOR_GEOMETRY_OPTIONS,
    );
    const positions: number[] = [];
    const indices: number[] = [];
    if (result.status === 'rejected') {
        return new THREE.BufferGeometry();
    }
    for (const sample of result.samples) {
        positions.push(
            sample.left.x,
            0,
            sample.left.z,
            sample.right.x,
            0,
            sample.right.z,
        );
    }
    for (let index = 0; index < result.samples.length - 1; index += 1) {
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
