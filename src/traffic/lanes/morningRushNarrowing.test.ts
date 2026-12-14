import { describe, expect, it } from 'vitest';
import { MORNING_RUSH } from '#/gameplay/morningRush';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';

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

    it('assigns the left lane to left and the right lane to straight', () => {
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

        expect(movements('eastern-connection:backward:1')).toEqual(['left']);
        expect(movements('eastern-connection:backward:0')).toEqual([
            'right',
            'straight',
        ]);
    });
});
