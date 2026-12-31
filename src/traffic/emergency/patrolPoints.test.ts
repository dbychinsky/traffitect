import { describe, expect, it } from 'vitest';
import { NEW_TOWN } from '#/gameplay/newTown';
import { PINE_CREEK } from '#/gameplay/pineCreek';
import { resolvePatrolPoints } from '#/traffic/emergency/patrolPoints';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';

describe('patrol points', () => {
    it.each([
        ['New Town', NEW_TOWN, ['central-1', 'central-2', 'main-3']],
        ['Pine Creek', PINE_CREEK, ['central-1', 'central-10', 'store-access']],
    ])(
        'lies near the dead ends of the streets of %s',
        (_, scenario, streets) => {
            const graph = buildLaneGraph(scenario.initialNetwork);
            const segments = resolvePatrolPoints(
                scenario.initialNetwork,
                graph,
                scenario.initialScenery,
            ).map(
                ({ laneId }) =>
                    graph.lanes.find(({ id }) => id === laneId)?.segmentId,
            );

            expect([...segments].sort()).toEqual(streets);
        },
    );
});
