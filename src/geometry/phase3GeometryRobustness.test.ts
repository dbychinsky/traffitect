import { describe, expect, it } from 'vitest';
import {
    areaTwice,
    difference,
    SNAP_GRID,
    symmetricDifference,
    type IntegerRegion,
} from '#/geometry/clipper2Adapter';
import {
    phase3SupportedFixtures,
    type Phase3Fixture,
} from '#/geometry/phase3Fixtures';
import { compileRoadGeometry } from '#/geometry/roadGeometryCompiler';
import type {
    CompiledRoadGeometry,
    RoadNetwork,
} from '#/geometry/roadGeometryTypes';

describe('Phase 3 geometry robustness', () => {
    it.each(phase3SupportedFixtures)(
        'compiles supported fixture: $id',
        ({ id, network: fixtureNetwork }: Phase3Fixture) => {
            const result = compileRoadGeometry(fixtureNetwork);

            expect(
                result.status,
                result.diagnostics.map(formatDiagnostic).join('\n'),
            ).toBe('valid');
            if (result.status !== 'valid') {
                return;
            }
            expect(areaTwice(result.value.required)).toBe(
                areaTwice(result.value.produced),
            );
            expect(areaTwice(result.value.produced)).toBe(
                areaTwice(result.value.partitioned),
            );
            expect(zeroAreaDifference(result.value)).toBe(true);
            expect(validTriangles(result.value)).toBe(true);
            expect(uniqueTriangles(result.value)).toBe(true);
            console.log(
                `PHASE3_FIXTURE ${JSON.stringify({
                    id,
                    requiredArea: worldArea(result.value.required),
                    producedArea: worldArea(result.value.produced),
                    partitionedArea: worldArea(result.value.partitioned),
                    triangleCount: result.value.triangles.length,
                    junctionCount: result.value.junctions.length,
                })}`,
            );
        },
    );

    it('keeps output deterministic across record order and reverse directions', () => {
        const source = phase3SupportedFixtures.find(
            ({ id }) => id === 'two-by-two-grid',
        );
        expect(source).toBeDefined();
        if (source === undefined) {
            return;
        }

        const first = compileRoadGeometry(source.network);
        const second = compileRoadGeometry(reverseNetwork(source.network));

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
        expect(second.value.junctions).toEqual(first.value.junctions);
        expect(second.value.sourceToCompiled).toEqual(
            first.value.sourceToCompiled,
        );
    });

    it('rejects crossings that collapse to one lattice coordinate', () => {
        const result = compileRoadGeometry(createCollapsedCrossingNetwork());

        expect(result.status).toBe('rejected');
        expect(result.diagnostics).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ code: 'AMBIGUOUS_INTERSECTION' }),
            ]),
        );
    });

    it('rejects unsafe and degenerate inputs explicitly', () => {
        const zeroLength = compileRoadGeometry(
            createNetwork(
                [
                    {
                        id: 'zero',
                        startNodeId: 'a',
                        endNodeId: 'b',
                        profileId: 'local',
                    },
                ],
                [
                    { id: 'a', position: { x: 0, z: 0 } },
                    { id: 'b', position: { x: 0, z: 0 } },
                ],
            ),
        );
        const nonFinite = compileRoadGeometry(
            createNetwork(
                [
                    {
                        id: 'nan',
                        startNodeId: 'a',
                        endNodeId: 'b',
                        profileId: 'local',
                    },
                ],
                [
                    { id: 'a', position: { x: 0, z: 0 } },
                    { id: 'b', position: { x: Number.NaN, z: 1 } },
                ],
            ),
        );

        expect(diagnosticCodes(zeroLength)).toContain('ZERO_LENGTH_SEGMENT');
        expect(diagnosticCodes(nonFinite)).toContain('INVALID_COORDINATE');
    });
});

function zeroAreaDifference(geometry: CompiledRoadGeometry): boolean {
    const missing = difference(
        geometry.required.components,
        geometry.produced.components,
    );
    const added = difference(
        geometry.produced.components,
        geometry.required.components,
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

function validTriangles(geometry: CompiledRoadGeometry): boolean {
    return geometry.triangles.every((triangle) => {
        const [first, second, third] = triangle.vertices;
        const area =
            BigInt(second.x - first.x) * BigInt(third.z - first.z) -
            BigInt(second.z - first.z) * BigInt(third.x - first.x);
        return area > 0n;
    });
}

function uniqueTriangles(geometry: CompiledRoadGeometry): boolean {
    const keys = geometry.triangles.map((triangle) =>
        triangle.vertices.map((point) => `${point.x}:${point.z}`).join('|'),
    );
    return new Set(keys).size === keys.length;
}

function reverseNetwork(network: RoadNetwork): RoadNetwork {
    const segments = Object.values(network.segments)
        .reverse()
        .map((segment) => ({
            ...segment,
            startNodeId: segment.endNodeId,
            endNodeId: segment.startNodeId,
        }));
    const nodes = Object.values(network.nodes).reverse();
    return createNetwork(segments, nodes);
}

function createCollapsedCrossingNetwork(): RoadNetwork {
    return createNetwork(
        [
            {
                id: 'horizontal-a',
                startNodeId: 'a-west',
                endNodeId: 'a-east',
                profileId: 'local',
            },
            {
                id: 'vertical-a',
                startNodeId: 'a-south',
                endNodeId: 'a-north',
                profileId: 'local',
            },
            {
                id: 'horizontal-b',
                startNodeId: 'b-west',
                endNodeId: 'b-east',
                profileId: 'local',
            },
            {
                id: 'vertical-b',
                startNodeId: 'b-south',
                endNodeId: 'b-north',
                profileId: 'local',
            },
        ],
        [
            { id: 'a-west', position: { x: -10, z: 0 } },
            { id: 'a-east', position: { x: 10, z: 0 } },
            { id: 'a-south', position: { x: 0, z: -10 } },
            { id: 'a-north', position: { x: 0, z: 10 } },
            { id: 'b-west', position: { x: -10, z: 0.000004 } },
            { id: 'b-east', position: { x: 10, z: 0.000004 } },
            { id: 'b-south', position: { x: 0.000004, z: -10 } },
            { id: 'b-north', position: { x: 0.000004, z: 10 } },
        ],
    );
}

function createNetwork(
    segments: readonly RoadNetwork['segments'][string][],
    nodes: readonly RoadNetwork['nodes'][string][],
): RoadNetwork {
    return {
        nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
        segments: Object.fromEntries(
            segments.map((segment) => [segment.id, segment]),
        ),
        profiles: { local: { id: 'local', width: 2 } },
    };
}

function diagnosticCodes(
    result: ReturnType<typeof compileRoadGeometry>,
): readonly string[] {
    return result.diagnostics.map((diagnostic) => diagnostic.code);
}

function formatDiagnostic(diagnostic: {
    readonly code: string;
    readonly message: string;
}): string {
    return `${diagnostic.code}: ${diagnostic.message}`;
}

function worldArea(region: IntegerRegion): number {
    return (Number(areaTwice(region)) * SNAP_GRID ** 2) / 2;
}
