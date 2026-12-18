import { describe, expect, it } from 'vitest';
import {
    canRequestFixtureLaneChange,
    createLaneChangeFixture,
    FIXTURE_VEHICLE_ID,
    requestFixtureLaneChange,
    resetLaneChangeFixture,
    type LaneChangeFixture,
} from '#/scene/dev/laneChangeFixture';
import {
    LANE_CHANGE_TRAFFIC_PRESETS,
    type LaneChangeTrafficPresetId,
} from '#/scene/dev/laneChangeTrafficPresets';
import {
    createVehicleFootprint,
    isVehicleFootprintOverlapping,
} from '#/traffic/vehicles/vehicleFootprint';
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

describe('lane change traffic presets', () => {
    it('keeps the single-vehicle fixture unpaused with one vehicle', () => {
        const fixture = createLaneChangeFixture('straight');
        expect(fixture.vehicleIds).toEqual([FIXTURE_VEHICLE_ID]);
        expect(fixture.startsPaused).toBe(false);
        expect(fixture.framing).toBeNull();
        expect(fixture.simulation.getVehicles()).toHaveLength(1);
        expect(fixture.simulation.getVehicle()?.movementState).toBe('running');
        // Multi-vehicle execution stays disabled for the single vehicle.
        expect(
            fixture.simulation.spawn('second', fixture.route, 20),
        ).not.toBeNull();
        expect(
            fixture.simulation.requestLaneChange(FIXTURE_VEHICLE_ID, 'left', 6),
        ).toEqual({ success: false, reason: 'single-vehicle-required' });
    });

    it.each(LANE_CHANGE_TRAFFIC_PRESETS.filter((p) => p.id !== 'single'))(
        'spawns every vehicle of $id before any maneuver, paused',
        (preset) => {
            const fixture = createLaneChangeFixture('straight', preset.id);
            expect(fixture.vehicleIds).toEqual(
                preset.vehicles.map((vehicle) => vehicle.id),
            );
            expect(fixture.simulation.getVehicles()).toHaveLength(
                preset.vehicles.length,
            );
            expect(fixture.startsPaused).toBe(true);
            expect(fixture.framing).not.toBeNull();
            for (const vehicle of fixture.simulation.getVehicles()) {
                expect(vehicle.movementState).toBe('paused');
                expect(fixture.simulation.getLaneChange(vehicle.id)).toBeNull();
            }
            expect(fixture.simulation.getLaneChangeReservations()).toEqual([]);
            expect(preset.vehicles.map((v) => v.id)).toContain(
                preset.controlledVehicleId,
            );
        },
    );

    it('accepts a safe lane change in the safe-gap preset and completes it', () => {
        const fixture = createPresetFixture('safe-gap');
        expect(request(fixture, 'A')).toMatchObject({ success: true });
        expect(fixture.simulation.getLaneChangeReservations()).toHaveLength(1);
        runUntilIdle(fixture, 'A');
        expect(fixture.simulation.getLaneChangeRejection('A')).toBeNull();
        expect(laneIndex(fixture, 'A')).toBe(1);
    });

    it.each([
        ['occupied-target', 'unsafe-target-leader'],
        ['fast-follower', 'unsafe-target-follower'],
    ] as const)('rejects the %s request as %s', (presetId, reason) => {
        const fixture = createPresetFixture(presetId);
        expect(request(fixture, 'A')).toEqual({ success: false, reason });
        expect(fixture.simulation.getLaneChangeReservations()).toEqual([]);
        expect(laneIndex(fixture, 'A')).toBe(0);
    });

    it('accepts a lane change behind a slow leader with room', () => {
        const fixture = createPresetFixture('slow-leader');
        expect(request(fixture, 'A')).toMatchObject({ success: true });
        runUntilIdle(fixture, 'A');
        expect(laneIndex(fixture, 'A')).toBe(1);
    });

    it('rejects the gap-closes maneuver only after it was accepted', () => {
        const fixture = createPresetFixture('gap-closes');
        expect(request(fixture, 'A')).toMatchObject({ success: true });
        expect(fixture.simulation.getLaneChange('A')?.phase).toBe('signaling');
        expect(fixture.simulation.getLaneChangeRejection('A')).toBeNull();
        runUntilIdle(fixture, 'A');
        expect(fixture.simulation.getLaneChangeRejection('A')).toBe(
            'unsafe-target-follower',
        );
        expect(fixture.simulation.getLaneChangeReservations()).toEqual([]);
        expect(laneIndex(fixture, 'A')).toBe(0);
    });

    it('rejects the second of two competing requests', () => {
        const fixture = createPresetFixture('competing');
        expect(request(fixture, 'A')).toMatchObject({ success: true });
        expect(request(fixture, 'B')).toEqual({
            success: false,
            reason: 'lane-reserved',
        });
        expect(fixture.simulation.getLaneChangeReservations()).toHaveLength(1);
        runUntilIdle(fixture, 'A');
        expect(request(fixture, 'B')).toMatchObject({ success: true });
    });

    it('runs two non-conflicting maneuvers together', () => {
        const fixture = createPresetFixture('simultaneous');
        expect(request(fixture, 'A')).toMatchObject({ success: true });
        expect(request(fixture, 'B')).toMatchObject({ success: true });
        expect(fixture.simulation.getLaneChangeReservations()).toHaveLength(2);
        runUntilIdle(fixture, 'A');
        runUntilIdle(fixture, 'B');
        expect(laneIndex(fixture, 'A')).toBe(1);
        expect(laneIndex(fixture, 'B')).toBe(3);
    });

    it('evaluates requests against the frozen traffic without advancing time', () => {
        const fixture = createPresetFixture('safe-gap');
        const before = fixture.simulation.getVehicles();
        expect(canRequestFixtureLaneChange(fixture, 'left', 'A', true)).toBe(
            true,
        );
        expect(request(fixture, 'A').success).toBe(true);
        const after = fixture.simulation.getVehicles();
        expect(after.map((vehicle) => vehicle.position)).toEqual(
            before.map((vehicle) => vehicle.position),
        );
        for (const vehicle of after) {
            expect(vehicle.movementState).toBe('paused');
        }
        // Resuming restores the real speeds that the request was based on.
        fixture.simulation.resume();
        expect(fixture.simulation.getVehicle('A')?.speed).toBeGreaterThan(1);
    });

    it('restores the paused preset on reset and allows repeated requests', () => {
        const fixture = createPresetFixture('safe-gap');
        for (let repetition = 0; repetition < 2; repetition += 1) {
            expect(request(fixture, 'A')).toMatchObject({ success: true });
            runUntilIdle(fixture, 'A');
            expect(laneIndex(fixture, 'A')).toBe(1);
            resetLaneChangeFixture(fixture);
            expect(fixture.simulation.getVehicles()).toHaveLength(5);
            expect(laneIndex(fixture, 'A')).toBe(0);
            expect(fixture.simulation.getVehicle('A')?.movementState).toBe(
                'paused',
            );
            expect(fixture.simulation.getLaneChangeReservations()).toEqual([]);
        }
    });
});

