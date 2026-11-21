import type { Vehicle, VehicleId } from '#/traffic/vehicles/vehicleModel';
import {
    calculateJunctionTargetSpeed,
    calculateNextSpeed,
    calculateTargetSpeed,
    calculateTravelDistance,
    getRequiredVehicleCenterDistance,
    getStableVehicleFraction,
    limitVehicleStepToDistance,
} from '#/traffic/vehicles/vehicleMotionPlanning';
import { getDistanceToVehicleAhead } from '#/traffic/vehicles/vehicleRouteProgress';
import {
    type VehicleLeader,
    type VehicleRuntime,
    type VehicleStepPlan,
} from '#/traffic/vehicles/vehicleSimulationRuntime';

/**
 * Returns the deterministic reaction delay assigned to a vehicle.
 */
export function calculateReactionDelay(
    vehicleId: VehicleId,
    minimumDelaySeconds: number,
    maximumDelaySeconds: number,
): number {
    const normalizedHash: number = getStableVehicleFraction(vehicleId);
    return (
        minimumDelaySeconds +
        (maximumDelaySeconds - minimumDelaySeconds) * normalizedHash
    );
}

/**
 * Creates a fixed-step plan for one vehicle and its following chain.
 */
export function calculateVehicleStepPlan(
    runtime: VehicleRuntime,
    vehicles: ReadonlyMap<VehicleId, VehicleRuntime>,
    fixedStepSeconds: number,
    plans: Map<VehicleId, VehicleStepPlan>,
    visitingVehicleIds: Set<VehicleId>,
    junctionStopDistances: ReadonlyMap<VehicleId, number>,
): VehicleStepPlan {
    const vehicleId: VehicleId = runtime.currentVehicle.id;
    const existingPlan: VehicleStepPlan | undefined = plans.get(vehicleId);

    if (existingPlan !== undefined) {
        return existingPlan;
    }

    if (visitingVehicleIds.has(vehicleId)) {
        return { nextSpeed: 0, travelDistance: 0 };
    }

    visitingVehicleIds.add(vehicleId);

    const leader: VehicleLeader | null = findLeader(runtime, vehicles);
    const targetSpeed: number =
        leader !== null && runtime.reactionDelayRemainingSeconds > 0
            ? runtime.currentVehicle.speed
            : calculateTargetSpeed(runtime.currentVehicle, leader);
    const junctionTargetSpeed: number = calculateJunctionTargetSpeed(
        runtime.currentVehicle,
        junctionStopDistances.get(vehicleId),
    );
    const nextSpeed: number = calculateNextSpeed(
        runtime.currentVehicle,
        Math.min(targetSpeed, junctionTargetSpeed),
        fixedStepSeconds,
    );
    const requestedDistance: number = calculateTravelDistance(
        runtime.currentVehicle.speed,
        nextSpeed,
        fixedStepSeconds,
    );
    const followingPlan: VehicleStepPlan = createSafeStepPlan(
        runtime,
        leader,
        requestedDistance,
        nextSpeed,
        fixedStepSeconds,
        vehicles,
        plans,
        visitingVehicleIds,
        junctionStopDistances,
    );
    const junctionStopDistance: number | undefined =
        junctionStopDistances.get(vehicleId);
    const plan: VehicleStepPlan =
        junctionStopDistance === undefined
            ? followingPlan
            : limitVehicleStepToDistance(
                  runtime.currentVehicle,
                  followingPlan.travelDistance,
                  followingPlan.nextSpeed,
                  junctionStopDistance,
                  fixedStepSeconds,
              );

    visitingVehicleIds.delete(vehicleId);
    plans.set(vehicleId, plan);
    return plan;
}

/**
 * Finds the nearest active vehicle ahead on a shared route.
 */
export function findLeader(
    follower: VehicleRuntime,
    vehicles: ReadonlyMap<VehicleId, VehicleRuntime>,
): VehicleLeader | null {
    let closestLeader: VehicleLeader | null = null;

    for (const candidate of vehicles.values()) {
        if (
            candidate.currentVehicle.id === follower.currentVehicle.id ||
            candidate.currentVehicle.movementState === 'unavailable' ||
            candidate.currentVehicle.movementState === 'completed'
        ) {
            continue;
        }

        const distance: number | null = getDistanceToVehicleAhead(
            follower,
            candidate,
        );

        if (
            distance === null ||
            (closestLeader !== null && distance >= closestLeader.distance)
        ) {
            continue;
        }

        closestLeader = { distance, runtime: candidate };
    }

    return closestLeader;
}

/**
 * Interpolates a runtime state for rendering between fixed steps.
 */
export function interpolateVehicle(
    runtime: VehicleRuntime,
    interpolationProgress: number,
): Vehicle {
    const currentVehicle: Vehicle = runtime.currentVehicle;
    const previousVehicle: Vehicle = runtime.previousVehicle;

    if (
        currentVehicle.position === null ||
        previousVehicle.position === null ||
        currentVehicle.movementState !== 'running'
    ) {
        return currentVehicle;
    }

    return Object.freeze({
        ...currentVehicle,
        headingRadians: interpolateHeading(
            previousVehicle.headingRadians,
            currentVehicle.headingRadians,
            interpolationProgress,
        ),
        position: Object.freeze({
            x:
                previousVehicle.position.x +
                (currentVehicle.position.x - previousVehicle.position.x) *
                    interpolationProgress,
            z:
                previousVehicle.position.z +
                (currentVehicle.position.z - previousVehicle.position.z) *
                    interpolationProgress,
        }),
    });
}

function createSafeStepPlan(
    runtime: VehicleRuntime,
    leader: VehicleLeader | null,
    requestedDistance: number,
    nextSpeed: number,
    fixedStepSeconds: number,
    vehicles: ReadonlyMap<VehicleId, VehicleRuntime>,
    plans: Map<VehicleId, VehicleStepPlan>,
    visitingVehicleIds: Set<VehicleId>,
    junctionStopDistances: ReadonlyMap<VehicleId, number>,
): VehicleStepPlan {
    if (leader === null) {
        return { nextSpeed, travelDistance: requestedDistance };
    }

    const leaderPlan: VehicleStepPlan =
        leader.runtime.currentVehicle.movementState === 'running'
            ? calculateVehicleStepPlan(
                  leader.runtime,
                  vehicles,
                  fixedStepSeconds,
                  plans,
                  visitingVehicleIds,
                  junctionStopDistances,
              )
            : { nextSpeed: 0, travelDistance: 0 };
    const availableDistance: number = Math.max(
        leader.distance +
            leaderPlan.travelDistance -
            getRequiredVehicleCenterDistance(
                runtime.currentVehicle,
                leader.runtime.currentVehicle,
            ),
        0,
    );

    return limitVehicleStepToDistance(
        runtime.currentVehicle,
        requestedDistance,
        nextSpeed,
        availableDistance,
        fixedStepSeconds,
    );
}

function interpolateHeading(
    previousHeading: number,
    currentHeading: number,
    progress: number,
): number {
    const difference: number = Math.atan2(
        Math.sin(currentHeading - previousHeading),
        Math.cos(currentHeading - previousHeading),
    );

    return previousHeading + difference * progress;
}
