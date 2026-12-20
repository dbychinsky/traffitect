import { describe, expect, it } from 'vitest';
import { createLaneChangeFixture } from '#/scene/dev/laneChangeFixture';
import type { VehicleRuntime } from '#/traffic/vehicles/vehicleSimulationRuntime';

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
        fixture.simulation.resume();
        fixture.simulation.advance(30);
        const runtime = getRuntime(fixture.simulation, vehicleId);
        expect(runtime.currentVehicle.path?.kind).toBe('lane');
        expect(runtime.currentVehicle.speed).toBeLessThanOrEqual(0.1);
        expect(runtime.mandatoryTurnIntent).not.toBeNull();
        const currentLane = fixture.graph.lanes.find(
            (lane) => lane.id === runtime.currentVehicle.path?.id,
        );
        const intendedLane = fixture.graph.lanes.find(
            (lane) => lane.id === runtime.mandatoryTurnIntent?.steps[0].id,
        );
        expect(currentLane?.segmentId).toBe(intendedLane?.segmentId);
    });
});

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
