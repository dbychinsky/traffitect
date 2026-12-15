import { describe, expect, it } from 'vitest';
import {
    createLaneChangeFixture,
    FIXTURE_VEHICLE_ID,
    resetLaneChangeFixture,
} from '#/scene/dev/laneChangeFixture';
import { distanceToPathPoint } from '#/roads/markings/roadMarkingResolution';
import {
    createVehiclePathMetrics,
    sampleVehiclePath,
} from '#/traffic/vehicles/vehiclePath';

describe('lane change visual fixture', () => {
    it.each([false, true])(
        'supports repeated changes on curved=%s',
        (curved) => {
            const fixture = createLaneChangeFixture(curved);
            const simulation = fixture.simulation;
            for (const direction of [
                'left',
                'right',
                'left',
                'right',
            ] as const) {
                expect(
                    simulation.requestLaneChange(
                        FIXTURE_VEHICLE_ID,
                        direction,
                        6,
                    ),
                ).toEqual({ success: true });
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
});