function createPresetFixture(id: LaneChangeTrafficPresetId): LaneChangeFixture {
    return createLaneChangeFixture('straight', id);
}

function request(fixture: LaneChangeFixture, vehicleId: string) {
    return requestFixtureLaneChange(fixture, 'left', vehicleId, true);
}

function laneIndex(fixture: LaneChangeFixture, vehicleId: string): number {
    const lane = fixture.graph.lanes.find(
        (candidate) =>
            candidate.id === fixture.simulation.getVehicle(vehicleId)?.path?.id,
    );
    if (lane === undefined) throw new Error('The vehicle is not on a lane.');
    return lane.index;
}

/** Resumes the paused fixture and advances until the maneuver ends. */
function runUntilIdle(fixture: LaneChangeFixture, vehicleId: string): void {
    fixture.simulation.resume();
    for (let step = 0; step < 600; step += 1) {
        if (fixture.simulation.getLaneChange(vehicleId) === null) break;
        fixture.simulation.advance(1 / 60);
        expectNoOverlap(fixture);
    }
    expect(fixture.simulation.getLaneChange(vehicleId)).toBeNull();
    fixture.simulation.pause();
}

function expectNoOverlap(fixture: LaneChangeFixture): void {
    const vehicles = fixture.simulation.getVehicles();
    for (let first = 0; first < vehicles.length; first += 1) {
        for (let second = first + 1; second < vehicles.length; second += 1) {
            const firstFootprint = createVehicleFootprint(vehicles[first]);
            const secondFootprint = createVehicleFootprint(vehicles[second]);
            if (firstFootprint === null || secondFootprint === null) continue;
            expect(
                isVehicleFootprintOverlapping(firstFootprint, secondFootprint),
            ).toBe(false);
        }
    }
}
