import { describe, expect, it } from 'vitest';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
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
import type { RoadCrosswalk } from '#/roads/markings/crosswalkMarkings';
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
import { STANDSTILL_SPEED } from '#/traffic/vehicles/vehicleSimulationConstants';
import { calculateRoadPathLength } from '#/roads/roadNetworkPrimitives';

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

describe('junction stop at an effective STOP or YIELD marking', () => {
    it('stops a STOP vehicle behind a STOP line moved away from the junction', () => {
        const network: RoadNetwork = createCrossNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const sign: TrafficSign = createApproachSign(network, graph, 'stop');
        const crosswalks = createCrosswalks(network, graph);
        const distanceFromJunction: number =
            getCrosswalkNearEdge(crosswalks) +
            DEFAULT_ROAD_MARKING_STANDARD.crosswalk.controlMarkingGap +
            DEFAULT_ROAD_MARKING_STANDARD.trafficControl.stopLineWidth / 2 +
            0.6;
        const stop: JunctionCrossingStop = requireApproachStop(
            createCrossingStops(
                crosswalks,
                graph,
                [sign],
                DEFAULT_ROAD_MARKING_STANDARD,
                [
                    {
                        distanceFromJunction,
                        mode: 'custom',
                        nodeId: 'center',
                        segmentId: 'west-road',
                        type: 'stop-line',
                    },
                ],
            ),
        );

        expect(stop.isControlLine).toBe(true);
        expect(stop.distance).toBeGreaterThan(distanceFromJunction);

        const stopped: Vehicle | null = runUntilFullStop(graph, [stop], [sign]);
        const frontDistance: number = measureFrontDistance(graph, stopped);

        expect(frontDistance).toBeGreaterThanOrEqual(stop.distance);
        expect(frontDistance).toBeLessThan(stop.distance + 0.3);
    });

    it('keeps the mandatory full stop after the STOP line is removed', () => {
        const network: RoadNetwork = createCrossNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const sign: TrafficSign = createApproachSign(network, graph, 'stop');
        const crosswalks = createCrosswalks(network, graph);
        const stops: readonly JunctionCrossingStop[] = createCrossingStops(
            crosswalks,
            graph,
            [sign],
            DEFAULT_ROAD_MARKING_STANDARD,
            [{ mode: 'disabled', nodeId: 'center', segmentId: 'west-road' }],
        );
        const stop: JunctionCrossingStop = requireApproachStop(stops);

        expect(stop.isControlLine).toBeUndefined();

        const stopped: Vehicle | null = runUntilFullStop(graph, stops, [sign]);

        expect(stopped).not.toBeNull();
        expect(measureFrontDistance(graph, stopped)).toBeGreaterThanOrEqual(
            getCrosswalkNearEdge(crosswalks),
        );
    });

    it('does not make a vehicle stop at a standalone STOP line', () => {
        const network: RoadNetwork = createCrossNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const crosswalks = createCrosswalks(network, graph);
        const stops: readonly JunctionCrossingStop[] = createCrossingStops(
            crosswalks,
            graph,
            [],
            DEFAULT_ROAD_MARKING_STANDARD,
            [
                {
                    distanceFromJunction:
                        getCrosswalkNearEdge(crosswalks) +
                        DEFAULT_ROAD_MARKING_STANDARD.crosswalk
                            .controlMarkingGap +
                        0.3,
                    mode: 'custom',
                    nodeId: 'center',
                    segmentId: 'west-road',
                    type: 'stop-line',
                },
            ],
        );
        const simulation: VehicleSimulation = new VehicleSimulation(
            graph,
            null,
            { crossingStops: stops, fixedStepSeconds: STEP_SECONDS },
        );
        let lowestApproachSpeed: number = Number.POSITIVE_INFINITY;

        simulation.spawn(
            'free-vehicle',
            createRoute(graph, APPROACH_LANE_ID, RECEIVING_LANE_ID),
            0,
            2,
            2,
        );

        for (let step: number = 0; step < 12 / STEP_SECONDS; step += 1) {
            simulation.advance(STEP_SECONDS);
            const vehicle: Vehicle | null =
                simulation.getVehicle('free-vehicle');

            if (
                vehicle?.path?.id === APPROACH_LANE_ID &&
                vehicle.progress > 2
            ) {
                lowestApproachSpeed = Math.min(
                    lowestApproachSpeed,
                    vehicle.speed,
                );
            }
        }

        expect(requireApproachStop(stops).isControlLine).toBe(true);
        expect(lowestApproachSpeed).toBeGreaterThan(1);
        expect(simulation.getVehicle('free-vehicle')?.movementState).toBe(
            'completed',
        );
    });

    it('moves the stop of a running vehicle without resetting the simulation', () => {
        const network: RoadNetwork = createCrossNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const sign: TrafficSign = createApproachSign(network, graph, 'stop');
        const crosswalks = createCrosswalks(network, graph);
        const movedStops: readonly JunctionCrossingStop[] = createCrossingStops(
            crosswalks,
            graph,
            [sign],
            DEFAULT_ROAD_MARKING_STANDARD,
            [
                {
                    distanceFromJunction:
                        getCrosswalkNearEdge(crosswalks) +
                        DEFAULT_ROAD_MARKING_STANDARD.crosswalk
                            .controlMarkingGap +
                        0.7,
                    mode: 'custom',
                    nodeId: 'center',
                    segmentId: 'west-road',
                    type: 'stop-line',
                },
            ],
        );
        const simulation: VehicleSimulation = new VehicleSimulation(
            graph,
            null,
            {
                crossingStops: createCrossingStops(
                    crosswalks,
                    graph,
                    [sign],
                    DEFAULT_ROAD_MARKING_STANDARD,
                ),
                fixedStepSeconds: STEP_SECONDS,
                trafficSigns: [sign],
            },
        );
        let stopped: Vehicle | null = null;

        simulation.spawn(
            'stop-vehicle',
            createRoute(graph, APPROACH_LANE_ID, RECEIVING_LANE_ID),
            0,
            2,
            2,
        );

        for (let step: number = 0; step < 15 / STEP_SECONDS; step += 1) {
            if (step === Math.round(1 / STEP_SECONDS)) {
                simulation.updateCrossingStops(movedStops);
            }
            simulation.advance(STEP_SECONDS);
            const vehicle: Vehicle | null =
                simulation.getVehicle('stop-vehicle');

            if (
                step > Math.round(1 / STEP_SECONDS) &&
                vehicle?.path?.id === APPROACH_LANE_ID &&
                vehicle.speed <= STANDSTILL_SPEED
            ) {
                stopped = vehicle;
                break;
            }
        }

        expect(stopped?.id).toBe('stop-vehicle');
        expect(measureFrontDistance(graph, stopped)).toBeGreaterThanOrEqual(
            requireApproachStop(movedStops).distance,
        );
    });

    it('keeps yielding at a YIELD sign after its marking is removed', () => {
        const network: RoadNetwork = createCrossNetwork();
        const graph: LaneGraph = buildLaneGraph(network);
        const sign: TrafficSign = createApproachSign(network, graph, 'yield');
        const crosswalks = createCrosswalks(network, graph);
        const simulation: VehicleSimulation = new VehicleSimulation(
            graph,
            null,
            {
                crossingStops: createCrossingStops(
                    crosswalks,
                    graph,
                    [sign],
                    DEFAULT_ROAD_MARKING_STANDARD,
                    [
                        {
                            mode: 'disabled',
                            nodeId: 'center',
                            segmentId: 'west-road',
                        },
                    ],
                ),
                fixedStepSeconds: STEP_SECONDS,
                rerouteWaitSeconds: Number.MAX_SAFE_INTEGER,
                trafficSigns: [sign],
            },
        );
        const entryStepById: Map<string, number> = new Map();

        simulation.spawn(
            'yielding',
            createRoute(graph, APPROACH_LANE_ID, RECEIVING_LANE_ID),
            0,
            2,
            2,
        );
        simulation.spawn(
            'priority',
            createRoute(graph, 'south-road:forward:0', 'north-road:forward:0'),
            0,
            2,
            2,
        );

        for (let step: number = 0; step < 15 / STEP_SECONDS; step += 1) {
            simulation.advance(STEP_SECONDS);

            for (const id of ['yielding', 'priority']) {
                if (
                    !entryStepById.has(id) &&
                    simulation.getVehicle(id)?.path?.kind === 'connection'
                ) {
                    entryStepById.set(id, step);
                }
            }
        }

        expect(entryStepById.get('priority')).toBeDefined();
        expect(entryStepById.get('yielding')).toBeGreaterThan(
            entryStepById.get('priority') ?? Number.POSITIVE_INFINITY,
        );
    });
});

