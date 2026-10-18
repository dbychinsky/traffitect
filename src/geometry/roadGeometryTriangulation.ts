import {
    areaTwice,
    triangulatePolygon,
    type IntegerRegion,
} from '#/geometry/clipper2Adapter';
import type { LatticeTriangle } from '#/geometry/roadGeometryTypes';

/** A typed result from the geometry-only triangulator. */
export type TriangulationResult =
    | { readonly ok: true; readonly value: readonly LatticeTriangle[] }
    | { readonly ok: false; readonly error: string };

/** Triangulates every component while preserving holes and exact lattice area. */
export function triangulateRegion(region: IntegerRegion): TriangulationResult {
    const triangles: LatticeTriangle[] = [];
    for (const [componentIndex, component] of region.components.entries()) {
        const result = triangulatePolygon(component);
        if (!result.ok) {
            return { ok: false, error: result.error.message };
        }
        const actualArea = result.value.reduce(
            (total, triangle) => total + triangleAreaTwice(triangle.vertices),
            0n,
        );
        const expectedArea = areaTwice({ components: [component] });
        if (actualArea !== expectedArea) {
            return {
                ok: false,
                error: `Triangulation area mismatch: expected ${expectedArea}, got ${actualArea}.`,
            };
        }
        triangles.push(
            ...result.value.map((triangle) => ({
                componentIndex,
                vertices: triangle.vertices,
            })),
        );
    }
    return { ok: true, value: triangles };
}

function triangleAreaTwice(
    vertices: readonly [
        { x: number; z: number },
        { x: number; z: number },
        { x: number; z: number },
    ],
): bigint {
    const [first, second, third] = vertices;
    return (
        BigInt(second.x - first.x) * BigInt(third.z - first.z) -
        BigInt(second.z - first.z) * BigInt(third.x - first.x)
    );
}
