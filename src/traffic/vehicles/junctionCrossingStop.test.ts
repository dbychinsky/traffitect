import { describe, expect, it } from 'vitest';
import {
    calculateRoadPathLength,
    createRoadRenderLayout,
} from '#/roads/roadGeometry';
import {
    buildMapCrosswalks,
    createCrossingStops,
} from '#/scene/roads/mapCrosswalks';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import {
    buildLaneGraph,
    type Lane,
    type LaneGraph,
} from '#/traffic/lanes/laneGraph';
import type { RoadNetwork } from '#/roads/network';
import type { TrafficSign } from '#/roads/trafficSigns';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import {
    createTrafficSignPlacements,
    type TrafficSignPlacement,
} from '#/traffic/signs/trafficSignPlacement';
import type { RoutingResult } from '#/traffic/routing/model';
import type { Vehicle, VehicleRoute } from '#/traffic/vehicles/vehicleModel';
import {
    VehicleSimulation,
    type JunctionCrossingStop,
} from '#/traffic/vehicles/vehicleSimulation';
import { createVehicleRouteSnapshot } from '#/traffic/vehicles/vehicleSpawning';

const STEP_SECONDS: number = 1 / 30;
const APPROACH_LANE_ID: string = 'west-road:forward:0';
const RECEIVING_LANE_ID: string = 'east-road:forward:0';

describe('junction stop in front of a pedestrian crossing', () => {
    it('stops a waiting vehicle just behind the crossing of its approach', () => {
        const crossing: JunctionCrossingStop = {
            distance: 0.18,
            nodeId: 'center',
            segmentId: 'west-road',
        };
        const frontDistance: number = measureWaitingFrontDistance([crossing]);

        expect(frontDistance).toBeGreaterThanOrEqual(crossing.distance);
        expect(frontDistance).toBeLessThan(crossing.distance + 0.25);
    });

    it('stops a STOP vehicle before the painted line with the scaled four-foot crosswalk setback', () => {
        const network: RoadNetwork = createCrossNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const placement: TrafficSignPlacement = createTrafficSignPlacements(
            network,
            graph,
        ).find(
            (candidate) =>
                candidate.nodeId === 'center' &&
                candidate.segmentId === 'west-road',
        )!;
        const approachLane: Lane = graph.lanes.find(
            (lane) => lane.id === APPROACH_LANE_ID,
        )!;
        const sign: TrafficSign = {
            ...placement,
            id: 'stop-at-mouth',
            // The sign projects onto the lane end, in front of the crossing.
            position: approachLane.centerline.at(-1)!,
            type: 'stop',
        };
        const crosswalks = buildMapCrosswalks(
            network,
            createRoadRenderLayout(network),
            graph,
            DEFAULT_ROAD_MARKING_STANDARD,
        );
        const crossing = createCrossingStops(
            crosswalks,
            graph,
            [sign],
            DEFAULT_ROAD_MARKING_STANDARD,
        ).find(
            ({ nodeId, segmentId }) =>
                nodeId === sign.nodeId && segmentId === sign.segmentId,
        );
        if (crossing === undefined) {
            throw new Error('Missing painted approach stop.');
        }
        expect(crossing.distance).toBeGreaterThan(
            DEFAULT_ROAD_MARKING_STANDARD.crosswalk.crossingDepth +
                DEFAULT_ROAD_MARKING_STANDARD.crosswalk.controlMarkingGap,
        );
        const simulation: VehicleSimulation = new VehicleSimulation(
            graph,
            null,
            {
                crossingStops: [crossing],
                fixedStepSeconds: STEP_SECONDS,
                trafficSigns: [sign],
            },
        );

        simulation.spawn(
            'stop-vehicle',
            createRoute(graph, APPROACH_LANE_ID, RECEIVING_LANE_ID),
            0,
            2,
            2,
        );

        let stoppedVehicle: Vehicle | null = null;

        for (let step: number = 0; step < 15 / STEP_SECONDS; step += 1) {
            simulation.advance(STEP_SECONDS);
            const vehicle: Vehicle | null =
                simulation.getVehicle('stop-vehicle');

            if (
                vehicle?.path?.id === APPROACH_LANE_ID &&
                vehicle.speed < 0.01
            ) {
                stoppedVehicle = vehicle;
                break;
            }
        }

        expect(stoppedVehicle).not.toBeNull();
        expect(
            getLaneLength(graph, APPROACH_LANE_ID) -
                (stoppedVehicle?.progress ?? 0) -
                (stoppedVehicle?.length ?? 0) / 2,
        ).toBeGreaterThanOrEqual(crossing.distance);
    });

    it('keeps the default stop distance on an approach without a crossing', () => {
        const withoutCrossing: number = measureWaitingFrontDistance([]);
        const otherApproach: number = measureWaitingFrontDistance([
            { distance: 0.18, nodeId: 'center', segmentId: 'south-road' },
        ]);

        expect(otherApproach).toBeCloseTo(withoutCrossing, 6);
        expect(withoutCrossing).toBeGreaterThan(0.5);
    });
});

/**
 * Returns the distance from the waiting vehicle front to its lane end.
 *
 * The receiving lane is full, so the vehicle waits in front of the junction.
 */
function measureWaitingFrontDistance(
    crossingStops: readonly JunctionCrossingStop[],
): number {
    const graph: LaneGraph = createCrossGraph();
    const simulation: VehicleSimulation = new VehicleSimulation(graph, null, {
        crossingStops,
        fixedStepSeconds: STEP_SECONDS,
    });

    simulation.spawn(
        'queue-head',
        createRoute(graph, RECEIVING_LANE_ID, RECEIVING_LANE_ID),
        1,
        0,
        0,
    );
    simulation.spawn(
        'follower',
        createRoute(graph, APPROACH_LANE_ID, RECEIVING_LANE_ID),
        0,
        2,
        2,
    );

    for (let step: number = 0; step < 15 / STEP_SECONDS; step += 1) {
        simulation.advance(STEP_SECONDS);
    }

    const follower: Vehicle | null = simulation.getVehicle('follower');

    expect(follower?.path?.id).toBe(APPROACH_LANE_ID);
    expect(follower?.speed ?? 1).toBeLessThan(0.05);

    return (
        getLaneLength(graph, APPROACH_LANE_ID) -
        (follower?.progress ?? 0) -
        (follower?.length ?? 0) / 2
    );
}

function createCrossGraph(): LaneGraph {
    return buildLaneGraph(createCrossNetwork());
}

function createCrossNetwork(): RoadNetwork {
    return {
        nodes: [
            { id: 'west', point: { x: -12, z: 0 } },
            { id: 'center', point: { x: 0, z: 0 } },
            { id: 'east', point: { x: 4, z: 0 } },
            { id: 'north', point: { x: 0, z: 12 } },
            { id: 'south', point: { x: 0, z: -12 } },
        ],
        segments: [
            {
                endNodeId: 'center',
                id: 'west-road',
                profile: 'two-lane',
                startNodeId: 'west',
            },
            {
                endNodeId: 'east',
                id: 'east-road',
                profile: 'two-lane',
                startNodeId: 'center',
            },
            {
                endNodeId: 'center',
                id: 'south-road',
                profile: 'two-lane',
                startNodeId: 'south',
            },
            {
                endNodeId: 'north',
                id: 'north-road',
                profile: 'two-lane',
                startNodeId: 'center',
            },
        ],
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
