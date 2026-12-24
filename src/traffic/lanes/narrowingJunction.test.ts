import { describe, expect, it } from 'vitest';
import { NARROWING_JUNCTION_NETWORK } from '#/traffic/lanes/narrowingJunction.fixture';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { findShortestRoute } from '#/traffic/routing/routeFinder';

describe('narrowing junction', () => {
    it('retains the competing straight connection as a manual candidate', () => {
        const graph = buildLaneGraph(NARROWING_JUNCTION_NETWORK);
        expect(graph.candidateConnections).toContainEqual(
            expect.objectContaining({
                nodeId: 'employment-junction',
                sourceLaneId: 'eastern-connection:backward:1',
                targetLaneId: 'bottleneck:backward:0',
                movement: 'straight',
            }),
        );
    });

    it('retains the straight connection when narrowing would make its destination unreachable', () => {
        const graph = buildLaneGraph(NARROWING_JUNCTION_NETWORK);
        const movements = (sourceLaneId: string): readonly string[] =>
            graph.connections
                .filter(
                    (connection) =>
                        connection.nodeId === 'employment-junction' &&
                        connection.sourceLaneId === sourceLaneId,
                )
                .map((connection) => connection.movement)
                .sort();

        expect(movements('eastern-connection:backward:1')).toEqual([
            'left',
            'straight',
        ]);
        expect(movements('eastern-connection:backward:0')).toEqual([
            'right',
            'straight',
        ]);
        expect(
            findShortestRoute(
                graph,
                { laneId: 'eastern-connection:backward:1', distance: 0 },
                { laneId: 'bottleneck:backward:0', distance: 0 },
            ).success,
        ).toBe(true);
    });
});
