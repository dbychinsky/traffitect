import { describe, expect, it } from 'vitest';
import { createLaneChangeFixture } from '#/scene/dev/laneChangeFixture';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';

const VEHICLE_ID: string = 'lane-change-vehicle';

describe('autonomous lane-change setting', () => {
    it.each([
        ['overtake-slow-leader', 'passing'],
        ['traffic-queue-avoidance', 'traffic distribution'],
    ] as const)(
        'runs the %s mechanism with the gameplay opt-in',
        (preset, expectedManeuver) => {
            const fixture = createLaneChangeFixture(
                'one-way-four-lane',
                preset,
            );
            const simulation = createAutonomousSimulation(fixture);
            const controlledVehicleId: string =
                fixture.preset.controlledVehicleId;
            simulation.resume();
            let sawExpectedManeuver: boolean = false;

            for (let step = 0; step < 300; step += 1) {
                simulation.advance(0.1);
                sawExpectedManeuver ||=
                    expectedManeuver === 'passing'
                        ? simulation.getOvertakingPhase(controlledVehicleId) !==
                          null
                        : simulation.getLaneChange(controlledVehicleId) !==
                          null;
                if (sawExpectedManeuver) break;
            }

            expect(sawExpectedManeuver).toBe(true);
        },
    );

    it('fails closed without marking geometry and keeps current vehicles', () => {
        const fixture = createLaneChangeFixture('one-way-four-lane', 'single');
        const simulation = new VehicleSimulation(fixture.graph);
        const route = fixture.simulation.getVehicleRoute(VEHICLE_ID);
        if (route === null) throw new Error('Expected a fixture route.');
        expect(simulation.spawn(VEHICLE_ID, route)).not.toBeNull();
        const vehicleBefore = simulation.getVehicle(VEHICLE_ID);

        expect(simulation.setAutonomousLaneChangesEnabled(true)).toBe(false);

        expect(simulation.getVehicle(VEHICLE_ID)).toEqual(vehicleBefore);
    });

    it('does not replace vehicles or routes when enabled on a live simulation', () => {
        const fixture = createLaneChangeFixture('one-way-four-lane', 'single');
        const simulation = fixture.simulation;
        const initialVehicle = simulation.getVehicle(VEHICLE_ID);
        const initialDestination =
            simulation.getVehicleRoute(VEHICLE_ID)?.destination;
        if (initialVehicle === null || initialDestination === undefined) {
            throw new Error('Expected a running vehicle route.');
        }

        expect(
            simulation.setAutonomousLaneChangesEnabled(true, {
                layout: fixture.layout,
                markings: fixture.markingSnapshot,
            }),
        ).toBe(true);

        expect(simulation.getVehicle(VEHICLE_ID)).toEqual(initialVehicle);
        expect(simulation.getVehicleRoute(VEHICLE_ID)?.destination).toEqual(
            initialDestination,
        );
        expect(simulation.getVehicles().map((vehicle) => vehicle.id)).toEqual([
            VEHICLE_ID,
        ]);
    });

    it('lets an accepted physical maneuver finish after disabling autonomy', () => {
        const fixture = createLaneChangeFixture('one-way-four-lane', 'single');
        const simulation = fixture.simulation;
        expect(
            simulation.setAutonomousLaneChangesEnabled(true, {
                layout: fixture.layout,
                markings: fixture.markingSnapshot,
            }),
        ).toBe(true);
        expect(
            simulation.requestLaneChange(VEHICLE_ID, 'left', 6).success,
        ).toBe(true);
        simulation.advance(0.6);
        expect(simulation.getLaneChange(VEHICLE_ID)?.phase).toBe('executing');
        const vehicleIds: readonly string[] = simulation
            .getVehicles()
            .map((vehicle) => vehicle.id);
        const destination = simulation.getVehicleRoute(VEHICLE_ID)?.destination;

        expect(simulation.setAutonomousLaneChangesEnabled(false)).toBe(true);
        expect(simulation.getLaneChange(VEHICLE_ID)?.phase).toBe('executing');
        expect(simulation.getVehicles().map((vehicle) => vehicle.id)).toEqual(
            vehicleIds,
        );

        for (let step = 0; step < 200; step += 1) {
            if (simulation.getLaneChange(VEHICLE_ID) === null) break;
            simulation.advance(0.1);
        }

        expect(simulation.getLaneChange(VEHICLE_ID)).toBeNull();
        expect(simulation.getVehicle(VEHICLE_ID)?.movementState).toBe(
            'running',
        );
        expect(simulation.getVehicleRoute(VEHICLE_ID)?.destination).toEqual(
            destination,
        );
        expect(simulation.getVehicles().map((vehicle) => vehicle.id)).toEqual(
            vehicleIds,
        );
    });
});

function createAutonomousSimulation(
    fixture: ReturnType<typeof createLaneChangeFixture>,
): VehicleSimulation {
    const simulation = new VehicleSimulation(fixture.graph, null, {
        experimentalLaneChangeLayout: fixture.layout,
        experimentalLaneChangeMarkings: fixture.markingSnapshot,
    });
    for (const vehicleId of fixture.vehicleIds) {
        const vehicle = fixture.simulation.getVehicle(vehicleId);
        const route = fixture.simulation.getVehicleRoute(vehicleId);
        if (vehicle === null || route === null) {
            throw new Error(`Missing fixture vehicle ${vehicleId}.`);
        }
        if (
            simulation.spawn(
                vehicleId,
                route,
                0,
                vehicle.speed,
                vehicle.desiredSpeed,
            ) === null
        ) {
            throw new Error(`Could not spawn fixture vehicle ${vehicleId}.`);
        }
    }
    if (
        !simulation.setAutonomousLaneChangesEnabled(true, {
            layout: fixture.layout,
            markings: fixture.markingSnapshot,
        })
    ) {
        throw new Error('Could not enable autonomous lane changes.');
    }
    return simulation;
}
