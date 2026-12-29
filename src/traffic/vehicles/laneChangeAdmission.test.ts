import { describe, expect, it } from 'vitest';
import { distanceToPathPoint } from '#/roads/markings/roadMarkingResolution';
import { createLaneChangeFixture } from '#/scene/dev/laneChangeFixture';
import type { Lane } from '#/traffic/lanes/laneGraph';
import {
    evaluateLaneChangeAdmission,
    type LaneChangeAdmissionRequest,
} from '#/traffic/vehicles/laneChangeAdmission';
import type { VehicleRoute } from '#/traffic/vehicles/vehicleModel';
import {
    createPathSection,
    createVehiclePathMetrics,
    sampleVehiclePath,
} from '#/traffic/vehicles/vehiclePath';
import type { VehicleRoutePath } from '#/traffic/vehicles/routePaths';
import {
    createVehicleRuntime,
    type VehicleDynamics,
    type VehicleRuntime,
} from '#/traffic/vehicles/vehicleSimulationRuntime';

describe('lane change gap acceptance', () => {
    it('accepts an empty target lane and sufficient front and rear gaps', () => {
        const request = createRequest();
        expect(evaluateLaneChangeAdmission(request)).toEqual({ success: true });
        expect(
            evaluateLaneChangeAdmission({
                ...request,
                vehicles: [
                    runtimeOnLane(request.target, 'leader', 30, 1),
                    runtimeOnLane(request.target, 'follower', 0, 1),
                ],
            }),
        ).toEqual({ success: true });
    });

    it('admits a stationary vehicle when acceleration and source gaps are safe', () => {
        const request = createRequest();
        request.vehicle.currentVehicle = {
            ...request.vehicle.currentVehicle,
            speed: 0,
        };
        request.vehicle.previousVehicle = request.vehicle.currentVehicle;

        expect(
            evaluateLaneChangeAdmission({
                ...request,
                vehicles: [
                    runtimeOnLane(request.source, 'stopped-leader', 30, 0),
                ],
            }),
        ).toEqual({ success: true });
        expect(
            evaluateLaneChangeAdmission({
                ...request,
                vehicles: [
                    runtimeOnLane(request.source, 'close-leader', 12, 0),
                ],
            }),
        ).toEqual({ success: false, reason: 'unsafe-source-leader' });
    });

    it('lets a driver in the flow leave the lane close behind its leader', () => {
        const request = createDriverRequest(1);

        // The generic check expects the leader to brake and needs more space.
        expect(
            evaluateLaneChangeAdmission({
                ...createRequest(),
                vehicles: [runtimeOnLane(request.source, 'leader', 11.5, 1)],
            }).success,
        ).toBe(false);
        expect(
            evaluateLaneChangeAdmission({
                ...request,
                vehicles: [runtimeOnLane(request.source, 'leader', 11.5, 1)],
            }),
        ).toEqual({ success: true });
        expect(
            evaluateLaneChangeAdmission({
                ...request,
                vehicles: [runtimeOnLane(request.source, 'leader', 11.5, 0)],
            }),
        ).toEqual({ success: false, reason: 'unsafe-source-leader' });
    });

    it('checks a driver who has almost stopped without endless steps', () => {
        const request = createDriverRequest(1e-9);

        expect(
            evaluateLaneChangeAdmission({
                ...request,
                vehicles: [runtimeOnLane(request.source, 'leader', 30, 0)],
            }),
        ).toEqual({ success: true });
    }, 1000);

    it.each([
        ['source leader', 'source', 11, 'unsafe-source-leader'],
        ['target leader', 'target', 11, 'unsafe-target-leader'],
        ['target follower', 'target', 9.5, 'unsafe-target-follower'],
    ] as const)(
        'rejects an insufficient %s gap',
        (_label, lane, distance, reason) => {
            const request = createRequest();
            expect(
                evaluateLaneChangeAdmission({
                    ...request,
                    vehicles: [
                        runtimeOnLane(request[lane], 'other', distance, 1),
                    ],
                }),
            ).toEqual({ success: false, reason });
        },
    );

    it('rejects a fast approaching follower despite an initially open gap', () => {
        const request = createRequest();
        expect(
            evaluateLaneChangeAdmission({
                ...request,
                vehicles: [runtimeOnLane(request.target, 'fast', 6, 3)],
            }),
        ).toEqual({ success: false, reason: 'unsafe-target-follower' });
    });

    it('ignores a vehicle that reaches the target lane long after the maneuver', () => {
        const request = createRequest();
        expect(
            evaluateLaneChangeAdmission({
                ...request,
                vehicles: [runtimeApproachingLane(request.target, 40, 2)],
            }),
        ).toEqual({ success: true });
    });

    it('rejects a vehicle that enters the target lane too close behind', () => {
        const request = createRequest('straight', 2);
        expect(
            evaluateLaneChangeAdmission({
                ...request,
                vehicles: [runtimeApproachingLane(request.target, 1, 3)],
            }),
        ).toEqual({ success: false, reason: 'unresolved-approaching-traffic' });
    });

    it('accounts for a follower that can accelerate into the gap', () => {
        const request = createRequest();
        const follower = runtimeOnLane(request.target, 'follower', 4, 1);
        expect(
            evaluateLaneChangeAdmission({ ...request, vehicles: [follower] }),
        ).toEqual({ success: true });

        follower.dynamics = { ...follower.dynamics, desiredSpeed: 4 };
        follower.currentVehicle = {
            ...follower.currentVehicle,
            desiredSpeed: 4,
        };
        expect(
            evaluateLaneChangeAdmission({ ...request, vehicles: [follower] }),
        ).toEqual({ success: false, reason: 'unsafe-target-follower' });
    });

    it('rejects a stationary target-lane leader when braking space is insufficient', () => {
        const request = createRequest();
        expect(
            evaluateLaneChangeAdmission({
                ...request,
                vehicles: [runtimeOnLane(request.target, 'stopped', 12, 0)],
            }),
        ).toEqual({ success: false, reason: 'unsafe-target-leader' });
    });

    it('rejects a slow target-lane leader when the gap will close', () => {
        const request = createRequest();
        expect(
            evaluateLaneChangeAdmission({
                ...request,
                vehicles: [runtimeOnLane(request.target, 'slow', 12, 0.2)],
            }),
        ).toEqual({ success: false, reason: 'unsafe-target-leader' });
    });

    it('rejects a gap that closes between the request and the end of signaling', () => {
        const request = createRequest();
        const initial = runtimeOnLane(request.target, 'follower', 4, 2);
        const closing = runtimeOnLane(request.target, 'follower', 5, 2);
        expect(
            evaluateLaneChangeAdmission({ ...request, vehicles: [initial] }),
        ).toEqual({ success: true });
        expect(
            evaluateLaneChangeAdmission({
                ...createRequest('straight', 10.5),
                vehicles: [closing],
            }),
        ).toEqual({ success: false, reason: 'unsafe-target-follower' });
    });

    it('uses curved lane geometry and trimmed route offsets consistently', () => {
        const request = createRequest('curved');
        const full = runtimeOnLane(request.target, 'leader', 25, 1);
        const trimmed = runtimeOnLane(request.target, 'leader', 25, 1, 0.7, 8);
        expect(
            evaluateLaneChangeAdmission({ ...request, vehicles: [full] }),
        ).toEqual(
            evaluateLaneChangeAdmission({ ...request, vehicles: [trimmed] }),
        );
    });

    it('rejects a vehicle at the corresponding cross-section on a curve', () => {
        const request = createRequest('curved');
        const targetDistance: number = distanceToPathPoint(
            request.target.centerline,
            request.maneuver.points[0],
        );
        const other = runtimeOnLane(request.target, 'other', targetDistance, 1);
        expect(
            evaluateLaneChangeAdmission({ ...request, vehicles: [other] })
                .success,
        ).toBe(false);
    });

    it('uses both vehicle lengths and produces deterministic results', () => {
        const request = createRequest();
        const compact = runtimeOnLane(request.target, 'leader', 14, 1, 0.3);
        const long = runtimeOnLane(request.target, 'leader', 14, 1, 5);
        const compactRequest = { ...request, vehicles: [compact] };
        expect(evaluateLaneChangeAdmission(compactRequest)).toEqual({
            success: true,
        });
        expect(evaluateLaneChangeAdmission(compactRequest)).toEqual(
            evaluateLaneChangeAdmission(compactRequest),
        );
        expect(
            evaluateLaneChangeAdmission({ ...request, vehicles: [long] }),
        ).toEqual({ success: false, reason: 'unsafe-target-leader' });
    });

    it('selects the same rejection regardless of snapshot ordering', () => {
        const request = createRequest();
        const leader = runtimeOnLane(request.target, 'a-leader', 11, 1);
        const follower = runtimeOnLane(request.target, 'z-follower', 9, 1);
        expect(
            evaluateLaneChangeAdmission({
                ...request,
                vehicles: [leader, follower],
            }),
        ).toEqual(
            evaluateLaneChangeAdmission({
                ...request,
                vehicles: [follower, leader],
            }),
        );
    });
});