function createApproachSign(
    network: RoadNetwork,
    graph: LaneGraph,
    type: TrafficSign['type'],
): TrafficSign {
    const placement: TrafficSignPlacement | undefined =
        createTrafficSignPlacements(network, graph).find(
            (candidate) =>
                candidate.nodeId === 'center' &&
                candidate.segmentId === 'west-road',
        );

    if (placement === undefined) {
        throw new Error('Missing approach placement.');
    }

    return { ...placement, id: 'west-sign', type };
}

function createCrosswalks(
    network: RoadNetwork,
    graph: LaneGraph,
): readonly RoadCrosswalk[] {
    return buildMapCrosswalks(
        network,
        createRoadRenderLayout(network),
        graph,
        DEFAULT_ROAD_MARKING_STANDARD,
    );
}

function getCrosswalkNearEdge(crosswalks: readonly RoadCrosswalk[]): number {
    const crosswalk: RoadCrosswalk | undefined = crosswalks.find(
        ({ approach, kind }) =>
            kind === 'junction' &&
            approach.nodeId === 'center' &&
            approach.segmentId === 'west-road',
    );

    if (crosswalk === undefined) {
        throw new Error('Missing approach crosswalk.');
    }

    return crosswalk.nearEdgeDistance;
}

function requireApproachStop(
    stops: readonly JunctionCrossingStop[],
): JunctionCrossingStop {
    const stop: JunctionCrossingStop | undefined = stops.find(
        ({ nodeId, segmentId }) =>
            nodeId === 'center' && segmentId === 'west-road',
    );

    if (stop === undefined) {
        throw new Error('Missing approach stop.');
    }

    return stop;
}

