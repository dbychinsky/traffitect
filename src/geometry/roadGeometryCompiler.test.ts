import { describe, expect, it } from 'vitest';
import {
    areaTwice,
    SNAP_GRID,
    symmetricDifference,
    union,
} from '#/geometry/clipper2Adapter';
import { compileRoadGeometry } from '#/geometry/roadGeometryCompiler';
import { triangulateRegion } from '#/geometry/roadGeometryTriangulation';
import type {
    CompiledRoadGeometry,
    RoadNode,
    RoadNetwork,
    RoadSegment,
    WorldPoint,
} from '#/geometry/roadGeometryTypes';

const localProfile = { id: 'local', width: 2 };

describe('Phase 1 road geometry compiler', () => {
    it('accepts an empty network as valid empty geometry', () => {
        const result = compileRoadGeometry({
            nodes: {},
            segments: {},
            profiles: { local: localProfile },
        });

        expect(result).toEqual({
            status: 'valid',
            value: {
                frame: { anchorX: 0, anchorZ: 0 },
                required: { components: [] },
                produced: { components: [] },
                partitioned: { components: [] },
                triangles: [],
                segments: [],
                junctions: [],
                sourceToCompiled: [],
            },
            diagnostics: [],
        });
    });

    it('compiles one straight segment with a positive canonical surface', () => {
        const geometry = compileValid(
            network(
                [segment('road-a', 'a', 'b')],
                [node('a', 0, 0), node('b', 10, 0)],
            ),
        );

        expect(geometry.segments).toHaveLength(1);
        expect(geometry.triangles).toHaveLength(2);
        expect(areaTwice(geometry.required)).toBe(areaTwice(geometry.produced));
        expect(geometry.sourceToCompiled[0]?.pieceIds).toEqual(['road-a#0']);
    });

    it('compiles a planar cubic corridor with exact positive coverage', () => {
        const geometry = compileValid(
            network(
                [
                    {
                        ...segment('curve-a', 'a', 'b'),
                        geometry: {
                            kind: 'cubic-bezier',
                            startControl: { x: 0, z: 8 },
                            endControl: { x: 10, z: 8 },
                        },
                    },
                ],
                [node('a', 0, 0), node('b', 10, 0)],
            ),
        );

        expect(geometry.segments[0]?.corridor.outer.length).toBeGreaterThan(4);
        expect(geometry.triangles.length).toBeGreaterThan(2);
        expect(areaTwice(geometry.required)).toBe(areaTwice(geometry.produced));
        expect(areaTwice(geometry.produced)).toBe(
            areaTwice(geometry.partitioned),
        );
    });

    it('uses the exact cubic endpoint tangent for the corridor offset', () => {
        const geometry = compileValid(
            network(
                [
                    {
                        ...segment('curve-a', 'a', 'b'),
                        geometry: {
                            kind: 'cubic-bezier',
                            startControl: { x: 4, z: 0 },
                            endControl: { x: 0, z: 4 },
                        },
                    },
                ],
                [node('a', 0, 0), node('b', 4, 4)],
            ),
        );

        const corridor = geometry.segments[0]?.corridor.outer ?? [];
        const startOffsets = corridor
            .map((point) => ({
                x: point.x * SNAP_GRID,
                z: point.z * SNAP_GRID,
            }))
            .filter((point) => Math.abs(point.x) < 0.00001);

        expect(startOffsets).toHaveLength(2);
        expect(startOffsets.map((point) => point.z)).toEqual([
            expect.closeTo(-1, 6),
            expect.closeTo(1, 6),
        ]);
    });

    it('creates parameterized pieces for a straight crossing a cubic', () => {
        const geometry = compileValid(
            network(
                [
                    {
                        ...segment('curve-a', 'a', 'b'),
                        geometry: {
                            kind: 'cubic-bezier',
                            startControl: { x: 0, z: 8 },
                            endControl: { x: 10, z: -8 },
                        },
                    },
                    segment('line-b', 'c', 'd'),
                ],
                [
                    node('a', 0, 0),
                    node('b', 10, 0),
                    node('c', 5, -10),
                    node('d', 5, 10),
                ],
            ),
        );

        expect(geometry.junctions[0]?.kind).toBe('crossing');
        expect(
            geometry.segments.flatMap((segment) => segment.pieces),
        ).toHaveLength(4);
        expect(
            geometry.segments
                .find((segment) => segment.sourceSegmentId === 'curve-a')
                ?.pieces.every(
                    (piece) =>
                        piece.startParameter >= 0 && piece.endParameter <= 1,
                ),
        ).toBe(true);
    });

    it('keeps curved pavement canonical when source endpoints are reversed', () => {
        const forward = compileValid(
            network(
                [
                    {
                        ...segment('curve-a', 'a', 'b'),
                        geometry: {
                            kind: 'cubic-bezier',
                            startControl: { x: 0, z: 8 },
                            endControl: { x: 10, z: 8 },
                        },
                    },
                ],
                [node('a', 0, 0), node('b', 10, 0)],
            ),
        );
        const reversed = compileValid(
            network(
                [
                    {
                        ...segment('curve-a', 'b', 'a'),
                        geometry: {
                            kind: 'cubic-bezier',
                            startControl: { x: 10, z: 8 },
                            endControl: { x: 0, z: 8 },
                        },
                    },
                ],
                [node('b', 10, 0), node('a', 0, 0)],
            ),
        );

        expect(reversed.produced).toEqual(forward.produced);
        expect(reversed.partitioned).toEqual(forward.partitioned);
    });

    it('compiles endpoint-connected roads and creates a stable endpoint junction', () => {
        const geometry = compileValid(
            network(
                [segment('road-a', 'a', 'b'), segment('road-b', 'b', 'c')],
                [node('a', 0, 0), node('b', 10, 0), node('c', 10, 10)],
            ),
        );

        expect(geometry.junctions).toEqual([
            {
                id: 'junction-node-b',
                kind: 'endpoint',
                position: { x: 10, z: 0 },
                segmentIds: ['road-a', 'road-b'],
            },
        ]);
    });

    it('compiles perpendicular and diagonal crossings with split mappings', () => {
        const perpendicular = compileValid(
            network(
                [
                    segment('horizontal', 'a', 'b'),
                    segment('vertical', 'c', 'd'),
                ],
                [
                    node('a', -10, 0),
                    node('b', 10, 0),
                    node('c', 0, -10),
                    node('d', 0, 10),
                ],
            ),
        );
        const diagonal = compileValid(
            network(
                [
                    segment('diagonal-a', 'a', 'b'),
                    segment('diagonal-b', 'c', 'd'),
                ],
                [
                    node('a', -10, -10),
                    node('b', 10, 10),
                    node('c', -10, 10),
                    node('d', 10, -10),
                ],
            ),
        );

        expect(perpendicular.junctions[0]?.kind).toBe('crossing');
        expect(
            perpendicular.segments.flatMap((segment) => segment.pieces),
        ).toHaveLength(4);
        expect(diagonal.junctions[0]?.kind).toBe('crossing');
        expect(
            diagonal.segments.flatMap((segment) => segment.pieces),
        ).toHaveLength(4);
    });

    it('compiles a T-junction with a synthetic deterministic junction ID', () => {
        const geometry = compileValid(
            network(
                [segment('main', 'a', 'b'), segment('branch', 'c', 'd')],
                [
                    node('a', -10, 0),
                    node('b', 10, 0),
                    node('c', 0, 0),
                    node('d', 0, 10),
                ],
            ),
        );

        expect(geometry.junctions[0]?.id).toBe('junction-t-branch--main');
        expect(geometry.junctions[0]?.kind).toBe('t-junction');
        expect(
            geometry.sourceToCompiled.flatMap((mapping) => mapping.pieceIds),
        ).toHaveLength(3);
    });

    it('keeps physical coverage stable when segment directions and input order reverse', () => {
        const forward = compileValid(
            network(
                [segment('road-a', 'a', 'b'), segment('road-b', 'c', 'd')],
                [
                    node('a', -10, 0),
                    node('b', 10, 0),
                    node('c', 0, -10),
                    node('d', 0, 10),
                ],
            ),
        );
        const reversed = compileValid(
            network(
                [segment('road-b', 'd', 'c'), segment('road-a', 'b', 'a')],
                [
                    node('d', 0, 10),
                    node('c', 0, -10),
                    node('b', 10, 0),
                    node('a', -10, 0),
                ],
            ),
        );

        expect(JSON.stringify(reversed.produced)).toBe(
            JSON.stringify(forward.produced),
        );
        expect(JSON.stringify(reversed.partitioned)).toBe(
            JSON.stringify(forward.partitioned),
        );
        expect(
            reversed.segments.map((segment) => segment.sourceSegmentId),
        ).toEqual(['road-a', 'road-b']);
    });

    it('supports disconnected components and preserves exact triangle area', () => {
        const geometry = compileValid(
            network(
                [segment('left', 'a', 'b'), segment('right', 'c', 'd')],
                [
                    node('a', 0, 0),
                    node('b', 10, 0),
                    node('c', 30, 0),
                    node('d', 40, 0),
                ],
            ),
        );
        const triangleArea = geometry.triangles.reduce(
            (total, triangle) => total + signedAreaTwice(triangle.vertices),
            0n,
        );

        expect(geometry.produced.components).toHaveLength(2);
        expect(triangleArea).toBe(areaTwice(geometry.produced));
        expect(
            geometry.triangles.every(
                (triangle) => triangleAreaTwice(triangle.vertices) > 0n,
            ),
        ).toBe(true);
    });

    it('triangulates a region with a hole without dropping its area', () => {
        const result = triangulateRegion({
            components: [
                {
                    outer: square(0, 0, 100),
                    holes: [square(25, 25, 50)],
                },
            ],
        });

        expect(result.ok).toBe(true);
        if (!result.ok) {
            return;
        }
        const triangleArea = result.value.reduce(
            (total, triangle) => total + signedAreaTwice(triangle.vertices),
            0n,
        );
        const partitioned = union(
            result.value.map((triangle) => ({ outer: triangle.vertices })),
        );
        expect(partitioned.ok).toBe(true);
        if (!partitioned.ok) {
            return;
        }
        const difference = symmetricDifference(
            [{ outer: square(0, 0, 100), holes: [square(25, 25, 50)] }],
            partitioned.value.components,
        );
        expect(triangleArea).toBe(15000n);
        expect(difference.ok).toBe(true);
        if (difference.ok) {
            expect(areaTwice(difference.value)).toBe(0n);
        }
    });

    it('rejects zero-length and unsafe lattice conversions without partial geometry', () => {
        const zeroLength = compileRoadGeometry(
            network(
                [segment('zero', 'a', 'b')],
                [node('a', 0, 0), node('b', 0, 0)],
            ),
        );
        const unsafe = compileRoadGeometry(
            network(
                [segment('unsafe', 'a', 'b')],
                [node('a', 0, 0), node('b', 1e20, 0)],
            ),
        );

        expect(zeroLength.status).toBe('rejected');
        expect(diagnosticCodes(zeroLength)).toContain('ZERO_LENGTH_SEGMENT');
        expect(unsafe.status).toBe('rejected');
        expect(diagnosticCodes(unsafe)).toContain('UNSAFE_LATTICE_COORDINATE');
    });

    it('rejects parallel overlapping segments instead of inventing a fallback', () => {
        const result = compileRoadGeometry(
            network(
                [segment('first', 'a', 'b'), segment('second', 'c', 'd')],
                [
                    node('a', 0, 0),
                    node('b', 10, 0),
                    node('c', 5, 0),
                    node('d', 15, 0),
                ],
            ),
        );

        expect(result.status).toBe('rejected');
        expect(diagnosticCodes(result)).toContain(
            'UNSUPPORTED_PARALLEL_OVERLAP',
        );
    });

    it('rejects near-parallel segments that share a geometric area', () => {
        const result = compileRoadGeometry(
            network(
                [segment('first', 'a', 'b'), segment('second', 'c', 'd')],
                [
                    node('a', 0, 0),
                    node('b', 10, 0.001),
                    node('c', 0, 0.0005),
                    node('d', 10, 0.00150000005),
                ],
            ),
        );

        expect(result.status).toBe('rejected');
        expect(diagnosticCodes(result)).toContain('AMBIGUOUS_INTERSECTION');
    });
});