function createRequest(
    scenario: 'straight' | 'curved' = 'straight',
    startDistance: number = 10,
): LaneChangeAdmissionRequest {
    const fixture = createLaneChangeFixture(scenario);
    const segmentId: string = fixture.graph.lanes[0].segmentId;
    const lanes: Lane[] = fixture.graph.lanes
        .filter(
            (lane) =>
                lane.segmentId === segmentId && lane.direction === 'forward',
        )
        .sort((first, second) => first.index - second.index);
    const source: Lane = lanes[0];
    const target: Lane = lanes[1];
    const sourceMetrics = createVehiclePathMetrics(source.centerline);
    const targetMetrics = createVehiclePathMetrics(target.centerline);
    if (sourceMetrics === null || targetMetrics === null) {
        throw new Error('Expected fixture lanes.');
    }
    const maneuver = createVehiclePathMetrics([
        sampleVehiclePath(sourceMetrics, startDistance).position,
        sampleVehiclePath(targetMetrics, startDistance + 2).position,
    ]);
    if (maneuver === null) throw new Error('Expected maneuver.');
    return {
        source,
        target,
        maneuver,
        vehicle: runtimeOnLane(source, 'ego', startDistance, 1),
        vehicles: [],
    };
}

function createDriverRequest(speed: number): LaneChangeAdmissionRequest {
    const request = createRequest();

    return {
        ...request,
        vehicle: {
            ...request.vehicle,
            currentVehicle: { ...request.vehicle.currentVehicle, speed },
            dynamics: { ...request.vehicle.dynamics, aggression: 2 },
        },
    };
}

