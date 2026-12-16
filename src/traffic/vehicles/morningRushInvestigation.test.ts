import { expect, it } from 'vitest';
import { MORNING_RUSH } from '#/gameplay/morningRush';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { getRoadMarkingStandard } from '#/roads/markings/roadMarkingStandards';
import {
    buildMapCrosswalks,
    createCrossingStops,
} from '#/scene/roads/mapCrosswalks';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { AutomaticTrafficGenerator } from '#/traffic/vehicles/automaticTrafficGenerator';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';

it('continues to make progress after Morning Rush spawning stops', () => {
    const network = MORNING_RUSH.initialNetwork;
    const graph = buildLaneGraph(network);
    const standard = getRoadMarkingStandard('US');
    const crossings = buildMapCrosswalks(
        network,
        createRoadRenderLayout(network),
        graph,
        standard,
    );
    const simulation = new VehicleSimulation(graph, null, {
        crossingStops: createCrossingStops(crossings, graph, [], standard, []),
    });
    const generator = new AutomaticTrafficGenerator(graph, {
        spawnIntervalSeconds: 1,
    });
    const step = 0.02;
    for (let i = 0; i < 180 / step; i += 1) {
        simulation.advance(step);
        generator.advance(step, simulation);
    }
    const activeAtStop: number = simulation.getVehicles().length;
    const completedAtStop: number = simulation.getCompletedVehicleCount();
    let activeAtPreviousCheckpoint: number = activeAtStop;
    // The seeded demand cleared in 77.10 simulated seconds with preserved routes.
    for (let second = 1; second <= 120; second += 1) {
        for (let i = 0; i < 1 / step; i += 1) simulation.advance(step);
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
}, 120_000);