function compileValid(networkValue: RoadNetwork): CompiledRoadGeometry {
    const result = compileRoadGeometry(networkValue);
    if (result.status === 'rejected') {
        throw new Error(
            result.diagnostics
                .map((diagnostic) => diagnostic.message)
                .join('\n'),
        );
    }
    return result.value;
}

function network(
    segments: readonly RoadSegment[],
    nodes: readonly RoadNode[],
): RoadNetwork {
    return {
        nodes: Object.fromEntries(nodes.map((item) => [item.id, item])),
        segments: Object.fromEntries(segments.map((item) => [item.id, item])),
        profiles: { local: localProfile },
    };
}

function node(id: string, x: number, z: number): RoadNode {
    return { id, position: { x, z } };
}

function segment(
    id: string,
    startNodeId: string,
    endNodeId: string,
): RoadSegment {
    return { id, startNodeId, endNodeId, profileId: 'local' };
}

function diagnosticCodes(
    result: ReturnType<typeof compileRoadGeometry>,
): readonly string[] {
    return result.diagnostics.map((diagnostic) => diagnostic.code);
}

function square(
    x: number,
    z: number,
    size: number,
): readonly [{ x: number; z: number }, ...{ x: number; z: number }[]] {
    return [
        { x, z },
        { x: x + size, z },
        { x: x + size, z: z + size },
        { x, z: z + size },
    ];
}

function signedAreaTwice(points: readonly WorldPoint[]): bigint {
    let area = 0n;
    for (let index = 0; index < points.length; index += 1) {
        const first = points[index]!;
        const second = points[(index + 1) % points.length]!;
        area += BigInt(first.x) * BigInt(second.z);
        area -= BigInt(second.x) * BigInt(first.z);
    }
    return area;
}

function triangleAreaTwice(points: readonly WorldPoint[]): bigint {
    return signedAreaTwice(points);
}
