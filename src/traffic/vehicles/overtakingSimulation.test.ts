import { describe, expect, it, vi } from 'vitest';
import { LaneChangeController } from '#/traffic/vehicles/laneChangeController';
import { createLaneChangeFixture } from '#/scene/dev/laneChangeFixture';
import {
    createVehicleFootprint,
    isVehicleFootprintOverlapping,
} from '#/traffic/vehicles/vehicleFootprint';
import type { VehicleRuntime } from '#/traffic/vehicles/vehicleSimulationRuntime';

describe('experimental overtaking simulation', () => {
    it('passes a slower leader on the left and returns right without overlap', () => {
        const fixture = createLaneChangeFixture(
            'one-way-four-lane',
            'overtake-slow-leader',
        );
        fixture.simulation.resume();
        let sawPassingLane: boolean = false;
        let sawReturnLane: boolean = false;

        for (let step = 0; step < 1200; step += 1) {
            fixture.simulation.advance(0.1);
            const controlled = fixture.simulation.getVehicle('A');
            if (controlled === null) break;
            sawPassingLane ||= getCurrentLaneIndex(fixture, 'A') === 1;
            sawReturnLane ||=
                sawPassingLane && getCurrentLaneIndex(fixture, 'A') === 0;
            assertNoVehicleFootprintOverlap(fixture.simulation);
        }

        expect(sawPassingLane).toBe(true);
        expect(sawReturnLane).toBe(true);
    });

    it.each([
        'overtake-blocked',
        'overtake-solid-divider',
        'overtake-stopped-leader',
    ] as const)('does not initiate passing in the %s scenario', (preset) => {
        const fixture = createLaneChangeFixture('one-way-four-lane', preset);
        fixture.simulation.resume();

        for (let step = 0; step < 120; step += 1) {
            fixture.simulation.advance(0.1);
            expect(getCurrentLaneIndex(fixture, 'A')).toBe(0);
            assertNoVehicleFootprintOverlap(fixture.simulation);
        }
    });

    it('waits between attempts when an overtaking request is rejected', () => {
        const fixture = createLaneChangeFixture(
            'one-way-four-lane',
            'overtake-solid-divider',
        );
        const requestLaneChange = vi.spyOn(
            LaneChangeController.prototype,
            'requestLaneChange',
        );
        fixture.simulation.resume();

        for (let step = 0; step < 40; step += 1) {
            fixture.simulation.advance(0.1);
        }

        // Four simulated seconds allow one attempt per half-second delay.
        expect(requestLaneChange.mock.calls.length).toBeGreaterThan(0);
        expect(requestLaneChange.mock.calls.length).toBeLessThanOrEqual(9);
        requestLaneChange.mockRestore();
    });

    it('can pass before a distant mandatory turn without losing the destination', () => {
        const fixture = createLaneChangeFixture(
            'one-way-four-lane',
            'overtake-mandatory-priority',
        );
        fixture.simulation.resume();

        let sawOvertake: boolean = false;
        const intendedDestination = (
            Reflect.get(fixture.simulation, 'vehicles') as Map<
                string,
                VehicleRuntime
            >
        ).get('A')?.mandatoryTurnIntent?.destination;
        expect(intendedDestination).toBeDefined();
        for (let step = 0; step < 1500; step += 1) {
            fixture.simulation.advance(0.1);
            const runtime = (
                Reflect.get(fixture.simulation, 'vehicles') as Map<
                    string,
                    VehicleRuntime
                >
            ).get('A');
            if (runtime === undefined) break;
            sawOvertake ||= runtime.overtaking !== null;
            expect(runtime.mandatoryTurnIntent?.destination).toEqual(
                intendedDestination,
            );
        }
        expect(sawOvertake).toBe(true);
        const completed = fixture.simulation.getVehicle('A');
        expect(completed?.movementState).toBe('completed');
        expect(completed?.path?.id).toBe(intendedDestination?.laneId);
    });
});

function getCurrentLaneIndex(
    fixture: ReturnType<typeof createLaneChangeFixture>,
    vehicleId: string,
): number | null {
    const vehicle = fixture.simulation.getVehicle(vehicleId);
    return (
        fixture.graph.lanes.find((lane) => lane.id === vehicle?.path?.id)
            ?.index ?? null
    );
}

function assertNoVehicleFootprintOverlap(
    simulation: ReturnType<typeof createLaneChangeFixture>['simulation'],
): void {
    const activeRuntimes: VehicleRuntime[] = [
        ...(
            Reflect.get(simulation, 'vehicles') as Map<string, VehicleRuntime>
        ).values(),
    ];
    for (
        let firstIndex = 0;
        firstIndex < activeRuntimes.length;
        firstIndex += 1
    ) {
        const firstFootprint = createVehicleFootprint(
            activeRuntimes[firstIndex].currentVehicle,
        );
        if (firstFootprint === null) continue;
        for (
            let secondIndex = firstIndex + 1;
            secondIndex < activeRuntimes.length;
            secondIndex += 1
        ) {
            const secondFootprint = createVehicleFootprint(
                activeRuntimes[secondIndex].currentVehicle,
            );
            if (
                secondFootprint !== null &&
                isVehicleFootprintOverlapping(firstFootprint, secondFootprint)
            ) {
                throw new Error(
                    `Vehicle footprints overlap at simulation step: ` +
                        `${activeRuntimes[firstIndex].currentVehicle.id} and ` +
                        `${activeRuntimes[secondIndex].currentVehicle.id}.`,
                );
            }
        }
    }
}
