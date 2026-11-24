import { describe, expect, it } from 'vitest';
import { ACUTE_CROSSINGS_WITH_SHORT_STUB_NETWORK } from '#/roads/junctionRounding.fixture';
import { calculateRoadPathLength } from '#/roads/roadGeometry';
import {
    buildLaneGraph,
    type Lane,
    type LaneGraph,
} from '#/traffic/lanes/laneGraph';
import type { RoutingResult } from '#/traffic/routing/model';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import { resolveVehicleRoutePaths } from '#/traffic/vehicles/routePaths';
import { hasReceivingLaneCapacity } from '#/traffic/vehicles/vehicleJunctionProgress';
import type { VehicleRoute } from '#/traffic/vehicles/vehicleModel';
import {
    createVehicleRuntime,
    type VehicleDynamics,
    type VehicleRuntime,
} from '#/traffic/vehicles/vehicleSimulationRuntime';
import { createVehicleRouteSnapshot } from '#/traffic/vehicles/vehicleSpawning';

const DYNAMICS: VehicleDynamics = {
    comfortableBrakingDeceleration: 4,
    desiredSpeed: 2,
    length: 0.7,
    maximumAcceleration: 2,
    minimumFollowingGap: 0.25,
    normalDesiredSpeed: 2,
    reactionDelaySeconds: 0.2,
    width: 0.31,
};
const APPROACH_LANE_ID: string = 'segment-16:backward:0';
/**
 * The four-lane stub from node-12 to its dead end is shorter than a vehicle.
 */
const SHORT_FINAL_LANE_ID: string = 'segment-3:backward:1';

describe('short final lane', () => {
    it('gives an empty dead-end lane shorter than the vehicle room for a vehicle that ends its route there', () => {
        const graph: LaneGraph = buildLaneGraph(
            ACUTE_CROSSINGS_WITH_SHORT_STUB_NETWORK,
        );
        const route: VehicleRoute = createRoute(
            graph,
            APPROACH_LANE_ID,
            SHORT_FINAL_LANE_ID,
        );
        const runtime: VehicleRuntime = createVehicleRuntime(
            'stub-exit',
            route,
            resolveVehicleRoutePaths(graph, route),
            DYNAMICS,
            getLaneLength(graph, APPROACH_LANE_ID) - 1,
            0,
            'hatchback',
        );

        expect(getLaneLength(graph, SHORT_FINAL_LANE_ID)).toBeLessThan(
            DYNAMICS.length,
        );
        // Before the fix such a lane never had room, so the vehicle waited at
        // the junction until it rerouted.
        expect(
            hasReceivingLaneCapacity(
                runtime,
                SHORT_FINAL_LANE_ID,
                new Map([[runtime.currentVehicle.id, runtime]]),
            ),
        ).toBe(true);
    });
});

function getLaneLength(graph: LaneGraph, laneId: string): number {
    const lane: Lane | undefined = graph.lanes.find(
        (candidate) => candidate.id === laneId,
    );

    if (lane === undefined) {
        throw new Error(`Expected lane ${laneId}.`);
    }

    return calculateRoadPathLength(lane.centerline);
}

function createRoute(
    graph: LaneGraph,
    startLaneId: string,
    targetLaneId: string,
): VehicleRoute {
    const result: RoutingResult = findShortestRoute(
        graph,
        { distance: 0, laneId: startLaneId },
        {
            distance: getLaneLength(graph, targetLaneId),
            laneId: targetLaneId,
        },
    );

    if (!result.success) {
        throw new Error(`Expected a route from ${startLaneId}.`);
    }

    return createVehicleRouteSnapshot(result.route);
}
