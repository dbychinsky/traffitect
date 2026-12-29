import { describe, expect, it } from 'vitest';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { SMALL_TOWN_NETWORK } from '#/traffic/parking/smallTown.fixture';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import type { VehicleTripOptions } from '#/traffic/vehicles/vehicleSimulationTypes';

const STEP_SECONDS: number = 0.02;

describe('vehicle trip options', () => {
    it('keeps a vehicle on its place until the departure hold ends', () => {
        const { getVehicle, run } = spawn({ departureHoldSeconds: 2 });
        const start = getVehicle()?.position;

        run(1.9);
        expect(getVehicle()?.position).toEqual(start);
        expect(getVehicle()?.speed).toBe(0);
        run(1);
        expect(getVehicle()?.position?.x).toBeGreaterThan(start?.x ?? 0);
    });

    it('slows down to the arrival speed at the destination', () => {
        const getLastSpeed = (trip: VehicleTripOptions): number => {
            const { getVehicle, run } = spawn(trip);
            let speed: number = 0;
            for (let step: number = 0; step < 60 / STEP_SECONDS; step += 1) {
                const vehicle = getVehicle();
                if (vehicle?.movementState !== 'running') break;
                speed = vehicle.speed;
                run(STEP_SECONDS);
            }
            expect(getVehicle()?.movementState).toBe('completed');
            return speed;
        };
        const usualSpeed: number = getLastSpeed({});
        const arrivalSpeed: number = getLastSpeed({ arrivalSpeed: 0.9 });

        expect(arrivalSpeed).toBeGreaterThanOrEqual(0.89);
        expect(arrivalSpeed).toBeLessThan(1.1);
        expect(usualSpeed).toBeGreaterThan(1.5);
    });
});

function spawn(trip: VehicleTripOptions) {
    const graph = buildLaneGraph(SMALL_TOWN_NETWORK);
    const lane = graph.lanes.find(({ startNodeId }) => startNodeId === 'west');
    if (lane === undefined) throw new Error('The eastbound lane is missing.');
    const result = findShortestRoute(
        graph,
        { distance: 10, laneId: lane.id },
        { distance: 40, laneId: lane.id },
    );
    if (!result.success) throw new Error('The route is missing.');
    const simulation = new VehicleSimulation(graph);
    simulation.spawn(
        'car',
        result.route,
        0,
        trip.departureHoldSeconds === undefined ? undefined : 0,
        undefined,
        'sedan',
        trip,
    );

    return {
        getVehicle: () => simulation.getVehicle('car'),
        run(seconds: number): void {
            for (
                let time: number = 0;
                time < seconds - STEP_SECONDS / 2;
                time += STEP_SECONDS
            ) {
                simulation.advance(STEP_SECONDS);
            }
        },
    };
}
