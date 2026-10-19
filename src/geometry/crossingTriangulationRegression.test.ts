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
import { CROSSING_TRIANGULATION_REGRESSION_CANDIDATE } from '#/geometry/fixtures/crossingTriangulationRegression';
import { compileRoadGeometry } from '#/geometry/roadGeometryCompiler';
import type { RoadNetwork } from '#/geometry/roadGeometryTypes';

describe('crossing triangulation regression', () => {
    it('compiles the exact browser-reported candidate after the fix', () => {
        const result = compileRoadGeometry(
            CROSSING_TRIANGULATION_REGRESSION_CANDIDATE,
        );

        expect(result.status, result.diagnostics.join('\n')).toBe('valid');
        if (result.status !== 'valid') {
            return;
        }
        expect(result.value.produced.components).toHaveLength(1);
        expect(result.value.produced.components[0]?.outer).toHaveLength(32);
        expect(result.value.produced.components[0]?.holes).toHaveLength(2);
        expect(areaTwice(result.value.required)).toBe(2980322272987n);
        expect(areaTwice(result.value.produced)).toBe(2980322272987n);
        expect(areaTwice(result.value.partitioned)).toBe(2980322272987n);
        expect(result.value.triangles).toHaveLength(39);
        expect(triangleArea(result.value.triangles)).toBe(2980322272987n);
        expect(zeroAreaDifference(result.value)).toBe(true);
        expect(result.value.triangles.every(isPositiveTriangle)).toBe(true);
        expect(uniqueTriangles(result.value.triangles)).toBe(true);
    });

    it('records exact component and raw triangulator evidence', () => {
        const frame = {
            anchorX: Math.min(
                ...Object.values(
                    CROSSING_TRIANGULATION_REGRESSION_CANDIDATE.nodes,
                ).map((node) => node.position.x),
            ),
            anchorZ: Math.min(
                ...Object.values(
                    CROSSING_TRIANGULATION_REGRESSION_CANDIDATE.nodes,
                ).map((node) => node.position.z),
            ),
        };
        const corridors = Object.values(
            CROSSING_TRIANGULATION_REGRESSION_CANDIDATE.segments,
        ).map((segment) => createCorridor(segment.id, frame));
        const produced = unwrap(union(corridors));
        const componentEvidence = produced.components.map(
            (component, componentIndex) => {
                const raw = unwrap(triangulatePolygon(component));
                const partitioned = unwrap(
                    union(
                        raw.map((triangle) => ({ outer: triangle.vertices })),
                    ),
                );
                const missing = unwrap(
                    difference([component], partitioned.components),
                );
                const added = unwrap(
                    difference(partitioned.components, [component]),
                );
                const symmetric = unwrap(
                    symmetricDifference([component], partitioned.components),
                );
                return {
                    componentIndex,
                    outerVertexCount: component.outer.length,
                    holeCount: component.holes?.length ?? 0,
                    expectedAreaTwice: areaTwice({
                        components: [component],
                    }).toString(),
                    rawTriangleCount: raw.length,
                    rawTriangleAreaTwice: triangleArea(raw).toString(),
                    rawPartitionAreaTwice: areaTwice(partitioned).toString(),
                    missingAreaTwice: areaTwice(missing).toString(),
                    addedAreaTwice: areaTwice(added).toString(),
                    symmetricAreaTwice: areaTwice(symmetric).toString(),
                };
            },
        );
        console.log(
            `CROSSING_GEOMETRY ${JSON.stringify({
                frame,
                sourceCorridorCount: corridors.length,
                producedComponentCount: produced.components.length,
                producedAreaTwice: areaTwice(produced).toString(),
                componentEvidence,
                snapGrid: SNAP_GRID,
            })}`,
        );
        expect(componentEvidence).toEqual([
            {
                componentIndex: 0,
                outerVertexCount: 32,
                holeCount: 2,
                expectedAreaTwice: '2980322272987',
                rawTriangleCount: 38,
                rawTriangleAreaTwice: '2939447557575',
                rawPartitionAreaTwice: '2929946974575',
                missingAreaTwice: '52109214206',
                addedAreaTwice: '1733866800',
                symmetricAreaTwice: '53843081006',
            },
        ]);
        expect(produced.components.length).toBeGreaterThan(0);
    });

    it.each([15, 10, 5])(
        'supports a valid %d-degree crossing without area loss',
        (angle) => {
            const result = compileRoadGeometry(createAngleCrossing(angle));

            expect(result.status).toBe('valid');
            if (result.status !== 'valid') {
                return;
            }
            expect(result.value.junctions[0]?.kind).toBe('crossing');
            expect(zeroAreaDifference(result.value)).toBe(true);
            expect(result.value.triangles.every(isPositiveTriangle)).toBe(true);
        },
    );

    it('keeps the exact crossing output stable across source order and direction', () => {
        const first = compileRoadGeometry(
            CROSSING_TRIANGULATION_REGRESSION_CANDIDATE,
        );
        const second = compileRoadGeometry(
            reverseNetwork(CROSSING_TRIANGULATION_REGRESSION_CANDIDATE),
        );

        expect(first.status).toBe('valid');
        expect(second.status).toBe('valid');
        if (first.status !== 'valid' || second.status !== 'valid') {
            return;
        }
        expect(JSON.stringify(second.value.produced)).toBe(
            JSON.stringify(first.value.produced),
        );
        expect(JSON.stringify(second.value.partitioned)).toBe(
            JSON.stringify(first.value.partitioned),
        );
        expect(
            second.value.junctions.map(({ id, kind, segmentIds }) => ({
                id,
                kind,
                segmentIds,
            })),
        ).toEqual(
            first.value.junctions.map(({ id, kind, segmentIds }) => ({
                id,
                kind,
                segmentIds,
            })),
        );
        for (const [index, junction] of second.value.junctions.entries()) {
            expect(junction.position.x).toBeCloseTo(
                first.value.junctions[index]!.position.x,
                12,
            );
            expect(junction.position.z).toBeCloseTo(
                first.value.junctions[index]!.position.z,
                12,
            );
        }
    });
});

