import { describe, expect, it } from 'vitest';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import { AutomaticTrafficGenerator } from '#/traffic/vehicles/automaticTrafficGenerator';
import { CLOSE_JUNCTION_LOOP_NETWORK } from '#/traffic/vehicles/closeJunctionLoop.fixture';
import type { Vehicle, VehicleRoute } from '#/traffic/vehicles/vehicleModel';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';

const STEP_SECONDS: number = 0.02;
const SHORT_LANE_ID: string = 'segment-2:forward:1';
const ENTRY_LANE_ID: string = 'segment-1:forward:1';
const LANE_BEHIND_SHORT_LANE_ID: string = 'segment-7:forward:0';

/**
 * Route that enters a lane shorter than a queue and then a second junction.
 */
const THROUGH_SHORT_LANE_ROUTE: VehicleRoute = {
    steps: [
        { id: ENTRY_LANE_ID, kind: 'lane' },
        {
            id: 'node-3:segment-1:forward:1:segment-2:forward:1:straight',
            kind: 'connection',
        },
        { id: SHORT_LANE_ID, kind: 'lane' },
        {
            id: 'node-6:segment-2:forward:1:segment-7:forward:0:left',
            kind: 'connection',
        },
        { id: LANE_BEHIND_SHORT_LANE_ID, kind: 'lane' },
    ],
};

describe('ring of short lanes', () => {
    it('keeps dense automatic traffic moving instead of freezing', () => {
        const graph: LaneGraph = buildLaneGraph(CLOSE_JUNCTION_LOOP_NETWORK);
        const simulation = new VehicleSimulation(graph, null, {});
        const generator = new AutomaticTrafficGenerator(graph, {
            spawnIntervalSeconds: 0.5,
        });
        const completedBySecond: Map<number, number> = new Map();

        for (let step: number = 0; step < 155 / STEP_SECONDS; step += 1) {
            generator.advance(STEP_SECONDS, simulation);
            simulation.advance(STEP_SECONDS);

            if (step % Math.round(1 / STEP_SECONDS) === 0) {
                completedBySecond.set(
                    Math.round(step * STEP_SECONDS),
                    simulation.getCompletedVehicleCount(),
                );
            }
        }

        // A frozen ring completes no vehicle for minutes.
        for (let second: number = 30; second <= 120; second += 30) {
            expect(completedBySecond.get(second + 30)).toBeGreaterThan(
                completedBySecond.get(second) ?? Number.POSITIVE_INFINITY,
            );
        }
        expect(simulation.getGridlockResolutionCount()).toBeLessThan(15);
    }, 90_000);

    it('waits before a short lane while the lane behind it has no room', () => {
        const simulation: VehicleSimulation =
            createSimulationWithBlockedLane(true);

        advance(simulation, 20);

        expect(simulation.getVehicle('driver')?.path).toEqual(
            expect.objectContaining({ id: ENTRY_LANE_ID, kind: 'lane' }),
        );
    });

    it('enters the short lane when the lane behind it is empty', () => {
        const simulation: VehicleSimulation =
            createSimulationWithBlockedLane(false);

        advance(simulation, 20);

        const driver: Vehicle | null = simulation.getVehicle('driver');

        expect(
            driver === null ||
                driver.movementState === 'completed' ||
                driver.path?.id !== ENTRY_LANE_ID,
        ).toBe(true);
    });
});

function createSimulationWithBlockedLane(
    isLaneBehindBlocked: boolean,
): VehicleSimulation {
    const simulation = new VehicleSimulation(
        buildLaneGraph(CLOSE_JUNCTION_LOOP_NETWORK),
        null,
        { fixedStepSeconds: STEP_SECONDS },
    );

    if (isLaneBehindBlocked) {
        // A parked vehicle fills the entry of the lane behind the short lane.
        simulation.spawn(
            'parked',
            { steps: [{ id: LANE_BEHIND_SHORT_LANE_ID, kind: 'lane' }] },
            0.3,
            0,
            0,
        );
    }

    // The longest vehicle makes the lane too short to hold it with spare room.
    simulation.spawn('driver', THROUGH_SHORT_LANE_ROUTE, 0, 1, 1, 'sedan');

    return simulation;
}

function advance(simulation: VehicleSimulation, seconds: number): void {
    for (let step: number = 0; step < seconds / STEP_SECONDS; step += 1) {
        simulation.advance(STEP_SECONDS);
    }
}
