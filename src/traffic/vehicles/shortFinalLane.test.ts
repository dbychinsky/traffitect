import { describe, expect, it } from 'vitest';
import { NORTH_VILLAGE } from '#/test/fixtures/northVillage';
import { ACUTE_CROSSINGS_WITH_SHORT_STUB_NETWORK } from '#/roads/junctionRounding.fixture';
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
import type { RoadNetwork } from '#/roads/network';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import { calculateRoadPathLength } from '#/roads/roadNetworkPrimitives';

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
    it('does not ignore a moving leader already on the receiving lane', () => {
        const graph: LaneGraph = buildLaneGraph(
            ACUTE_CROSSINGS_WITH_SHORT_STUB_NETWORK,
        );
        const route: VehicleRoute = createRoute(
            graph,
            APPROACH_LANE_ID,
            SHORT_FINAL_LANE_ID,
        );
        const paths = resolveVehicleRoutePaths(graph, route);
        const driver = createVehicleRuntime(
            'driver',
            route,
            paths,
            DYNAMICS,
            paths[0].metrics.length - 1,
            1,
            'hatchback',
        );
        const leader = createVehicleRuntime(
            'leader',
            route,
            paths,
            DYNAMICS,
            paths[0].metrics.length + paths[1].metrics.length + 0.01,
            0.5,
            'hatchback',
        );
        expect(leader.currentVehicle.path).toEqual({
            id: SHORT_FINAL_LANE_ID,
            kind: 'lane',
        });
        expect(
            hasReceivingLaneCapacity(
                driver,
                SHORT_FINAL_LANE_ID,
                new Map([
                    ['driver', driver],
                    ['leader', leader],
                ]),
            ),
        ).toBe(false);
    });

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

describe('short lane between junctions', () => {
    it('accepts a vehicle when the short intermediate lane and its exit are empty', () => {
        const graph: LaneGraph = buildLaneGraph(createCloseJunctionNetwork());
        const approach: string = 'segment-2:forward:0';
        const shortLane: string = 'segment-8:forward:0';
        const exit: string = 'segment-3:forward:0';
        const route: VehicleRoute = createRoute(graph, approach, exit);
        const runtime: VehicleRuntime = createVehicleRuntime(
            'driver',
            route,
            resolveVehicleRoutePaths(graph, route),
            DYNAMICS,
            getLaneLength(graph, approach) - 1,
            0,
            'hatchback',
        );

        expect(getLaneLength(graph, shortLane)).toBeLessThan(DYNAMICS.length);
        expect(
            hasReceivingLaneCapacity(
                runtime,
                shortLane,
                new Map([[runtime.currentVehicle.id, runtime]]),
            ),
        ).toBe(true);
    });

    it('rejects entry when the lane beyond the short intermediate lane is blocked', () => {
        const graph: LaneGraph = buildLaneGraph(createCloseJunctionNetwork());
        const approach: string = 'segment-2:forward:0';
        const shortLane: string = 'segment-8:forward:0';
        const exit: string = 'segment-3:forward:0';
        const route: VehicleRoute = createRoute(graph, approach, exit);
        const driver: VehicleRuntime = createVehicleRuntime(
            'driver',
            route,
            resolveVehicleRoutePaths(graph, route),
            DYNAMICS,
            getLaneLength(graph, approach) - 1,
            0,
            'hatchback',
        );
        const parkedRoute: VehicleRoute = {
            steps: [{ id: exit, kind: 'lane' }],
        };
        const parked: VehicleRuntime = createVehicleRuntime(
            'parked',
            parkedRoute,
            resolveVehicleRoutePaths(graph, parkedRoute),
            DYNAMICS,
            0,
            0,
            'hatchback',
        );

        expect(
            hasReceivingLaneCapacity(
                driver,
                shortLane,
                new Map([
                    [driver.currentVehicle.id, driver],
                    [parked.currentVehicle.id, parked],
                ]),
            ),
        ).toBe(false);
    });

    it('lets a vehicle cross the short intermediate lane and reach its exit', () => {
        const graph: LaneGraph = buildLaneGraph(createCloseJunctionNetwork());
        const approach: string = 'segment-2:forward:0';
        const exit: string = 'segment-3:forward:0';
        const simulation = new VehicleSimulation(graph, null, {
            rerouteWaitSeconds: Number.MAX_SAFE_INTEGER,
        });

        simulation.spawn('driver', createRoute(graph, approach, exit), 0, 2, 2);
        for (let step: number = 0; step < 30 * 60; step += 1) {
            simulation.advance(1 / 60);
        }

        expect(
            simulation.getVehicle('driver')?.movementState === 'completed' ||
                simulation.getCompletedVehicleCount() === 1,
        ).toBe(true);
    });
});

