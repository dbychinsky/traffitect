import { describe, expect, it } from 'vitest';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import { AutomaticTrafficGenerator } from '#/traffic/vehicles/automaticTrafficGenerator';
import { CLOSE_JUNCTION_LOOP_NETWORK } from '#/traffic/vehicles/closeJunctionLoop.fixture';
import { ONE_WAY_RING_ROAD_NETWORK } from '#/traffic/vehicles/oneWayRingRoad.fixture';
import {
    findGridlockGroups,
    type GridlockVehicleState,
} from '#/traffic/vehicles/vehicleGridlock';
import type { Vehicle, VehicleRoute } from '#/traffic/vehicles/vehicleModel';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';

const STEP_SECONDS: number = 0.02;
/** Leaves room behind it for a hatchback but not for a sedan. */
const PARKED_POSITION: number = 1.3;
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
    it('keeps dense automatic traffic moving without removing a gridlock victim', () => {
        const graph: LaneGraph = buildLaneGraph(CLOSE_JUNCTION_LOOP_NETWORK);
        const simulation = new VehicleSimulation(graph, null, {});
        const generator = new AutomaticTrafficGenerator(graph, {
            spawnIntervalSeconds: 0.5,
        });
        const completedBySecond: Map<number, number> = new Map();
        let spawnedVehicleCount: number = 0;

        for (let step: number = 0; step < 155 / STEP_SECONDS; step += 1) {
            if (generator.advance(STEP_SECONDS, simulation).vehicle !== null) {
                spawnedVehicleCount += 1;
            }
            simulation.advance(STEP_SECONDS);

            if (step % Math.round(1 / STEP_SECONDS) === 0) {
                completedBySecond.set(
                    Math.round(step * STEP_SECONDS),
                    simulation.getCompletedVehicleCount(),
                );
            }
        }

        expect(completedBySecond.get(30)).toBeGreaterThan(0);
        expect(
            simulation.getCompletedVehicleCount() +
                simulation.getVehicles().length,
        ).toBe(spawnedVehicleCount);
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

    it('keeps a vehicle visible during prolonged downstream blocking', () => {
        const simulation: VehicleSimulation =
            createSimulationWithBlockedLane(true);

        advance(simulation, 35);
        const diagnostics = simulation.getTrafficDiagnostics();

        expect(simulation.getVehicle('driver')?.movementState).toBe('running');
        expect(simulation.getCompletedVehicleCount()).toBe(0);
        expect(diagnostics.waitingVehicleIds).toContain('driver');
        expect(diagnostics.blockedVehicleIds).toContain('driver');
        expect(diagnostics.deadlockGroups).toEqual([]);
        expect(diagnostics.deadlockRecoveryAttempts).toBe(0);
    });

    it('preserves the latest blocking diagnostics across graph reconciliation', () => {
        const simulation: VehicleSimulation =
            createSimulationWithBlockedLane(true);
        advance(simulation, 35);
        const diagnosticsBefore = simulation.getTrafficDiagnostics();

        const reconciled: VehicleSimulation = simulation.reconcileLaneGraph(
            buildLaneGraph(CLOSE_JUNCTION_LOOP_NETWORK),
            {},
        );

        expect(reconciled.getTrafficDiagnostics()).toEqual(diagnosticsBefore);
    });
});

describe('ring of longer lanes', () => {
    it('keeps dense traffic leaving the network after the ring has filled up', () => {
        const graph: LaneGraph = buildLaneGraph(ONE_WAY_RING_ROAD_NETWORK);
        const simulation = new VehicleSimulation(graph, null, {});
        const generator = new AutomaticTrafficGenerator(graph, {
            seed: 1,
            spawnIntervalSeconds: 1,
        });
        const completedByMinute: number[] = [];
        let spawnedVehicleCount: number = 0;

        for (let step: number = 1; step <= 240 / STEP_SECONDS; step += 1) {
            if (generator.advance(STEP_SECONDS, simulation).vehicle !== null) {
                spawnedVehicleCount += 1;
            }
            simulation.advance(STEP_SECONDS);

            if (step % Math.round(60 / STEP_SECONDS) === 0) {
                completedByMinute.push(simulation.getCompletedVehicleCount());
            }
        }

        const [, secondMinute, thirdMinute, fourthMinute] = completedByMinute;
        // A platoon that leaves together makes single minutes uneven.
        expect(fourthMinute - secondMinute).toBeGreaterThanOrEqual(16);
        expect(thirdMinute).toBeGreaterThan(secondMinute);
        expect(fourthMinute).toBeGreaterThan(thirdMinute);
        // Nothing is removed to make room.
        expect(
            simulation.getCompletedVehicleCount() +
                simulation.getVehicles().length,
        ).toBe(spawnedVehicleCount);
    }, 90_000);

    it('lets a short car go when only the longer car behind it lacks room', () => {
        const simulation = new VehicleSimulation(
            buildLaneGraph(ONE_WAY_RING_ROAD_NETWORK),
            null,
            { fixedStepSeconds: STEP_SECONDS },
        );
        const route: VehicleRoute = {
            steps: [
                { id: 'segment-1:forward:0', kind: 'lane' },
                {
                    id: 'node-10:segment-1:forward:0:segment-12:forward:0:right',
                    kind: 'connection',
                },
                { id: 'segment-12:forward:0', kind: 'lane' },
            ],
        };
        simulation.spawn(
            'parked',
            { steps: [{ id: 'segment-12:forward:0', kind: 'lane' }] },
            PARKED_POSITION,
            0,
            0,
            'hatchback',
        );
        simulation.spawn('short', route, 4, 0, 1, 'hatchback');
        simulation.spawn('long', route, 2.5, 0, 1, 'sedan');

        advance(simulation, 20);

        expect(simulation.getVehicle('short')?.path?.id).toBe(
            'segment-12:forward:0',
        );
        expect(simulation.getVehicle('long')?.path?.id).toBe(
            'segment-1:forward:0',
        );
    });
});

describe('gridlock dependency analysis', () => {
    it('detects a persistent circular vehicle dependency', () => {
        const groups = findGridlockGroups(
            createGridlockStates([
                ['vehicle-a', 'vehicle-b'],
                ['vehicle-b', 'vehicle-c'],
                ['vehicle-c', 'vehicle-a'],
            ]),
            15,
        );

        expect(groups).toEqual([
            expect.objectContaining({
                vehicleIds: ['vehicle-a', 'vehicle-b', 'vehicle-c'],
            }),
        ]);
    });

    it('does not classify a long queue as a deadlock', () => {
        const groups = findGridlockGroups(
            createGridlockStates([
                ['vehicle-a', 'vehicle-b'],
                ['vehicle-b', 'vehicle-c'],
                ['vehicle-c', null],
            ]),
            15,
        );

        expect(groups).toEqual([]);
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

function createGridlockStates(
    dependencies: readonly (readonly [string, string | null])[],
): readonly GridlockVehicleState[] {
    return dependencies.map(([id, blockerId]) => ({
        dependencies:
            blockerId === null ? [] : [{ blockerId, reason: 'receiving-lane' }],
        id,
        isRunning: true,
        standstillSeconds: 20,
    }));
}
