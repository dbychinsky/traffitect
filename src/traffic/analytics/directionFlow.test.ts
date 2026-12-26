import { describe, expect, it } from 'vitest';
import type { RoadNetwork } from '#/roads/network';
import {
    calculateDirectionEfficiencies,
    createRoadDirectionId,
} from '#/traffic/analytics/directionFlow';
import {
    EMPTY_TRAFFIC_TOTALS,
    type TrafficTotals,
} from '#/traffic/analytics/trafficMetrics';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { AutomaticTrafficGenerator } from '#/traffic/vehicles/automaticTrafficGenerator';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';

describe('calculateDirectionEfficiencies', () => {
    it('keeps opposite directions apart and weighs lanes by their traffic', () => {
        const efficiencies = calculateDirectionEfficiencies([
            createLanes({
                'road:backward:0': [2, 20],
                'road:forward:0': [9, 10],
                'road:forward:1': [5, 30],
            }),
        ]);

        expect(efficiencies.get('road:forward')).toBeCloseTo(14 / 40);
        expect(efficiencies.get('road:backward')).toBeCloseTo(0.1);
    });

    it('distinguishes a stopped direction from one without data', () => {
        const efficiencies = calculateDirectionEfficiencies([
            createLanes({
                'road:backward:0': [0, 0],
                'road:forward:0': [0, 25],
            }),
        ]);

        expect(efficiencies.get('road:forward')).toBe(0);
        expect(efficiencies.has('road:backward')).toBe(false);
        expect(calculateDirectionEfficiencies([]).size).toBe(0);
    });

    it('combines several periods', () => {
        expect(
            calculateDirectionEfficiencies([
                createLanes({ 'road:forward:0': [0, 10] }),
                createLanes({ 'road:forward:0': [5, 10] }),
            ]).get('road:forward'),
        ).toBe(0.25);
    });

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
            simulation.getTrafficStatistics().directionEfficiencies.size,
        ).toBe(1);
        for (let step = 0; step < 120; step += 1) {
            generator.advance(0.25, simulation);
            simulation.advance(0.25);
            if (!hasStopped && simulation.getVehicles().length === 1) {
                simulation.stopLeadingVehicle();
                hasStopped = true;
            }
        }

        const efficiencies =
            simulation.getTrafficStatistics().directionEfficiencies;
        const values = (['forward', 'backward'] as const).map((direction) =>
            efficiencies.get(createRoadDirectionId('road', direction)),
        );
        expect(hasStopped).toBe(true);
        expect(efficiencies.size).toBe(2);
        expect(Math.abs((values[0] ?? 0) - (values[1] ?? 0))).toBeGreaterThan(
            0.2,
        );
    });
});

function createLanes(
    lanes: Readonly<Record<string, readonly [number, number]>>,
): ReadonlyMap<string, TrafficTotals> {
    return new Map(
        Object.entries(lanes).map(([id, [freeFlowSeconds, vehicleSeconds]]) => [
            id,
            { ...EMPTY_TRAFFIC_TOTALS, freeFlowSeconds, vehicleSeconds },
        ]),
    );
}
