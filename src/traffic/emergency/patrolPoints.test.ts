import { describe, expect, it } from 'vitest';
import { NEW_TOWN } from '#/gameplay/newTown';
import type { RoadNetwork } from '#/roads/network';
import { TOWN_NETWORK } from '#/test/fixtures/townNetwork';
import { resolvePatrolPoints } from '#/traffic/emergency/patrolPoints';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';

describe('patrol points', () => {
    it.each<[string, RoadNetwork, readonly string[]]>([
        [
            'New Town',
            NEW_TOWN.initialNetwork,
            ['birch-1', 'central-1', 'central-4', 'main-3', 'maple-1'],
        ],
        [
            'a street grid',
            TOWN_NETWORK,
            ['central-1', 'central-10', 'parking-access', 'store-access'],
        ],
    ])(
        'lies near the dead ends of the streets of %s',
        (_, network, streets) => {
            const graph = buildLaneGraph(network);
            const segments = resolvePatrolPoints(network, graph).map(
                ({ laneId }) =>
                    graph.lanes.find(({ id }) => id === laneId)?.segmentId,
            );

            expect([...segments].sort()).toEqual(streets);
        },
    );
});
