import { describe, expect, it } from 'vitest';
import {
    areaTwice,
    difference,
    SNAP_GRID,
    symmetricDifference,
    triangulatePolygon,
    union,
    type IntegerPoint,
    type IntegerPolygon,
    type IntegerRegion,
} from '#/geometry/clipper2Adapter';
import { REGION_01_UPGRADE_TRIANGULATION_CANDIDATE } from '#/geometry/fixtures/region01UpgradeTriangulationRegression';
import { compileRoadGeometry } from '#/geometry/roadGeometryCompiler';

describe('Region 01 upgrade triangulation regression', () => {
    it('records the raw Clipper2 mismatch for the exact rejected candidate', () => {
        const corridors = createSourceCorridors();
        const produced = unwrap(union(corridors));
        const component = produced.components[0];
        expect(component).toBeDefined();
        if (component === undefined) {
            return;
        }
        const triangles = unwrap(triangulatePolygon(component));
        const partitioned = unwrap(
            union(triangles.map((triangle) => ({ outer: triangle.vertices }))),
        );
        const missing = unwrap(
            difference(produced.components, partitioned.components),
        );
        const added = unwrap(
            difference(partitioned.components, produced.components),
        );
        const symmetric = unwrap(
            symmetricDifference(produced.components, partitioned.components),
        );
        expect(areaTwice(produced)).toBe(2160000000000n);
        expect(triangles).toHaveLength(13);
        expect(triangleArea(triangles)).toBe(2994000000000n);
        expect(areaTwice(partitioned)).toBe(2807848540000n);
        expect(areaTwice(missing)).toBe(0n);
        expect(areaTwice(added)).toBe(647848540000n);
        expect(areaTwice(symmetric)).toBe(647848540000n);
    });

    it('compiles the exact candidate with complete spatial coverage', () => {
        const result = compileRoadGeometry(
            REGION_01_UPGRADE_TRIANGULATION_CANDIDATE,
        );

        expect(result.status).toBe('valid');
        if (result.status !== 'valid') {
            return;
        }
        expect(areaTwice(result.value.required)).toBe(2160000000000n);
        expect(areaTwice(result.value.produced)).toBe(2160000000000n);
        expect(areaTwice(result.value.partitioned)).toBe(2160000000000n);
        expect(result.value.triangles).toHaveLength(14);
        expect(triangleArea(result.value.triangles)).toBe(2160000000000n);
        expect(zeroAreaDifference(result.value)).toBe(true);
        expect(result.value.triangles.every(isPositiveTriangle)).toBe(true);
        expect(uniqueTriangles(result.value.triangles)).toBe(true);
    });
});

function createSourceCorridors(): readonly IntegerPolygon[] {
    const network = REGION_01_UPGRADE_TRIANGULATION_CANDIDATE;
    const frame = { anchorX: -11, anchorZ: -6 };
    return Object.values(network.segments).map((segment) => {
        const start = network.nodes[segment.startNodeId]!.position;
        const end = network.nodes[segment.endNodeId]!.position;
        const direction = { x: end.x - start.x, z: end.z - start.z };
        const length = Math.hypot(direction.x, direction.z);
        const normal = {
            x:
                ((-direction.z / length) *
                    network.profiles[segment.profileId]!.width) /
                2,
            z:
                ((direction.x / length) *
                    network.profiles[segment.profileId]!.width) /
                2,
        };
        const corners = [
            { x: start.x - normal.x, z: start.z - normal.z },
            { x: end.x - normal.x, z: end.z - normal.z },
            { x: end.x + normal.x, z: end.z + normal.z },
            { x: start.x + normal.x, z: start.z + normal.z },
        ];
        return {
            outer: corners.map((point) => ({
                x: Math.round((point.x - frame.anchorX) / SNAP_GRID),
                z: Math.round((point.z - frame.anchorZ) / SNAP_GRID),
            })),
        };
    });
}

function triangleArea(
    triangles: readonly {
        readonly vertices: readonly [IntegerPoint, IntegerPoint, IntegerPoint];
    }[],
): bigint {
    return triangles.reduce(
        (total, triangle) => total + signedTriangleAreaTwice(triangle.vertices),
        0n,
    );
}

function signedTriangleAreaTwice(
    vertices: readonly [IntegerPoint, IntegerPoint, IntegerPoint],
): bigint {
    const [first, second, third] = vertices;
    return (
        BigInt(second.x - first.x) * BigInt(third.z - first.z) -
        BigInt(second.z - first.z) * BigInt(third.x - first.x)
    );
}

function zeroAreaDifference(geometry: {
    readonly produced: IntegerRegion;
    readonly partitioned: IntegerRegion;
}): boolean {
    const missing = difference(
        geometry.produced.components,
        geometry.partitioned.components,
    );
    const added = difference(
        geometry.partitioned.components,
        geometry.produced.components,
    );
    const symmetric = symmetricDifference(
        geometry.produced.components,
        geometry.partitioned.components,
    );
    return (
        missing.ok &&
        added.ok &&
        symmetric.ok &&
        areaTwice(missing.value) === 0n &&
        areaTwice(added.value) === 0n &&
        areaTwice(symmetric.value) === 0n
    );
}

function isPositiveTriangle(triangle: {
    readonly vertices: readonly [IntegerPoint, IntegerPoint, IntegerPoint];
}): boolean {
    return signedTriangleAreaTwice(triangle.vertices) > 0n;
}

function uniqueTriangles(
    triangles: readonly {
        readonly vertices: readonly [IntegerPoint, IntegerPoint, IntegerPoint];
    }[],
): boolean {
    const keys = triangles.map((triangle) =>
        triangle.vertices.map((point) => `${point.x}:${point.z}`).join('|'),
    );
    return new Set(keys).size === keys.length;
}

function unwrap<T>(result: { readonly ok: boolean; readonly value?: T }): T {
    if (!result.ok || result.value === undefined) {
        throw new Error('Expected a successful Clipper2 result.');
    }
    return result.value;
}
