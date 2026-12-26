import { describe, expect, it } from 'vitest';
import type { RoadNetwork } from '#/roads/network';
import { createRoadDirectionId } from '#/traffic/analytics/directionFlow';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { AutomaticTrafficGenerator } from '#/traffic/vehicles/automaticTrafficGenerator';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';

describe('road direction statistics', () => {
    it('reports different flow for the directions of a simulated road', () => {
        const network: RoadNetwork = {
            nodes: [
                { id: 'west', point: { x: -20, z: 0 } },
                { id: 'east', point: { x: 20, z: 0 } },
            ],
            segments: [
                {
                    endNodeId: 'east',
                    id: 'road',
                    profile: 'asymmetric-1-forward-2-backward',
                    startNodeId: 'west',
                },
            ],
        };
        const graph = buildLaneGraph(network);
        const simulation = new VehicleSimulation(graph);
        const generator = new AutomaticTrafficGenerator(graph, {
            seed: 3,
            spawnIntervalSeconds: 1,
        });
        let hasStopped: boolean = false;
        generator.advance(1, simulation);
        simulation.advance(1);
        // The running interval counts, so no finished interval is needed.
        expect(simulation.getTrafficHistory()).toHaveLength(0);
        expect(
            [...simulation.getTrafficStatistics().directions.values()].filter(
                ({ efficiency }) => efficiency !== null,
            ),
        ).toHaveLength(1);
        for (let step = 0; step < 120; step += 1) {
            generator.advance(0.25, simulation);
            simulation.advance(0.25);
            if (!hasStopped && simulation.getVehicles().length === 1) {
                simulation.stopLeadingVehicle();
                hasStopped = true;
            }
        }

        const { directions, lanes } = simulation.getTrafficStatistics();
        const [forward, backward] = (['forward', 'backward'] as const).map(
            (direction) =>
                directions.get(createRoadDirectionId('road', direction)),
        );
        expect(hasStopped).toBe(true);
        expect(directions.size).toBe(2);
        expect(
            Math.abs((forward?.efficiency ?? 0) - (backward?.efficiency ?? 0)),
        ).toBeGreaterThan(0.2);
        // The only forward lane carries the complete direction.
        expect(forward).toEqual(lanes.get('road:forward:0'));
        expect(backward?.activeVehicles).toBe(
            (lanes.get('road:backward:0')?.activeVehicles ?? 0) +
                (lanes.get('road:backward:1')?.activeVehicles ?? 0),
        );
    });
});
