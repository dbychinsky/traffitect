import { describe, expect, it } from 'vitest';
import {
    createRoadRenderLayout,
    findFirstVehiclePavementViolation,
} from '#/roads/roadGeometry';
import type { RoadProfile } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { LARGEST_PASSENGER_CAR_DIMENSIONS } from '#/traffic/vehicles/vehicleTypes';

describe('lanes through a road that continues with another width', () => {
    it.each<[RoadProfile, RoadProfile, number]>([
        ['one-way-one-lane', 'four-lane', 6.3],
        ['one-way-one-lane', 'four-lane', 40],
        ['two-lane', 'four-lane', 0],
        ['two-lane', 'asymmetric-3-forward-2-backward', -12],
        ['asymmetric-1-forward-2-backward', 'two-lane', 20],
        ['two-lane', 'four-lane', -40],
    ])('keeps vehicles from %s to %s at %s° on the pavement', (...road) => {
        const network = createNetwork(...road);
        const layout = createRoadRenderLayout(network);
        const graph = buildLaneGraph(network);

        expect(graph.trajectoryIssues).toEqual([]);
        expect(
            graph.connections.some(
                ({ sourceLaneId, targetLaneId }) =>
                    sourceLaneId.startsWith('second:') &&
                    targetLaneId.startsWith('first:'),
            ),
        ).toBe(true);
        for (const { connectionId, points } of graph.trajectories) {
            expect(
                findFirstVehiclePavementViolation(
                    layout,
                    points,
                    LARGEST_PASSENGER_CAR_DIMENSIONS.length,
                    LARGEST_PASSENGER_CAR_DIMENSIONS.width,
                ),
                connectionId,
            ).toBeNull();
        }
    });
});

/** Joins `second` to `first` at the given turn beside one crossing road. */
function createNetwork(
    second: RoadProfile,
    first: RoadProfile,
    turnDegrees: number,
): RoadNetwork {
    const turn: number = (turnDegrees * Math.PI) / 180;

    return {
        nodes: [
            { id: 'node', point: { x: 0, z: 0 } },
            { id: 'west', point: { x: -12, z: 0 } },
            {
                id: 'east',
                point: { x: 12 * Math.cos(turn), z: 12 * Math.sin(turn) },
            },
            { id: 'north', point: { x: 0, z: -12 } },
        ],
        segments: [
            {
                endNodeId: 'west',
                id: 'first',
                profile: first,
                startNodeId: 'node',
            },
            {
                endNodeId: 'node',
                id: 'second',
                profile: second,
                startNodeId: 'east',
            },
            {
                endNodeId: 'node',
                id: 'side',
                profile: 'four-lane',
                startNodeId: 'north',
            },
        ],
    };
}