/**
 * Drives one vehicle on the signed approach and returns it at its first full
 * stop on the approach lane.
 */
function runUntilFullStop(
    graph: LaneGraph,
    crossingStops: readonly JunctionCrossingStop[],
    trafficSigns: readonly TrafficSign[],
): Vehicle | null {
    const simulation: VehicleSimulation = new VehicleSimulation(graph, null, {
        crossingStops,
        fixedStepSeconds: STEP_SECONDS,
        trafficSigns,
    });

    simulation.spawn(
        'stop-vehicle',
        createRoute(graph, APPROACH_LANE_ID, RECEIVING_LANE_ID),
        0,
        2,
        2,
    );

    for (let step: number = 0; step < 15 / STEP_SECONDS; step += 1) {
        simulation.advance(STEP_SECONDS);
        const vehicle: Vehicle | null = simulation.getVehicle('stop-vehicle');

        // The simulation counts a completed STOP at its standstill speed.
        if (
            vehicle?.path?.id === APPROACH_LANE_ID &&
            vehicle.speed <= STANDSTILL_SPEED
        ) {
            return vehicle;
        }
    }

    return null;
}

function measureFrontDistance(
    graph: LaneGraph,
    vehicle: Vehicle | null,
): number {
    if (vehicle === null) {
        throw new Error('Expected a stopped vehicle.');
    }

    return (
        getLaneLength(graph, APPROACH_LANE_ID) -
        vehicle.progress -
        vehicle.length / 2
    );
}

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
