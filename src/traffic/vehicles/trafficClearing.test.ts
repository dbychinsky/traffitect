import { expect, it } from 'vitest';
import { NORTH_VILLAGE } from '#/test/fixtures/northVillage';
import type { RoadNetwork } from '#/roads/network';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { getRoadMarkingStandard } from '#/roads/markings/roadMarkingStandards';
import {
    buildMapCrosswalks,
    createCrossingStops,
} from '#/scene/roads/mapCrosswalks';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import { NARROWING_JUNCTION_NETWORK } from '#/traffic/lanes/narrowingJunction.fixture';
import { AutomaticTrafficGenerator } from '#/traffic/vehicles/automaticTrafficGenerator';
import { ScenarioTrafficDemandSession } from '#/traffic/vehicles/scenarioTrafficDemandSession';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';

const STEP_SECONDS: number = 0.02;
const SPAWNING_SECONDS: number = 180;

type AdvanceDemand = (simulation: VehicleSimulation) => void;

it('continues to make progress after random spawning stops on a narrowing road', () => {
    const graph = buildLaneGraph(NARROWING_JUNCTION_NETWORK);
    const generator = new AutomaticTrafficGenerator(graph, {
        spawnIntervalSeconds: 1,
    });

    // The seeded demand cleared in 77.10 simulated seconds with preserved routes.
    expectTrafficToClear(
        NARROWING_JUNCTION_NETWORK,
        graph,
        (simulation) => void generator.advance(STEP_SECONDS, simulation),
        120,
    );
}, 120_000);

it('continues to make progress after North Village demand stops', () => {
    const network = NORTH_VILLAGE.initialNetwork;
    const graph = buildLaneGraph(network);
    const generator = new AutomaticTrafficGenerator(graph, {
        seed: NORTH_VILLAGE.trafficDemand.seed,
        spawnIntervalSeconds: 1,
    });
    const session = new ScenarioTrafficDemandSession(network, graph, {
        locations: NORTH_VILLAGE.trafficLocations,
        maximumPendingTrips: NORTH_VILLAGE.trafficDemand.maximumPendingTrips,
        relationships: NORTH_VILLAGE.trafficRelationships,
        seed: NORTH_VILLAGE.trafficDemand.seed,
    });

    expectTrafficToClear(
        network,
        graph,
        (simulation) =>
            void session.advance(STEP_SECONDS, simulation, generator),
        180,
    );
}, 120_000);

it('keeps random traffic moving through the short North Village link road', () => {
    const network = NORTH_VILLAGE.initialNetwork;
    const graph = buildLaneGraph(network);
    const generator = new AutomaticTrafficGenerator(graph, {
        spawnIntervalSeconds: 1,
    });
    const simulation = createSimulation(network, graph);

    // Vehicles left their tails in both junctions of the link road and formed a
    // deadlock after 45 simulated seconds.
    for (let second = 1; second <= 75; second += 1) {
        for (let i = 0; i < 1 / STEP_SECONDS; i += 1) {
            simulation.advance(STEP_SECONDS);
            generator.advance(STEP_SECONDS, simulation);
        }
        expect(simulation.getTrafficDiagnostics().deadlockGroups).toEqual([]);
    }
}, 120_000);

function createSimulation(
    network: RoadNetwork,
    graph: LaneGraph,
): VehicleSimulation {
    const standard = getRoadMarkingStandard('US');
    const crossings = buildMapCrosswalks(
        network,
        createRoadRenderLayout(network),
        graph,
        standard,
    );

    return new VehicleSimulation(graph, null, {
        crossingStops: createCrossingStops(crossings, graph, [], standard, []),
    });
}

function expectTrafficToClear(
    network: RoadNetwork,
    graph: LaneGraph,
    advanceDemand: AdvanceDemand,
    clearingSeconds: number,
): void {
    const simulation = createSimulation(network, graph);
    for (let i = 0; i < SPAWNING_SECONDS / STEP_SECONDS; i += 1) {
        simulation.advance(STEP_SECONDS);
        advanceDemand(simulation);
    }
    const completedAtStop: number = simulation.getCompletedVehicleCount();
    let activeAtPreviousCheckpoint: number = simulation.getVehicles().length;
    for (let second = 1; second <= clearingSeconds; second += 1) {
        for (let i = 0; i < 1 / STEP_SECONDS; i += 1) {
            simulation.advance(STEP_SECONDS);
        }
        expect(simulation.getTrafficDiagnostics().deadlockGroups).toEqual([]);
        if (second === 30 || second === 60) {
            const activeCount: number = simulation.getVehicles().length;
            expect(activeCount).toBeLessThan(activeAtPreviousCheckpoint);
            expect(simulation.getCompletedVehicleCount()).toBeGreaterThan(
                completedAtStop,
            );
            activeAtPreviousCheckpoint = activeCount;
        }
    }
    expect(simulation.getVehicles()).toHaveLength(0);
}
