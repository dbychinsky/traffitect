import { describe, expect, it } from 'vitest';
import { createLaneChangeFixture } from '#/scene/dev/laneChangeFixture';
import { previewVehicleAfterDistance } from '#/traffic/vehicles/vehicleCollisionPlanning';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';
import { sampleVehiclePath } from '#/traffic/vehicles/vehiclePath';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import type { VehicleRuntime } from '#/traffic/vehicles/vehicleSimulationRuntime';

const VEHICLE_ID = 'car';
const SPEED = 2;
const SIGNAL_LEAD_SECONDS = 0.5;
const LONGITUDINAL_DISTANCE = 6;

interface Session {
    readonly simulation: VehicleSimulation;
    readonly stepSeconds: number;
    readonly sourceLaneId: string;
    readonly targetLaneId: string;
    readonly runtime: VehicleRuntime;
}

interface PreviewedStep {
    readonly before: VehicleRuntime;
    readonly after: Vehicle;
    readonly preview: Vehicle;
}

describe('fixed-step lane change execution', () => {
    it('keeps the transition step on the source lane when the step does not divide the signal lead', () => {
        const session = createSession(0.3);
        expect(session.runtime.laneChange?.phase).toBe('signaling');

        const first = stepWithPreview(session);
        expectVehicleMatchesPreview(first);
        expect(session.runtime.laneChange?.phase).toBe('signaling');
        expect(session.runtime.laneChange?.signalRemainingSeconds).toBeCloseTo(
            0.2,
            6,
        );

        // Signal time elapses inside this step. It must still be planned and
        // executed entirely on the source lane.
        const transition = stepWithPreview(session);
        expectVehicleMatchesPreview(transition);
        expect(transition.after.path?.id).toBe(session.sourceLaneId);
        const maneuver = session.runtime.laneChange!;
        expect(maneuver.phase).toBe('executing');
        expect(maneuver.progress).toBe(0);
        expect(maneuver.signalRemainingSeconds).toBe(0);

        const entry = sampleVehiclePath(maneuver.metrics, 0);
        expect(entry.position.x).toBeCloseTo(transition.after.position!.x, 8);
        expect(entry.position.z).toBeCloseTo(transition.after.position!.z, 8);
        expect(entry.headingRadians).toBeCloseTo(
            transition.after.headingRadians,
            8,
        );
        expect(maneuver.sourceStartProgress).toBeCloseTo(
            transition.after.progress,
            8,
        );

        // Lateral movement begins on the next step and was previewed.
        const firstExecuting = stepWithPreview(session);
        expectVehicleMatchesPreview(firstExecuting);
        expect(session.runtime.laneChange!.progress).toBeGreaterThan(0);
    });

    it('rebuilds the trajectory from the final source-lane position and current speed', () => {
        const session = createSession(0.3);
        const requested = session.runtime.laneChange!;
        stepWithPreview(session);
        stepWithPreview(session);
        const maneuver = session.runtime.laneChange!;
        expect(maneuver.phase).toBe('executing');
        expect(maneuver.sourceStartProgress).toBeGreaterThan(
            requested.sourceStartProgress,
        );
        expect(maneuver.sourceStartProgress).toBeCloseTo(
            session.runtime.currentVehicle.progress,
            8,
        );
        expect(maneuver.sourceLaneId).toBe(session.sourceLaneId);
        expect(maneuver.targetLaneId).toBe(session.targetLaneId);
    });

    it.each([1 / 60, 0.07, 0.1, 0.25, 0.3, 0.45, 0.6])(
        'matches collision previews and stays continuous with a %f second step',
        (stepSeconds) => {
            const session = createSession(stepSeconds);
            let signalingSteps = 0;
            let executingSteps = 0;
            let previous: Vehicle = session.runtime.currentVehicle;
            let completedWithRemainder = false;

            for (let index = 0; index < 400; index += 1) {
                const beforeManeuver = session.runtime.laneChange;
                const phaseBefore = beforeManeuver?.phase ?? null;
                const lengthBefore =
                    beforeManeuver === null
                        ? 0
                        : beforeManeuver.metrics.length -
                          beforeManeuver.progress;
                const step = stepWithPreview(session);
                expectVehicleMatchesPreview(step);
                if (phaseBefore === 'signaling') signalingSteps += 1;
                if (phaseBefore === 'executing') executingSteps += 1;
                if (
                    phaseBefore === 'executing' &&
                    session.runtime.laneChange === null &&
                    lengthBefore < SPEED * stepSeconds - 1e-6
                ) {
                    completedWithRemainder = true;
                }

                expect(
                    Math.hypot(
                        step.after.position!.x - previous.position!.x,
                        step.after.position!.z - previous.position!.z,
                    ),
                ).toBeLessThanOrEqual(SPEED * stepSeconds + 1e-6);
                expect(
                    angleDifference(
                        step.after.headingRadians,
                        previous.headingRadians,
                    ),
                ).toBeLessThan(0.15 * (stepSeconds / 0.1) + 0.05);
                previous = step.after;
                if (
                    session.runtime.laneChange === null &&
                    phaseBefore === 'executing'
                ) {
                    break;
                }
            }

            expect(session.runtime.laneChange).toBeNull();
            expect(session.simulation.getLaneChangeRejection(VEHICLE_ID)).toBe(
                null,
            );
            expect(previous.path?.id).toBe(session.targetLaneId);
            expect(signalingSteps * stepSeconds).toBeGreaterThanOrEqual(
                SIGNAL_LEAD_SECONDS - 1e-9,
            );
            expect(signalingSteps * stepSeconds).toBeLessThan(
                SIGNAL_LEAD_SECONDS + stepSeconds + 1e-9,
            );
            expect(executingSteps * stepSeconds).toBeGreaterThan(1.5);
            expect(executingSteps * stepSeconds).toBeLessThan(
                2.4 + stepSeconds,
            );
            if (stepSeconds === 0.07 || stepSeconds === 0.25) {
                expect(completedWithRemainder).toBe(true);
            }
        },
    );

    it('completes exactly at the end of the trajectory', () => {
        const session = createSession(0.25);
        advanceUntilExecuting(session);
        const maneuver = session.runtime.laneChange!;
        const distance = SPEED * session.stepSeconds;
        maneuver.progress = maneuver.metrics.length - distance;

        const step = stepWithPreview(session);
        expectVehicleMatchesPreview(step);
        expect(session.runtime.laneChange).toBeNull();
        expect(step.after.path?.id).toBe(session.targetLaneId);
        expect(step.after.progress).toBeLessThan(1e-6);
        expect(step.after.speed).toBeCloseTo(SPEED, 6);
    });

    it('assigns the target path in the preview and execution when the distance equals the remaining distance', () => {
        const session = createSession(0.25);
        advanceUntilExecuting(session);
        const maneuver = session.runtime.laneChange!;
        const distance = SPEED * session.stepSeconds;
        // The step covers the remaining trajectory exactly, up to rounding.
        for (const offset of [0, 1e-9, -1e-9, 5e-7]) {
            maneuver.progress = maneuver.metrics.length - distance - offset;
            const preview = previewVehicleAfterDistance(
                session.runtime,
                distance,
                SPEED,
            );
            expect(preview.path?.id).toBe(session.targetLaneId);
            expect(preview.progress).toBeLessThan(1e-5);
        }
    });

    it('continues on the target lane with the unused travel distance', () => {
        const session = createSession(0.25);
        advanceUntilExecuting(session);
        const maneuver = session.runtime.laneChange!;
        const distance = SPEED * session.stepSeconds;
        maneuver.progress = maneuver.metrics.length - distance * 0.3;

        const step = stepWithPreview(session);
        expectVehicleMatchesPreview(step);
        expect(session.runtime.laneChange).toBeNull();
        expect(step.after.path?.id).toBe(session.targetLaneId);
        expect(step.after.progress).toBeCloseTo(distance * 0.7, 6);
    });

    it('keeps the vehicle on its source lane when signaling reaches the end of the lane', () => {
        const session = createSession(0.3);
        const lane = session.runtime.routePaths[0];
        // Leave less lane than one signaling step covers.
        session.runtime.currentVehicle = {
            ...session.runtime.currentVehicle,
            progress: lane.metrics.length - 0.01,
        };
        stepWithPreview(session);
        stepWithPreview(session);
        expect(session.runtime.laneChange).toBeNull();
        expect(session.simulation.getLaneChangeRejection(VEHICLE_ID)).not.toBe(
            null,
        );
    });

    it('rejects activation when the source lane is no longer current', () => {
        const session = createSession(0.3);
        stepWithPreview(session);
        const maneuver = session.runtime.laneChange!;
        Reflect.set(maneuver, 'sourceLaneId', 'another-lane');
        stepWithPreview(session);
        expect(session.runtime.laneChange).toBeNull();
        expect(session.simulation.getLaneChangeRejection(VEHICLE_ID)).toBe(
            'source-lane-changed',
        );
    });

    it('rejects activation when the target lane is no longer adjacent', () => {
        const session = createSession(0.3);
        stepWithPreview(session);
        const maneuver = session.runtime.laneChange!;
        Reflect.set(maneuver, 'targetLaneId', 'another-lane');
        stepWithPreview(session);
        expect(session.runtime.laneChange).toBeNull();
        expect(session.simulation.getLaneChangeRejection(VEHICLE_ID)).toBe(
            'target-lane-changed',
        );
    });

    it('cancels during signaling only and keeps the cancelled vehicle on its route', () => {
        const session = createSession(0.3);
        stepWithPreview(session);
        expect(session.simulation.cancelLaneChange(VEHICLE_ID)).toBe(true);
        const step = stepWithPreview(session);
        expectVehicleMatchesPreview(step);
        expect(session.runtime.laneChange).toBeNull();
        expect(step.after.path?.id).toBe(session.sourceLaneId);

        const second = createSession(0.3);
        advanceUntilExecuting(second);
        expect(second.simulation.cancelLaneChange(VEHICLE_ID)).toBe(false);
        expect(second.runtime.laneChange?.phase).toBe('executing');
    });

    it('does not advance signaling or execution while paused', () => {
        const session = createSession(0.3);
        stepWithPreview(session);
        session.simulation.pause();
        const paused = session.runtime.currentVehicle;
        const remaining = session.runtime.laneChange!.signalRemainingSeconds;
        session.simulation.advance(3);
        expect(session.runtime.currentVehicle).toEqual(paused);
        expect(session.runtime.laneChange?.signalRemainingSeconds).toBe(
            remaining,
        );
        session.simulation.resume();
        expectVehicleMatchesPreview(stepWithPreview(session));
        expect(session.runtime.laneChange?.phase).toBe('executing');
    });

    it('is deterministic across elapsed-time partitions', () => {
        const first = createSession(0.3);
        const second = createSession(0.3);
        first.simulation.advance(2.1);
        for (let index = 0; index < 7; index += 1) {
            second.simulation.advance(0.3);
        }
        expect(first.simulation.getVehicle(VEHICLE_ID)).toEqual(
            second.simulation.getVehicle(VEHICLE_ID),
        );
        expect(first.simulation.getLaneChange(VEHICLE_ID)).toEqual(
            second.simulation.getLaneChange(VEHICLE_ID),
        );
    });

    describe('route protection', () => {
        it('defers automatic detours while the trajectory is executing', () => {
            const control = createSession(0.3, false);
            expect(forceDetour(control)).toBe(true);

            const session = createSession(0.3);
            advanceUntilExecuting(session);
            const route = session.runtime.route;
            const routePaths = session.runtime.routePaths;
            const maneuver = session.runtime.laneChange;
            expect(forceDetour(session)).toBe(false);
            expect(session.runtime.route).toBe(route);
            expect(session.runtime.routePaths).toBe(routePaths);
            expect(session.runtime.laneChange).toBe(maneuver);
            expect(session.simulation.getRerouteCount()).toBe(0);
            expect(session.simulation.getLaneChangeRejection(VEHICLE_ID)).toBe(
                null,
            );

            const step = stepWithPreview(session);
            expectVehicleMatchesPreview(step);
            expect(session.runtime.laneChange?.progress).toBeGreaterThan(0);
        });

        it('cancels a signaling maneuver when a detour replaces its route', () => {
            const session = createSession(0.3);
            expect(session.runtime.laneChange?.phase).toBe('signaling');
            expect(forceDetour(session)).toBe(true);
            expect(session.runtime.laneChange).toBeNull();
            expect(session.simulation.getLaneChangeRejection(VEHICLE_ID)).toBe(
                'route-changed',
            );
            expect(
                session.simulation.getVehicleSignals().get(VEHICLE_ID)
                    ?.turnSignal,
            ).not.toBe('left');
            expectVehicleMatchesPreview(stepWithPreview(session));
        });
    });
});