function runtimeApproachingLane(
    lane: Lane,
    distanceToLane: number,
    speed: number,
): VehicleRuntime {
    const onLane = runtimeOnLane(lane, 'approaching', 0, speed);
    const [entry, next] = lane.centerline;
    if (entry === undefined || next === undefined) {
        throw new Error('Expected lane geometry.');
    }
    const length: number = Math.hypot(next.x - entry.x, next.z - entry.z);
    const metrics = createVehiclePathMetrics([
        {
            x: entry.x - ((next.x - entry.x) / length) * distanceToLane,
            z: entry.z - ((next.z - entry.z) / length) * distanceToLane,
        },
        entry,
    ]);
    if (metrics === null) throw new Error('Expected approach geometry.');
    const approach: VehicleRoutePath = {
        metrics,
        step: { id: 'approach', kind: 'connection' },
    };
    return {
        ...onLane,
        currentVehicle: {
            ...onLane.currentVehicle,
            path: approach.step,
            position: metrics.points[0] ?? null,
            progress: 0,
        },
        routePaths: [approach, ...onLane.routePaths],
        routeStepIndex: 0,
    };
}

function runtimeOnLane(
    lane: Lane,
    id: string,
    distance: number,
    speed: number,
    length: number = 0.7,
    routeStart: number = 0,
): VehicleRuntime {
    const laneMetrics = createVehiclePathMetrics(lane.centerline);
    if (laneMetrics === null) throw new Error('Expected lane.');
    const section = createPathSection(
        lane.centerline,
        routeStart,
        laneMetrics.length,
    );
    const metrics = section === null ? null : createVehiclePathMetrics(section);
    if (metrics === null) throw new Error('Expected route section.');
    const path: VehicleRoutePath = {
        metrics,
        step: { id: lane.id, kind: 'lane' },
    };
    const route: VehicleRoute = {
        start: { laneId: lane.id, distance: routeStart },
        steps: [path.step],
    };
    const dynamics: VehicleDynamics = {
        comfortableBrakingDeceleration: 3.5,
        desiredSpeed: speed,
        length,
        maximumAcceleration: 1.2,
        minimumFollowingGap: 0.2,
        normalDesiredSpeed: speed,
        reactionDelaySeconds: 0,
        width: 0.31,
    };
    return createVehicleRuntime(
        id,
        route,
        [path],
        dynamics,
        distance - routeStart,
        speed,
        'hatchback',
    );
}
