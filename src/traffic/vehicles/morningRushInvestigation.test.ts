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

it('reproduces persistent Morning Rush queues after spawning stops', () => {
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
    expect(simulation.getVehicles()).toHaveLength(50);
    expect(simulation.getCompletedVehicleCount()).toBe(54);
    for (let i = 0; i < 60 / step; i += 1) simulation.advance(step);
    expect(simulation.getVehicles()).toHaveLength(42);
    expect(simulation.getCompletedVehicleCount()).toBe(62);
    expect(simulation.getVehicle('automatic-81')).toEqual(
        expect.objectContaining({
            path: expect.objectContaining({
                id: 'central-junction:western-main:forward:1:bottleneck:forward:0:straight',
                kind: 'connection',
            }),
            speed: expect.any(Number),
        }),
    );
    expect(simulation.getVehicle('automatic-81')?.speed).toBeLessThan(0.001);
    expect(simulation.getTrafficDiagnostics().deadlockGroups).toEqual([]);
}, 120_000);