function createSession(
    stepSeconds: number,
    requestManeuver: boolean = true,
): Session {
    const fixture = createLaneChangeFixture('straight');
    const simulation = new VehicleSimulation(fixture.graph, null, {
        experimentalLaneChangeLayout: fixture.layout,
        experimentalLaneChangeMarkings: fixture.markingSnapshot,
        fixedStepSeconds: stepSeconds,
        speed: SPEED,
    });
    expect(
        simulation.spawn(VEHICLE_ID, fixture.route, 0, SPEED, SPEED),
    ).not.toBeNull();
    const vehicles = Reflect.get(simulation, 'vehicles') as Map<
        string,
        VehicleRuntime
    >;
    const runtime = vehicles.get(VEHICLE_ID)!;
    const sourceLaneId = runtime.routePaths[0].step.id;
    if (requestManeuver) {
        expect(
            simulation.requestLaneChange(
                VEHICLE_ID,
                'left',
                LONGITUDINAL_DISTANCE,
            ),
        ).toEqual({ success: true });
    }
    return {
        simulation,
        stepSeconds,
        sourceLaneId,
        targetLaneId: requestManeuver
            ? simulation.getLaneChange(VEHICLE_ID)!.targetLaneId
            : '',
        runtime,
    };
}

/**
 * Advances one fixed step and predicts it with the collision-planning preview.
 */
