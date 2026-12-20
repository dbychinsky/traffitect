import { describe, expect, it } from 'vitest';
import { createLaneChangeFixture } from '#/scene/dev/laneChangeFixture';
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
            getRuntime(fixture.simulation, vehicleId)
                .mandatoryTurnIntent?.steps[1].id ?? '';
        const intendedDestinationLaneId: string =
            getRuntime(fixture.simulation, vehicleId)
                .mandatoryTurnIntent?.destination?.laneId ?? '';
        let sawIntendedTurn: boolean = false;
        fixture.simulation.resume();
        for (let step = 0; step < 150; step += 1) {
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
                const other = getRuntimeIfActive(
                    fixture.simulation,
                    otherId,
                );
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
                const other = getRuntimeIfActive(
                    fixture.simulation,
                    otherId,
                );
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
        const activeRuntime = getRuntimeIfActive(
            fixture.simulation,
            vehicleId,
        );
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
