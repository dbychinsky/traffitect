import { describe, expect, it } from 'vitest';
import type { RoadNetwork, RoadSegment } from '#/geometry/roadGeometryTypes';
import { deriveLaneGraph } from './laneGraph';
import { findDirectedLaneRoute } from './laneRouter';

describe('directed lane router', () => {
    it('routes in the requested direction and preserves lane transitions', () => {
        const graph = createGraph(
            createNetwork(
                [node('a', 0, 0), node('b', 10, 0), node('c', 20, 0)],
                [segment('ab', 'a', 'b'), segment('bc', 'b', 'c')],
            ),
        );

        const forward = findDirectedLaneRoute({
            graph,
            origin: { nodeId: 'a' },
            destination: { nodeId: 'c' },
        });
        const reverse = findDirectedLaneRoute({
            graph,
            origin: { nodeId: 'c' },
            destination: { nodeId: 'a' },
        });

        expect(forward).toMatchObject({
            kind: 'found',
            laneIds: ['ab:forward:0', 'bc:forward:0'],
        });
        expect(reverse).toMatchObject({
            kind: 'found',
            laneIds: ['bc:reverse:0', 'ab:reverse:0'],
        });
    });

    it('returns unreachable when a closed source segment blocks the directed path', () => {
        const graph = createGraph(
            createNetwork(
                [node('a', 0, 0), node('b', 10, 0), node('c', 20, 0)],
                [segment('ab', 'a', 'b'), segment('bc', 'b', 'c')],
            ),
        );

        const result = findDirectedLaneRoute({
            graph,
            origin: { nodeId: 'a' },
            destination: { nodeId: 'c' },
            unavailableSegmentIds: new Set(['bc']),
        });

        expect(result).toMatchObject({ kind: 'unreachable' });
    });

    it('finds a permitted turn at a connected T junction', () => {
        const graph = createGraph(
            createNetwork(
                [
                    node('west', -10, 0),
                    node('center', 0, 0),
                    node('south', 0, 10),
                ],
                [
                    segment('west-center', 'west', 'center'),
                    segment('center-south', 'center', 'south'),
                ],
            ),
        );

        const result = findDirectedLaneRoute({
            graph,
            origin: { nodeId: 'west' },
            destination: { nodeId: 'south' },
        });

        expect(result.kind).toBe('found');
        if (result.kind === 'found') {
            expect(result.connectionIds).toHaveLength(1);
            expect(result.totalDistance).toBeGreaterThan(20);
        }
    });

    it('does not route through a crossing without a source junction', () => {
        const graph = createGraph(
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

        expect(
            findDirectedLaneRoute({
                graph,
                origin: { nodeId: 'west' },
                destination: { nodeId: 'north' },
            }),
        ).toMatchObject({ kind: 'unreachable' });
    });

    it('supports explicit lane endpoints and rejects unknown endpoints', () => {
        const graph = createGraph(
            createNetwork(
                [node('a', 0, 0), node('b', 10, 0)],
                [segment('ab', 'a', 'b')],
            ),
        );

        expect(
            findDirectedLaneRoute({
                graph,
                origin: { laneId: 'ab:forward:0' },
                destination: { laneId: 'ab:forward:0' },
            }),
        ).toMatchObject({
            kind: 'found',
            laneIds: ['ab:forward:0'],
        });
        expect(
            findDirectedLaneRoute({
                graph,
                origin: { laneId: 'missing' },
                destination: { nodeId: 'b' },
            }),
        ).toMatchObject({ kind: 'invalid-endpoint' });
    });

    it('uses stable lane IDs to break equal-distance ties', () => {
        const graph = createGraph(
            createNetwork(
                [
                    node('start', 0, 0),
                    node('left', 10, 10),
                    node('right', 10, -10),
                    node('finish', 20, 0),
                ],
                [
                    segment('start-right', 'start', 'right'),
                    segment('right-finish', 'right', 'finish'),
                    segment('start-left', 'start', 'left'),
                    segment('left-finish', 'left', 'finish'),
                ],
            ),
        );

        const result = findDirectedLaneRoute({
            graph,
            origin: { nodeId: 'start' },
            destination: { nodeId: 'finish' },
        });

        expect(result).toMatchObject({
            kind: 'found',
            laneIds: ['start-left:forward:0', 'left-finish:forward:0'],
        });
    });
});

function createGraph(network: RoadNetwork) {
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
): RoadNetwork {
    return {
        nodes: Object.fromEntries(nodes.map((item) => [item.id, item])),
        segments: Object.fromEntries(segments.map((item) => [item.id, item])),
        profiles: { local: { id: 'local', width: 2 } },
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
