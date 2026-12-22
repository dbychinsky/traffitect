import { describe, expect, it, vi } from 'vitest';
import { createLaneChangeFixture } from '#/scene/dev/laneChangeFixture';
import { LaneChangeController } from '#/traffic/vehicles/laneChangeController';
import { JunctionCoordinator } from '#/traffic/vehicles/junctionCoordinator';
import {
    createVehicleFootprint,
    isVehicleFootprintOverlapping,
} from '#/traffic/vehicles/vehicleFootprint';
import {
    setVehicleDesiredSpeed,
    type VehicleRuntime,
} from '#/traffic/vehicles/vehicleSimulationRuntime';

describe('mandatory turn lane simulation', () => {
    it.each(['mandatory-left', 'mandatory-right'] as const)(
        'prepares early for %s and follows the original destination',
        (preset) => {
            const fixture = createLaneChangeFixture(
                'one-way-four-lane',
                preset,
            );
            const vehicleId: string = fixture.preset.controlledVehicleId;
            const runtime = getRuntime(fixture.simulation, vehicleId);
            const intendedSourceLaneId: string =
                runtime.mandatoryTurnIntent?.steps[0].id ?? '';
            const initialSourceLaneId: string =
                runtime.currentVehicle.path?.id ?? '';
            fixture.simulation.resume();

            for (let step = 0; step < 2400; step += 1) {
                fixture.simulation.advance(0.1);
                const current = getRuntime(fixture.simulation, vehicleId);
                if (current.currentVehicle.path?.id === intendedSourceLaneId)
                    break;
            }

            const current = getRuntime(fixture.simulation, vehicleId);
            expect(intendedSourceLaneId).not.toBe(initialSourceLaneId);
            expect(current.currentVehicle.path?.id).toBe(intendedSourceLaneId);
            expect(current.route?.destination).toEqual(
                current.mandatoryTurnIntent?.destination,
            );
        },
    );

    it('holds before the junction while an adjacent target lane is occupied', () => {
        const fixture = createLaneChangeFixture(
            'one-way-four-lane',
            'mandatory-left-occupied',
        );
        const vehicleId: string = fixture.preset.controlledVehicleId;
        let sawRejectedRetry: boolean = false;
        let sawSafeWait: boolean = false;
        const intendedConnectionId: string =
            getRuntime(fixture.simulation, vehicleId).mandatoryTurnIntent
                ?.steps[1].id ?? '';
        const intendedDestinationLaneId: string =
            getRuntime(fixture.simulation, vehicleId).mandatoryTurnIntent
                ?.destination?.laneId ?? '';
        let sawIntendedTurn: boolean = false;
        fixture.simulation.resume();
        for (let step = 0; step < 250; step += 1) {
            fixture.simulation.advance(0.1);
            const controlled = getRuntimeIfActive(
                fixture.simulation,
                vehicleId,
            );
            if (controlled === null) break;
            sawIntendedTurn ||=
                controlled.currentVehicle.path?.id === intendedConnectionId;
            sawRejectedRetry ||= controlled.mandatoryTurnRetrySeconds > 0;
            sawSafeWait ||= controlled.currentVehicle.speed <= 0.1;
            for (const otherId of ['B', 'C', 'D']) {
                const other = getRuntimeIfActive(fixture.simulation, otherId);
                if (other === null) continue;
                const controlledFootprint = createVehicleFootprint(
                    controlled.currentVehicle,
                );
                const otherFootprint = createVehicleFootprint(
                    other.currentVehicle,
                );
                if (
                    controlledFootprint !== null &&
                    otherFootprint !== null &&
                    isVehicleFootprintOverlapping(
                        controlledFootprint,
                        otherFootprint,
                    )
                ) {
                    throw new Error(
                        `Vehicle bodies overlap at step ${step}: ` +
                            `${controlled.currentVehicle.path?.id} and ` +
                            `${other.currentVehicle.path?.id}.`,
                    );
                }
            }
        }
        for (const blockerId of ['B', 'C', 'D']) {
            setVehicleDesiredSpeed(
                getRuntime(fixture.simulation, blockerId),
                2,
                true,
            );
        }
        for (let step = 0; step < 450; step += 1) {
            fixture.simulation.advance(0.1);
            const controlled = getRuntimeIfActive(
                fixture.simulation,
                vehicleId,
            );
            if (controlled === null) break;
            sawIntendedTurn ||=
                controlled.currentVehicle.path?.id === intendedConnectionId;
            for (const otherId of ['B', 'C', 'D']) {
                const other = getRuntimeIfActive(fixture.simulation, otherId);
                if (other === null) continue;
                const controlledFootprint = createVehicleFootprint(
                    controlled.currentVehicle,
                );
                const otherFootprint = createVehicleFootprint(
                    other.currentVehicle,
                );
                if (
                    controlledFootprint !== null &&
                    otherFootprint !== null &&
                    isVehicleFootprintOverlapping(
                        controlledFootprint,
                        otherFootprint,
                    )
                ) {
                    throw new Error(
                        `Vehicle bodies overlap after retry: ` +
                            `${controlled.currentVehicle.path?.id} and ` +
                            `${other.currentVehicle.path?.id}.`,
                    );
                }
            }
        }
        const activeRuntime = getRuntimeIfActive(fixture.simulation, vehicleId);
        expect(sawRejectedRetry).toBe(true);
        expect(sawSafeWait).toBe(true);
        expect(sawIntendedTurn).toBe(true);
        expect(fixture.simulation.getVehicle(vehicleId)?.movementState).toBe(
            'completed',
        );
        expect(fixture.simulation.getVehicle(vehicleId)?.path?.id).toBe(
            intendedDestinationLaneId,
        );
        expect(activeRuntime).toBeNull();
    });

    it('uses its own lane when a preferred lane stays occupied', () => {
        const fixture = createLaneChangeFixture(
            'one-way-four-lane',
            'mandatory-left-occupied',
        );
        const vehicleId: string = fixture.preset.controlledVehicleId;
        const runtime = getRuntime(fixture.simulation, vehicleId);
        const destination = runtime.route?.destination;
        // Autonomous drivers only prefer the shorter route through that lane.
        runtime.isAutomaticMandatoryTurnIntent = true;
        const requestLaneChange = vi
            .spyOn(LaneChangeController.prototype, 'requestLaneChange')
            .mockReturnValue({ success: false, reason: 'lane-reserved' });
        fixture.simulation.resume();
        let sawHold: boolean = false;
        let sawJunction: boolean = false;
        for (let step = 0; step < 600; step += 1) {
            fixture.simulation.advance(0.1);
            const current = getRuntimeIfActive(fixture.simulation, vehicleId);
            sawHold ||= (current?.standstillSeconds ?? 0) > 1;
            sawJunction ||= current?.currentVehicle.path?.kind === 'connection';
            if (sawJunction) break;
        }
        requestLaneChange.mockRestore();

        expect(sawHold).toBe(true);
        expect(sawJunction).toBe(true);
        expect(
            getRuntime(fixture.simulation, vehicleId).route?.destination,
        ).toEqual(destination);
    });

    it('does not claim the junction while it holds for another lane', () => {
        const fixture = createLaneChangeFixture(
            'one-way-four-lane',
            'mandatory-left-occupied',
        );
        const vehicleId: string = fixture.preset.controlledVehicleId;
        fixture.simulation.resume();
        for (let step = 0; step < 400; step += 1) {
            fixture.simulation.advance(0.1);
        }
        const getAdmissionDecision = vi.spyOn(
            JunctionCoordinator.prototype,
            'getAdmissionDecision',
        );
        fixture.simulation.advance(0.1);
        const claims: readonly string[] = getAdmissionDecision.mock.calls
            .flatMap(([vehicles]) => vehicles)
            .map((vehicle) => vehicle.id);
        const wasCalled: boolean = getAdmissionDecision.mock.calls.length > 0;
        getAdmissionDecision.mockRestore();

        expect(
            getRuntime(fixture.simulation, vehicleId).currentVehicle.speed,
        ).toBeLessThan(0.1);
        expect(wasCalled).toBe(true);
        expect(claims).not.toContain(vehicleId);
    });
});

function getRuntimeIfActive(
    simulation: ReturnType<typeof createLaneChangeFixture>['simulation'],
    vehicleId: string,
): VehicleRuntime | null {
    const vehicles = Reflect.get(simulation, 'vehicles') as Map<
        string,
        VehicleRuntime
    >;
    return vehicles.get(vehicleId) ?? null;
}

function getRuntime(
    simulation: ReturnType<typeof createLaneChangeFixture>['simulation'],
    vehicleId: string,
) {
    const vehicles = Reflect.get(simulation, 'vehicles') as Map<
        string,
        VehicleRuntime
    >;
    const runtime = vehicles.get(vehicleId);
    if (runtime === undefined) throw new Error('Missing fixture runtime.');
    return runtime;
}