function stepWithPreview(session: Session): PreviewedStep {
    const runtime = session.runtime;
    const before: VehicleRuntime = {
        ...runtime,
        laneChange:
            runtime.laneChange === null ? null : { ...runtime.laneChange },
    };
    const speed = runtime.currentVehicle.speed;
    session.simulation.advance(session.stepSeconds);
    const after = runtime.currentVehicle;
    expect(after.speed).toBeCloseTo(speed, 6);
    return {
        before,
        after,
        preview: previewVehicleAfterDistance(
            before,
            speed * session.stepSeconds,
            after.speed,
        ),
    };
}

function expectVehicleMatchesPreview(step: PreviewedStep): void {
    expect(step.after.position!.x).toBeCloseTo(step.preview.position!.x, 6);
    expect(step.after.position!.z).toBeCloseTo(step.preview.position!.z, 6);
    expect(
        angleDifference(step.after.headingRadians, step.preview.headingRadians),
    ).toBeLessThan(1e-6);
    expect(step.after.progress).toBeCloseTo(step.preview.progress, 6);
    expect(step.after.path?.id).toBe(step.preview.path?.id);
}

function advanceUntilExecuting(session: Session): void {
    for (let index = 0; index < 20; index += 1) {
        if (session.runtime.laneChange?.phase === 'executing') return;
        stepWithPreview(session);
    }
    throw new Error('The maneuver never started executing.');
}

function forceDetour(session: Session): boolean {
    const before = session.simulation.getRerouteCount();
    const method = Reflect.get(session.simulation, 'tryRerouteWaitingVehicle');
    (method as (runtime: VehicleRuntime) => void).call(
        session.simulation,
        session.runtime,
    );
    return session.simulation.getRerouteCount() > before;
}

function angleDifference(first: number, second: number): number {
    return Math.abs(
        Math.atan2(Math.sin(first - second), Math.cos(first - second)),
    );
}