describe('tail clearance behind a moving leader', () => {
    const graph: LaneGraph = buildLaneGraph(NORTH_VILLAGE.initialNetwork);
    const approach: string = 'eastern-connection:backward:1';
    const linkLane: string = 'employment-south-road:forward:0';
    const longLane: string = 'segment-2:backward:0';

    it('rejects a second vehicle that would leave its tail in the junction', () => {
        expect(canFollowLeader(graph, approach, linkLane, longLane)).toBe(
            false,
        );
    });

    it('accepts a second vehicle when the lane can store both', () => {
        expect(
            canFollowLeader(graph, linkLane, longLane, 'segment-3:backward:0'),
        ).toBe(true);
    });
});

/**
 * Checks admission while the leader is still moving through the connection.
 */
function canFollowLeader(
    graph: LaneGraph,
    approachLaneId: string,
    receivingLaneId: string,
    exitLaneId: string,
): boolean {
    const route: VehicleRoute = createRoute(graph, approachLaneId, exitLaneId);
    const paths = resolveVehicleRoutePaths(graph, route);
    expect(paths[2].step.id).toBe(receivingLaneId);
    const [driver, leader] = [
        { distance: paths[0].metrics.length - 1, id: 'driver' },
        {
            distance: paths[0].metrics.length + paths[1].metrics.length - 0.1,
            id: 'leader',
        },
    ].map(({ distance, id }) =>
        createVehicleRuntime(
            id,
            route,
            paths,
            DYNAMICS,
            distance,
            1,
            'hatchback',
        ),
    );
    expect(leader.currentVehicle.path?.kind).toBe('connection');

    return hasReceivingLaneCapacity(
        driver,
        receivingLaneId,
        new Map([
            ['driver', driver],
            ['leader', leader],
        ]),
    );
}

function createCloseJunctionNetwork(): RoadNetwork {
    return {
        nodes: [
            {
                id: 'node-2',
                point: { x: -1.6566672644219267, z: 14.655957953554422 },
            },
            {
                id: 'node-3',
                point: { x: 8.684472556083273, z: 1.0206354476607746 },
            },
            {
                id: 'node-4',
                point: { x: 17.45650478897212, z: -9.22346041297831 },
            },
            {
                id: 'node-8',
                point: { x: -14.39801254314516, z: 3.1499329267509317 },
            },
            {
                id: 'node-9',
                point: { x: 8.663612410907012, z: 2.7876565960788873 },
            },
            {
                id: 'node-10',
                point: { x: 14.485160745635817, z: 2.696205574143647 },
            },
        ],
        segments: [
            {
                id: 'segment-2',
                startNodeId: 'node-2',
                endNodeId: 'node-9',
                profile: 'four-lane',
                controlPoint: { x: 8.179874978154412, z: 14.50143517221351 },
            },
            {
                id: 'segment-8',
                startNodeId: 'node-9',
                endNodeId: 'node-3',
                profile: 'four-lane',
                controlPoint: { x: 8.69883298036118, z: 1.9347849264959134 },
            },
            {
                id: 'segment-3',
                startNodeId: 'node-3',
                endNodeId: 'node-4',
                profile: 'four-lane',
                controlPoint: { x: 8.525751373959304, z: -9.083166717986138 },
            },
            {
                id: 'segment-9',
                startNodeId: 'node-8',
                endNodeId: 'node-9',
                profile: 'two-lane',
            },
            {
                id: 'segment-10',
                startNodeId: 'node-9',
                endNodeId: 'node-10',
                profile: 'two-lane',
            },
        ],
        trafficSigns: [],
    };
}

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
