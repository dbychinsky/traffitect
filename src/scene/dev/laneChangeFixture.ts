import { connectRoad } from '#/roads/asymmetricNetwork.fixture';
import { createRoadNetwork, type RoadNetwork } from '#/roads/network';
import {
    createRoadRenderLayout,
    type RoadRenderLayout,
} from '#/roads/roadGeometry';
import {
    buildLaneGraph,
    type Lane,
    type LaneGraph,
} from '#/traffic/lanes/laneGraph';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import { createVehiclePathMetrics } from '#/traffic/vehicles/vehiclePath';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import type { VehicleRoute } from '#/traffic/vehicles/vehicleModel';

export const FIXTURE_VEHICLE_ID: string = 'lane-change-vehicle';
export const FIXTURE_MANEUVER_DISTANCE: number = 6;

/** Provides the isolated production simulation and road layout for visual inspection. */
export interface LaneChangeFixture {
    readonly graph: LaneGraph;
    readonly layout: RoadRenderLayout;
    readonly route: VehicleRoute;
    readonly simulation: VehicleSimulation;
}

/** Creates a single-vehicle fixture with a destination reachable from both lanes. */
export function createLaneChangeFixture(curved: boolean): LaneChangeFixture {
    let network: RoadNetwork = connectRoad(
        createRoadNetwork(),
        { x: -10, z: 0 },
        { x: 70, z: 0 },
        'four-lane',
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
    const target: Lane | undefined = lanes.find((lane) => lane.index === 1);
    if (source === undefined || target === undefined) {
        throw new Error('The fixture requires two adjacent forward lanes.');
    }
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
        const continuation = findShortestRoute(
            graph,
            { laneId: target.id, distance: 15 },
            destination,
        );
        if (!origin.success || !continuation.success) continue;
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
