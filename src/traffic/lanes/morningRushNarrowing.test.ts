import { describe, expect, it } from 'vitest';
import { MORNING_RUSH } from '#/gameplay/morningRush';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { findShortestRoute } from '#/traffic/routing/routeFinder';

describe('Morning Rush narrowing junction', () => {
    it('retains the competing straight connection as a manual candidate', () => {
        const graph = buildLaneGraph(MORNING_RUSH.initialNetwork);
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
        const graph = buildLaneGraph(MORNING_RUSH.initialNetwork);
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
