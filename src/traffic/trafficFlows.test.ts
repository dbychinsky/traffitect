import { describe, expect, it } from 'vitest';
import type { RoadNetwork, RoadSegment } from '#/geometry/roadGeometryTypes';
import { deriveLaneGraph } from '#/routing/laneGraph';
import { assignTrafficDemand, type TrafficDemand } from './trafficFlows';

describe('M7 traffic flow assignment', () => {
    it('assigns exact requested flow to the directed lanes of one OD route', () => {
        const graph = createGraph(
            createNetwork(
                [node('a', 0, 0), node('b', 10, 0)],
                [segment('ab', 'a', 'b')],
            ),
        );

        const result = assignTrafficDemand(graph, [
            demand('commute', { nodeId: 'a' }, { nodeId: 'b' }, 600),
        ]);

        expect(result.outcomes).toEqual([
            expect.objectContaining({ kind: 'assigned', demandId: 'commute' }),
        ]);
        expect(result.laneRequestedVehiclesPerHour).toEqual({
            'ab:forward:0': 600,
        });
        expect(result.connectionRequestedVehiclesPerHour).toEqual({});
    });

    it('aggregates shared corridors deterministically regardless of input order', () => {
        const graph = createGraph(
            createNetwork(
                [node('a', 0, 0), node('b', 10, 0), node('c', 20, 0)],
                [segment('ab', 'a', 'b'), segment('bc', 'b', 'c')],
            ),
        );
        const demands = [
            demand('to-b', { nodeId: 'a' }, { nodeId: 'b' }, 50),
            demand('to-c', { nodeId: 'a' }, { nodeId: 'c' }, 100),
            demand('back', { nodeId: 'c' }, { nodeId: 'a' }, 25),
        ];

        const first = assignTrafficDemand(graph, demands);
        const second = assignTrafficDemand(graph, [...demands].reverse());

        expect(second).toEqual(first);
        expect(first.laneRequestedVehiclesPerHour).toEqual({
            'ab:forward:0': 150,
            'ab:reverse:0': 25,
            'bc:forward:0': 100,
            'bc:reverse:0': 25,
        });
        expect(first.assignedVehiclesPerHour).toBe(175);
    });

    it('returns typed outcomes for invalid, zero and closed demand', () => {
        const graph = createGraph(
            createNetwork(
                [node('a', 0, 0), node('b', 10, 0), node('c', 20, 0)],
                [segment('ab', 'a', 'b'), segment('bc', 'b', 'c')],
            ),
        );

        const result = assignTrafficDemand(
            graph,
            [
                demand('negative', { nodeId: 'a' }, { nodeId: 'b' }, -1),
                demand('nan', { nodeId: 'a' }, { nodeId: 'b' }, Number.NaN),
                demand('zero', { nodeId: 'a' }, { nodeId: 'b' }, 0),
                demand('missing', { nodeId: 'missing' }, { nodeId: 'b' }, 10),
                demand('closed', { nodeId: 'a' }, { nodeId: 'c' }, 10),
            ],
            new Set(['bc']),
        );

        expect(result.outcomes.map((outcome) => outcome.kind)).toEqual([
            'closed',
            'invalid-endpoint',
            'invalid-demand',
            'invalid-demand',
            'zero-demand',
        ]);
        expect(result.assignedVehiclesPerHour).toBe(0);
        expect(
            Object.values(result.laneRequestedVehiclesPerHour),
        ).not.toContain(NaN);
    });

    it('aggregates a connected junction movement without connecting a crossing', () => {
        const graph = createGraph(
            createNetwork(
                [
                    node('west', -10, 0),
                    node('center', 0, 0),
                    node('south', 0, 10),
                    node('north', 0, -10),
                    node('east', 10, 0),
                ],
                [
                    segment('west-center', 'west', 'center'),
                    segment('center-south', 'center', 'south'),
                    segment('north-east', 'north', 'east'),
                ],
            ),
        );
        const result = assignTrafficDemand(graph, [
            demand('turn', { nodeId: 'west' }, { nodeId: 'south' }, 80),
            demand('crossing', { nodeId: 'north' }, { nodeId: 'south' }, 80),
        ]);

        expect(result.outcomes.map((outcome) => outcome.kind)).toEqual([
            'unreachable',
            'assigned',
        ]);
        expect(Object.keys(result.junctionRequestedVehiclesPerHour)).toEqual([
            'center',
        ]);
        expect(result.junctionRequestedVehiclesPerHour.center).toBe(80);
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

function demand(
    id: string,
    origin: TrafficDemand['origin'],
    destination: TrafficDemand['destination'],
    rateVehiclesPerHour: number,
): TrafficDemand {
    return { id, origin, destination, rateVehiclesPerHour };
}