function createCorridor(
    segmentId: string,
    frame: { readonly anchorX: number; readonly anchorZ: number },
): IntegerPolygon {
    const segment =
        CROSSING_TRIANGULATION_REGRESSION_CANDIDATE.segments[segmentId]!;
    const start =
        CROSSING_TRIANGULATION_REGRESSION_CANDIDATE.nodes[segment.startNodeId]!
            .position;
    const end =
        CROSSING_TRIANGULATION_REGRESSION_CANDIDATE.nodes[segment.endNodeId]!
            .position;
    const direction = { x: end.x - start.x, z: end.z - start.z };
    const length = Math.hypot(direction.x, direction.z);
    const width =
        CROSSING_TRIANGULATION_REGRESSION_CANDIDATE.profiles[segment.profileId]!
            .width;
    const normal = {
        x: ((-direction.z / length) * width) / 2,
        z: ((direction.x / length) * width) / 2,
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
}

function triangleArea(
    triangles: readonly {
        readonly vertices: readonly [IntegerPoint, IntegerPoint, IntegerPoint];
    }[],
): bigint {
    return triangles.reduce(
        (total, triangle) => total + signedAreaTwice(triangle.vertices),
        0n,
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
    return signedAreaTwice(triangle.vertices) > 0n;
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

function createAngleCrossing(angleDegrees: number): RoadNetwork {
    const angle = (angleDegrees * Math.PI) / 180;
    const direction = { x: Math.cos(angle) * 20, z: Math.sin(angle) * 20 };
    return {
        nodes: {
            baselineStart: {
                id: 'baselineStart',
                position: { x: -20, z: 0 },
            },
            baselineEnd: {
                id: 'baselineEnd',
                position: { x: 20, z: 0 },
            },
            angleStart: {
                id: 'angleStart',
                position: { x: -direction.x, z: -direction.z },
            },
            angleEnd: {
                id: 'angleEnd',
                position: { x: direction.x, z: direction.z },
            },
        },
        segments: {
            baseline: {
                id: 'baseline',
                startNodeId: 'baselineStart',
                endNodeId: 'baselineEnd',
                profileId: 'local',
            },
            angled: {
                id: 'angled',
                startNodeId: 'angleStart',
                endNodeId: 'angleEnd',
                profileId: 'local',
            },
        },
        profiles: { local: { id: 'local', width: 2 } },
    };
}

function reverseNetwork(network: RoadNetwork): RoadNetwork {
    return {
        ...network,
        nodes: Object.fromEntries(
            Object.values(network.nodes)
                .reverse()
                .map((node) => [node.id, node]),
        ),
        segments: Object.fromEntries(
            Object.values(network.segments)
                .reverse()
                .map((segment) => [
                    segment.id,
                    {
                        ...segment,
                        startNodeId: segment.endNodeId,
                        endNodeId: segment.startNodeId,
                    },
                ]),
        ),
    };
}

function signedAreaTwice(
    points: readonly [
        { x: number; z: number },
        { x: number; z: number },
        { x: number; z: number },
    ],
): bigint {
    const [first, second, third] = points;
    return (
        BigInt(second.x - first.x) * BigInt(third.z - first.z) -
        BigInt(second.z - first.z) * BigInt(third.x - first.x)
    );
}

function unwrap<T>(result: { readonly ok: boolean; readonly value?: T }): T {
    if (!result.ok || result.value === undefined) {
        throw new Error('Expected a successful Clipper2 result.');
    }
    return result.value;
}
