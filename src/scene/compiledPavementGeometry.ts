import * as THREE from 'three';
import { SNAP_GRID } from '#/geometry/clipper2Adapter';
import type { CompiledRoadGeometry } from '#/geometry/roadGeometryTypes';

export const PAVEMENT_HEIGHT = 0.04;

/** Converts the compiler's lattice triangles into one disposable Three.js mesh geometry. */
export function createCompiledPavementGeometry(
    compiled: CompiledRoadGeometry,
): THREE.BufferGeometry {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (const triangle of compiled.triangles) {
        const firstIndex = positions.length / 3;
        for (const vertex of triangle.vertices) {
            positions.push(
                compiled.frame.anchorX + vertex.x * SNAP_GRID,
                0,
                compiled.frame.anchorZ + vertex.z * SNAP_GRID,
            );
            uvs.push(vertex.x * SNAP_GRID, vertex.z * SNAP_GRID);
        }
        indices.push(firstIndex, firstIndex + 2, firstIndex + 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(positions, 3),
    );
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}
