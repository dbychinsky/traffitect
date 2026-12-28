import { describe, expect, it } from 'vitest';
import { findSafePhysicalStepPlan } from '#/traffic/vehicles/vehicleCollisionPlanning';
import type { VehicleRoute } from '#/traffic/vehicles/vehicleModel';
import type { VehicleRoutePath } from '#/traffic/vehicles/routePaths';
import { createVehiclePathMetrics } from '#/traffic/vehicles/vehiclePath';
import {
    createVehicleRuntime,
    type VehicleDynamics,
    type VehicleRuntime,
} from '#/traffic/vehicles/vehicleSimulationRuntime';

const DYNAMICS: VehicleDynamics = {
    comfortableBrakingDeceleration: 3.5,
    desiredSpeed: 2,
    length: 0.7,
    maximumAcceleration: 1.2,
    minimumFollowingGap: 0.2,
    normalDesiredSpeed: 2,
    reactionDelaySeconds: 0,
    width: 0.3,
};

describe('physical collision planning for lane changes', () => {
    it('checks the executing trajectory instead of the source lane', () => {
        const source = createPath('source', 0);
        const target = createPath('target', 1);
        const changing = createRuntime('changing', source);
        const blocker = createRuntime('blocker', target, 2);
        const metrics = createVehiclePathMetrics([
            { x: 0, z: 0 },
            { x: 1, z: 0.5 },
            { x: 2, z: 1 },
        ]);
        if (metrics === null) throw new Error('Expected maneuver geometry.');
        changing.laneChange = {
            continuation: { steps: [{ id: 'target', kind: 'lane' }] },
            continuationPaths: [target],
            direction: 'left',
            metrics,
            phase: 'executing',
            progress: 0,
            signalRemainingSeconds: 0,
            sourceDistance: 2,
            sourceLaneId: 'source',
            sourceStartProgress: 0,
            targetLaneId: 'target',
        };
        const result = findSafePhysicalStepPlan(
            changing,
            { nextSpeed: 2, travelDistance: metrics.length },
            [changing, blocker],
            new Map(),
            1,
        );

        expect(result.blockerIds.has('blocker')).toBe(true);
        expect(result.plan.travelDistance).toBeLessThan(metrics.length);
    });

    it('checks the target continuation when a step finishes the maneuver', () => {
        const source = createPath('source', 0);
        const target = createPath('target', 1);
        const changing = createRuntime('changing', source);
        const blocker = createRuntime('blocker', target, 4);
        const maneuverMetrics = createVehiclePathMetrics([
            { x: 0, z: 0 },
            { x: 2, z: 1 },
        ]);
        const continuationMetrics = createVehiclePathMetrics([
            { x: 2, z: 1 },
            { x: 10, z: 1 },
        ]);
        if (maneuverMetrics === null || continuationMetrics === null) {
            throw new Error('Expected maneuver and continuation geometry.');
        }
        changing.laneChange = {
            continuation: { steps: [{ id: 'target', kind: 'lane' }] },
            continuationPaths: [{ ...target, metrics: continuationMetrics }],
            direction: 'left',
            metrics: maneuverMetrics,
            phase: 'executing',
            progress: 0,
            signalRemainingSeconds: 0,
            sourceDistance: 2,
            sourceLaneId: 'source',
            sourceStartProgress: 0,
            targetLaneId: 'target',
        };
        const result = findSafePhysicalStepPlan(
            changing,
            { nextSpeed: 2, travelDistance: maneuverMetrics.length + 2 },
            [changing, blocker],
            new Map(),
            2,
        );

        expect(result.blockerIds.has('blocker')).toBe(true);
        expect(result.plan.travelDistance).toBeLessThan(
            maneuverMetrics.length + 2,
        );
    });
});

function createPath(id: string, z: number): VehicleRoutePath {
    const metrics = createVehiclePathMetrics([
        { x: 0, z },
        { x: 10, z },
    ]);
    if (metrics === null) throw new Error('Expected lane geometry.');
    return { metrics, step: { id, kind: 'lane' } };
}

function createRuntime(
    id: string,
    path: VehicleRoutePath,
    distance: number = 0,
): VehicleRuntime {
    const route: VehicleRoute = { steps: [{ id: path.step.id, kind: 'lane' }] };
    return createVehicleRuntime(
        id,
        route,
        [path],
        DYNAMICS,
        distance,
        0,
        'hatchback',
    );
}
