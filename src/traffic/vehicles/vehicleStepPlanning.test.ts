import { describe, expect, it } from 'vitest';
import {
    calculateReactionDelay,
    calculateVehicleStepPlan,
} from '#/traffic/vehicles/vehicleStepPlanning';
import { createVehiclePathIndex } from '#/traffic/vehicles/vehiclePathIndex';
import {
    createVehicleRuntime,
    type VehicleDynamics,
    type VehicleStepPlan,
} from '#/traffic/vehicles/vehicleSimulationRuntime';

const DYNAMICS: VehicleDynamics = {
    comfortableBrakingDeceleration: 4,
    desiredSpeed: 2,
    length: 0.7,
    maximumAcceleration: 2,
    minimumFollowingGap: 0.25,
    normalDesiredSpeed: 2,
    reactionDelaySeconds: 0.2,
    width: 0.31,
};

describe('vehicle step planning', () => {
    it('assigns a stable reaction delay within the requested range', () => {
        const firstDelay: number = calculateReactionDelay(
            'vehicle-1',
            0.1,
            0.4,
        );
        const secondDelay: number = calculateReactionDelay(
            'vehicle-1',
            0.1,
            0.4,
        );

        expect(firstDelay).toBe(secondDelay);
        expect(firstDelay).toBeGreaterThanOrEqual(0.1);
        expect(firstDelay).toBeLessThanOrEqual(0.4);
    });

    it('does not mutate reaction state while creating a plan', () => {
        const runtime = createVehicleRuntime(
            'vehicle-1',
            undefined,
            [],
            DYNAMICS,
            0,
            0,
            'hatchback',
        );
        runtime.reactionDelayRemainingSeconds = 0.15;
        const plans: Map<string, VehicleStepPlan> = new Map();

        calculateVehicleStepPlan(
            runtime,
            createVehiclePathIndex(
                new Map([[runtime.currentVehicle.id, runtime]]),
            ),
            0.02,
            plans,
            new Set(),
            new Map(),
        );

        expect(runtime.reactionDelayRemainingSeconds).toBe(0.15);
    });
});
