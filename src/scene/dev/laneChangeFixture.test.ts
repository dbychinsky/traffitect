import { describe, expect, it } from 'vitest';
import {
    createLaneChangeFixture,
    FIXTURE_VEHICLE_ID,
    requestFixtureLaneChange,
    resetLaneChangeFixture,
} from '#/scene/dev/laneChangeFixture';
import { distanceToPathPoint } from '#/roads/markings/roadMarkingResolution';
import {
    createVehiclePathMetrics,
    sampleVehiclePath,
} from '#/traffic/vehicles/vehiclePath';

describe('lane change visual fixture', () => {
    it.each([1.2, 2, 3.5])(
        'completes a maneuver in the target duration at speed %s',
        (speed) => {
            const fixture = createLaneChangeFixture('straight');
            fixture.simulation.reset();
            expect(
                fixture.simulation.spawn(
                    FIXTURE_VEHICLE_ID,
                    fixture.route,
                    0,
                    speed,
                    speed,
                    'sedan',
                ),
            ).not.toBeNull();
            const request = requestFixtureLaneChange(fixture, 'left');
            expect(request.success).toBe(true);
            if (!request.success) return;

            let signalingElapsedSeconds: number = 0;
            while (
                fixture.simulation.getLaneChange(FIXTURE_VEHICLE_ID)?.phase ===
                'signaling'
            ) {
                fixture.simulation.advance(0.1);
                signalingElapsedSeconds += 0.1;
            }
            expect(signalingElapsedSeconds).toBeCloseTo(0.5, 1);
            const activeManeuver =
                fixture.simulation.getLaneChange(FIXTURE_VEHICLE_ID);
            expect(activeManeuver?.phase).toBe('executing');
            const actualDuration: number =
                activeManeuver!.metrics.length /
                fixture.simulation.getVehicle(FIXTURE_VEHICLE_ID)!.speed;
            expect(actualDuration).toBeGreaterThanOrEqual(1.4);
            expect(actualDuration).toBeLessThanOrEqual(2);

            let elapsedSeconds: number = 0;
            for (
                let step = 0;
                step < 100 &&
                fixture.simulation.getLaneChange(FIXTURE_VEHICLE_ID) !== null;
                step += 1
            ) {
                fixture.simulation.advance(0.1);
                elapsedSeconds += 0.1;
            }

            expect(
                fixture.simulation.getLaneChange(FIXTURE_VEHICLE_ID),
            ).toBeNull();
            expect(elapsedSeconds).toBeGreaterThanOrEqual(1.4);
            expect(elapsedSeconds).toBeLessThanOrEqual(2);
        },
    );

    it.each([false, true])(
        'supports repeated changes on curved=%s',
        (curved) => {
            const fixture = createLaneChangeFixture(
                curved ? 'curved' : 'straight',
            );
            const simulation = fixture.simulation;
            for (const direction of [
                'left',
                'right',
                'left',
                'right',
            ] as const) {
                expect(
                    requestFixtureLaneChange(fixture, direction).success,
                ).toBe(true);
                for (
                    let step = 0;
                    step < 100 &&
                    simulation.getLaneChange(FIXTURE_VEHICLE_ID) !== null;
                    step += 1
                ) {
                    simulation.advance(0.1);
                }
                expect(simulation.getLaneChange(FIXTURE_VEHICLE_ID)).toBeNull();
                const vehicle = simulation.getVehicle(FIXTURE_VEHICLE_ID)!;
                const lane = fixture.graph.lanes.find(
                    (candidate) => candidate.id === vehicle.path?.id,
                )!;
                const metrics = createVehiclePathMetrics(lane.centerline)!;
                const laneSample = sampleVehiclePath(
                    metrics,
                    distanceToPathPoint(metrics.points, vehicle.position!),
                );
                expect(
                    Math.hypot(
                        laneSample.position.x - vehicle.position!.x,
                        laneSample.position.z - vehicle.position!.z,
                    ),
                ).toBeLessThan(0.001);
                expect(
                    Math.abs(
                        vehicle.headingRadians - laneSample.headingRadians,
                    ),
                ).toBeLessThan(0.03);
            }
            resetLaneChangeFixture(fixture);
            expect(simulation.getVehicle(FIXTURE_VEHICLE_ID)?.path?.id).toBe(
                fixture.route.steps[0].id,
            );
        },
    );

    it('supports three consecutive left and right changes on a one-way road', () => {
        const fixture = createLaneChangeFixture('one-way-four-lane');
        const simulation = fixture.simulation;
        const initialDestination = fixture.route.destination;
        const initialLane = simulation.getVehicle(FIXTURE_VEHICLE_ID)?.path?.id;

        const maneuvers = [
            { direction: 'left', laneIndex: 1 },
            { direction: 'left', laneIndex: 2 },
            { direction: 'left', laneIndex: 3 },
            { direction: 'right', laneIndex: 2 },
            { direction: 'right', laneIndex: 1 },
            { direction: 'right', laneIndex: 0 },
        ] as const;
        for (const maneuver of maneuvers) {
            const request = requestFixtureLaneChange(
                fixture,
                maneuver.direction,
            );
            expect(request.success).toBe(true);
            if (!request.success) return;
            expect(request.durationSeconds).toBeGreaterThanOrEqual(1.4);
            expect(request.durationSeconds).toBeLessThanOrEqual(2);
            expect(
                simulation.getLaneChange(FIXTURE_VEHICLE_ID)?.continuation
                    .destination,
            ).toEqual(initialDestination);

            let signalingElapsedSeconds: number = 0;
            while (
                simulation.getLaneChange(FIXTURE_VEHICLE_ID)?.phase ===
                'signaling'
            ) {
                simulation.advance(0.1);
                signalingElapsedSeconds += 0.1;
            }
            expect(signalingElapsedSeconds).toBeCloseTo(0.5, 1);
            const activeManeuver =
                simulation.getLaneChange(FIXTURE_VEHICLE_ID)!;
            const actualDuration: number =
                activeManeuver.metrics.length /
                simulation.getVehicle(FIXTURE_VEHICLE_ID)!.speed;
            expect(actualDuration).toBeGreaterThanOrEqual(1.4);
            expect(actualDuration).toBeLessThanOrEqual(2);

            let elapsedSeconds: number = 0;
            for (
                let step = 0;
                step < 100 &&
                simulation.getLaneChange(FIXTURE_VEHICLE_ID) !== null;
                step += 1
            ) {
                simulation.advance(0.1);
                elapsedSeconds += 0.1;
            }

            expect(simulation.getLaneChange(FIXTURE_VEHICLE_ID)).toBeNull();
            expect(elapsedSeconds).toBeGreaterThanOrEqual(1.4);
            expect(elapsedSeconds).toBeLessThanOrEqual(2);
            const vehicle = simulation.getVehicle(FIXTURE_VEHICLE_ID)!;
            const lane = fixture.graph.lanes.find(
                (candidate) => candidate.id === vehicle.path?.id,
            );
            expect(lane?.index).toBe(maneuver.laneIndex);
            expect(vehicle.movementState).toBe('running');
            expect(fixture.route.destination).toEqual(initialDestination);
        }

        expect(simulation.getVehicle(FIXTURE_VEHICLE_ID)?.path?.id).toBe(
            initialLane,
        );
    });
});
