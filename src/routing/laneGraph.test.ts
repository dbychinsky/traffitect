import { describe, expect, it } from 'vitest';
import type {
    RoadNetwork,
    RoadSegment,
    WorldPoint,
} from '#/geometry/roadGeometryTypes';
import { deriveLaneGraph, type LaneGraph } from './laneGraph';

describe('directed lane graph derivation', () => {
    it('derives stable opposite-direction lanes on the right side of a road', () => {
        const graph = createValidGraph(
            createNetwork(
                [node('a', 0, 0), node('b', 10, 0)],
                [segment('ab', 'a', 'b')],
            ),
        );

        const forward = graph.lanes['ab:forward:0']!;
        const reverse = graph.lanes['ab:reverse:0']!;

        expect(forward).toMatchObject({
            segmentId: 'ab',
            direction: 'forward',
            entryNodeId: 'a',
            exitNodeId: 'b',
            lateralOffset: 0.5,
        });
        expect(reverse).toMatchObject({
            direction: 'reverse',
            entryNodeId: 'b',
            exitNodeId: 'a',
            lateralOffset: 0.5,
        });
        expect(forward.centerline[0]?.position.z).toBeCloseTo(0.5, 8);
        expect(reverse.centerline[0]?.position.z).toBeCloseTo(-0.5, 8);
        expect(forward.length).toBeCloseTo(10, 8);
        expect(reverse.length).toBeCloseTo(10, 8);
    });

    it('preserves physical right-hand lanes when source orientation is reversed', () => {
        const first = createValidGraph(
            createNetwork(
                [node('a', 0, 0), node('b', 10, 0)],
                [segment('ab', 'a', 'b')],
            ),
        );
        const reversed = createValidGraph(
            createNetwork(
                [node('a', 0, 0), node('b', 10, 0)],
                [segment('ba', 'b', 'a')],
            ),
        );

        expect(reversed.lanes['ba:reverse:0']!.centerline).toHaveLength(
            first.lanes['ab:forward:0']!.centerline.length,
        );
        expect(reversed.lanes['ba:forward:0']!.centerline).toHaveLength(
            first.lanes['ab:reverse:0']!.centerline.length,
        );
        expect(reversed.lanes['ba:reverse:0']!.centerline[0]?.position).toEqual(
            first.lanes['ab:forward:0']!.centerline[0]?.position,
        );
        expect(reversed.lanes['ba:forward:0']!.centerline[0]?.position).toEqual(
            first.lanes['ab:reverse:0']!.centerline[0]?.position,
        );
    });

    it('samples cubic lane centerlines by arc length in both directions', () => {
        const graph = createValidGraph(
            createNetwork(
                [node('a', 0, 0), node('b', 10, 0)],
                [
                    {
                        ...segment('curve', 'a', 'b'),
                        geometry: {
                            kind: 'cubic-bezier',
                            startControl: { x: 0, z: 10 },
                            endControl: { x: 10, z: 10 },
                        },
                    },
                ],
                4,
            ),
        );
        const forward = graph.lanes['curve:forward:0']!;
        const reverse = graph.lanes['curve:reverse:0']!;

        expect(forward.centerline.length).toBeGreaterThan(2);
        expect(forward.length).toBeGreaterThan(10);
        expect(forward.centerline.every(isFiniteLanePoint)).toBe(true);
        expect(reverse.centerline[0]?.position.x).not.toBeCloseTo(
            forward.centerline.at(-1)?.position.x ?? 0,
            8,
        );
        expect(reverse.centerline.at(-1)?.position.x).not.toBeCloseTo(
            forward.centerline[0]?.position.x ?? 0,
            8,
        );
    });

    it('creates deterministic straight, left, and right movements at a T junction', () => {
        const graph = createValidGraph(
            createNetwork(
                [
                    node('west', -10, 0),
                    node('center', 0, 0),
                    node('east', 10, 0),
                    node('south', 0, 10),
                ],
                [
                    segment('west-center', 'west', 'center'),
                    segment('center-east', 'center', 'east'),
                    segment('center-south', 'center', 'south'),
                ],
            ),
        );
        const movements = graph.connections.filter(
            (connection) => connection.junctionNodeId === 'center',
        );

        expect(movements.map((connection) => connection.turnKind)).toEqual(
            expect.arrayContaining(['straight', 'right', 'left']),
        );
        expect(
            movements.every(
                (connection) =>
                    connection.fromLaneId.split(':')[0] !==
                    connection.toLaneId.split(':')[0],
            ),
        ).toBe(true);
    });

    it('does not connect a visual crossing without a shared source node', () => {
        const graph = createValidGraph(
            createNetwork(
                [
                    node('west', -10, 0),
                    node('east', 10, 0),
                    node('north', 0, -10),
                    node('south', 0, 10),
                ],
                [
                    segment('horizontal', 'west', 'east'),
                    segment('vertical', 'north', 'south'),
                ],
            ),
        );

        expect(graph.connections).toHaveLength(0);
    });

    it('rejects degenerate centerlines with typed diagnostics and no lanes', () => {
        const result = deriveLaneGraph(
            createNetwork([node('a', 0, 0)], [segment('zero', 'a', 'a')]),
        );

        expect(result.status).toBe('rejected');
        expect(result.diagnostics[0]?.code).toBe('INVALID_CENTERLINE');
        expect(Object.keys(result.graph.lanes)).toHaveLength(0);
    });

    it('produces equivalent lane IDs when source records are reordered', () => {
        const firstNetwork = createNetwork(
            [node('a', 0, 0), node('b', 10, 0), node('c', 20, 0)],
            [segment('ab', 'a', 'b'), segment('bc', 'b', 'c')],
        );
        const secondNetwork: RoadNetwork = {
            ...firstNetwork,
            nodes: Object.fromEntries(
                Object.entries(firstNetwork.nodes).reverse(),
            ),
            segments: Object.fromEntries(
                Object.entries(firstNetwork.segments).reverse(),
            ),
        };

        const first = createValidGraph(firstNetwork);
        const second = createValidGraph(secondNetwork);

        expect(Object.keys(second.lanes)).toEqual(Object.keys(first.lanes));
        expect(second.connections).toEqual(first.connections);
    });
});

function createValidGraph(network: RoadNetwork): LaneGraph {
    const result = deriveLaneGraph(network);
    expect(result.status).toBe('valid');
    if (result.status !== 'valid') {
        throw new Error('Expected a valid lane graph fixture.');
    }
    return result.graph;
}

function createNetwork(
    nodes: readonly RoadNetwork['nodes'][string][],
    segments: readonly RoadSegment[],
    width = 2,
): RoadNetwork {
    return {
        nodes: Object.fromEntries(nodes.map((item) => [item.id, item])),
        segments: Object.fromEntries(segments.map((item) => [item.id, item])),
        profiles: { local: { id: 'local', width } },
        identity: { networkId: 'lane-test-network' },
    };
}

function node(id: string, x: number, z: number): RoadNetwork['nodes'][string] {
    return { id, position: { x, z } };
}

function segment(
    id: string,
    startNodeId: string,
    endNodeId: string,
): RoadSegment {
    return { id, startNodeId, endNodeId, profileId: 'local' };
}

function isFiniteLanePoint(point: {
    readonly position: WorldPoint;
    readonly tangent: WorldPoint;
}): boolean {
    return (
        Number.isFinite(point.position.x) &&
        Number.isFinite(point.position.z) &&
        Number.isFinite(point.tangent.x) &&
        Number.isFinite(point.tangent.z)
    );
}
