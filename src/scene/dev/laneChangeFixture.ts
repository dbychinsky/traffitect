import { connectRoad } from '#/roads/asymmetricNetwork.fixture';
import { createRoadNetwork, type RoadNetwork } from '#/roads/network';
import {
    createRoadRenderLayout,
    type RoadRenderLayout,
} from '#/roads/roadGeometry';
import { distanceToPathPoint } from '#/roads/markings/roadMarkingResolution';
import {
    buildLaneGraph,
    type Lane,
    type LaneGraph,
} from '#/traffic/lanes/laneGraph';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import {
    findAdjacentLane,
    type LaneChangeDirection,
} from '#/traffic/lanes/laneAdjacency';
import {
    calculateLaneChangeDistance,
    LANE_CHANGE_SIGNAL_LEAD_SECONDS,
    type LaneChangeDistanceResult,
} from '#/traffic/lanes/laneChangeDistance';
import { createVehiclePathMetrics } from '#/traffic/vehicles/vehiclePath';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import type { VehicleRoute } from '#/traffic/vehicles/vehicleModel';

export const FIXTURE_VEHICLE_ID: string = 'lane-change-vehicle';

export type LaneChangeFixtureScenario =
    'straight' | 'curved' | 'one-way-four-lane';

type FixtureLaneChangeDistanceResult =
    | LaneChangeDistanceResult
    | { readonly success: false; readonly reason: 'no-adjacent-lane' };

/** Provides the isolated production simulation and road layout for visual inspection. */
export interface LaneChangeFixture {
    readonly graph: LaneGraph;
    readonly layout: RoadRenderLayout;
    readonly route: VehicleRoute;
    readonly simulation: VehicleSimulation;
}

/** Creates a single-vehicle fixture with a reachable destination. */
export function createLaneChangeFixture(
    scenario: LaneChangeFixtureScenario,
): LaneChangeFixture {
    const curved: boolean = scenario === 'curved';
    const profile: 'four-lane' | 'one-way-four-lane' =
        scenario === 'one-way-four-lane' ? 'one-way-four-lane' : 'four-lane';
    let network: RoadNetwork = connectRoad(
        createRoadNetwork(),
        { x: -10, z: 0 },
        { x: 70, z: 0 },
        profile,
        curved ? { x: 30, z: 5 } : undefined,
    );
    for (const z of [-40, 0, 40]) {
        for (const x of [-10, 70]) {
            if (z === 0 && x === -10) continue;
            network = connectRoad(
                network,
                { x, z },
                { x: x + 80, z },
                'two-lane',
            );
        }
    }
    for (const x of [-10, 70, 150]) {
        for (const z of [-40, 0]) {
            network = connectRoad(
                network,
                { x, z },
                { x, z: z + 40 },
                'two-lane',
            );
        }
    }
    const graph: LaneGraph = buildLaneGraph(network);
    const firstSegment: string = network.segments[0].id;
    const lanes: readonly Lane[] = graph.lanes.filter(
        (lane) =>
            lane.segmentId === firstSegment && lane.direction === 'forward',
    );
    const source: Lane | undefined = lanes.find((lane) => lane.index === 0);
    if (source === undefined)
        throw new Error('The fixture requires a source lane.');
    for (const candidate of graph.lanes) {
        if (candidate.segmentId === firstSegment) continue;
        const metrics = createVehiclePathMetrics(candidate.centerline);
        if (metrics === null) continue;
        const destination = {
            laneId: candidate.id,
            distance: metrics.length / 2,
        };
        const origin = findShortestRoute(
            graph,
            { laneId: source.id, distance: 10 },
            destination,
        );
        const continuations: boolean = lanes.every(
            (lane) =>
                findShortestRoute(
                    graph,
                    { laneId: lane.id, distance: 15 },
                    destination,
                ).success,
        );
        if (!origin.success || !continuations) continue;
        const layout = createRoadRenderLayout(network);
        const simulation = new VehicleSimulation(graph, null, {
            experimentalLaneChangeLayout: layout,
            speed: 1.2,
        });
        const fixture = { graph, layout, route: origin.route, simulation };
        resetLaneChangeFixture(fixture);
        return fixture;
    }
    throw new Error('The fixture has no common reachable destination.');
}

/** Requests a geometrically constrained maneuver at the vehicle's current speed. */
export function requestFixtureLaneChange(
    fixture: LaneChangeFixture,
    direction: LaneChangeDirection,
):
    | { readonly success: true; readonly durationSeconds: number }
    | { readonly success: false; readonly reason: string } {
    const distance: FixtureLaneChangeDistanceResult =
        getFixtureLaneChangeDistance(fixture, direction);
    if (!distance.success) {
        return distance;
    }

    const result = fixture.simulation.requestLaneChange(
        FIXTURE_VEHICLE_ID,
        direction,
        distance.longitudinalDistance,
    );
    return result.success
        ? { success: true, durationSeconds: distance.durationSeconds }
        : result;
}

/** Reports whether the current vehicle can begin a maneuver in this direction. */
export function canRequestFixtureLaneChange(
    fixture: LaneChangeFixture,
    direction: LaneChangeDirection,
): boolean {
    return getFixtureLaneChangeDistance(fixture, direction).success;
}

function getFixtureLaneChangeDistance(
    fixture: LaneChangeFixture,
    direction: LaneChangeDirection,
): FixtureLaneChangeDistanceResult {
    const vehicle = fixture.simulation.getVehicle(FIXTURE_VEHICLE_ID);
    const source = fixture.graph.lanes.find(
        (lane) => lane.id === vehicle?.path?.id,
    );
    const target =
        source === undefined
            ? null
            : findAdjacentLane(fixture.graph, source.id, direction);
    const sourceMetrics =
        source === undefined
            ? null
            : createVehiclePathMetrics(source.centerline);
    if (
        vehicle === null ||
        vehicle.position === null ||
        source === undefined ||
        target === null ||
        sourceMetrics === null
    ) {
        return { success: false, reason: 'no-adjacent-lane' };
    }

    const startDistance: number = distanceToPathPoint(
        source.centerline,
        vehicle.position,
    );
    return calculateLaneChangeDistance({
        availableDistance:
            sourceMetrics.length -
            startDistance -
            vehicle.length -
            vehicle.speed * LANE_CHANGE_SIGNAL_LEAD_SECONDS,
        source,
        startDistance,
        speed: vehicle.speed,
        target,
        vehicleLength: vehicle.length,
        vehicleWidth: vehicle.width,
    });
}

/** Restarts the fixture without changing its road geometry or destination. */
export function resetLaneChangeFixture(fixture: LaneChangeFixture): void {
    fixture.simulation.reset();
    if (
        fixture.simulation.spawn(
            FIXTURE_VEHICLE_ID,
            fixture.route,
            0,
            1.2,
            1.2,
        ) === null
    ) {
        throw new Error('The fixture vehicle could not be spawned.');
    }
}
