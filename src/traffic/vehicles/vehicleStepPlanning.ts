import { isPassingBesideLane } from '#/traffic/emergency/emergencyDrive';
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
    getLaneChangeFollowingTargetSpeed,
    limitLaneChangeFollowingStep,
    type LaneChangeFollowingContext,
} from '#/traffic/vehicles/laneChangeFollowing';
import type {
    IndexedVehicle,
    VehiclePathIndex,
} from '#/traffic/vehicles/vehiclePathIndex';
import { FLOW_BRAKING_DECELERATION } from '#/traffic/vehicles/vehicleSimulationConstants';
import {
    getPathDesiredSpeed,
    type VehicleLeader,
    type VehicleRuntime,
    type VehicleStepPlan,
} from '#/traffic/vehicles/vehicleSimulationRuntime';

/** Drivers brake gently before they turn off the road. */
const ARRIVAL_BRAKING_SHARE: number = 0.4;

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
    pathIndex: VehiclePathIndex,
    fixedStepSeconds: number,
    plans: Map<VehicleId, VehicleStepPlan>,
    visitingVehicleIds: Set<VehicleId>,
    junctionStopDistances: ReadonlyMap<VehicleId, number>,
    laneChangeContext: LaneChangeFollowingContext | null = null,
): VehicleStepPlan {
    const vehicleId: VehicleId = runtime.currentVehicle.id;
    const existingPlan: VehicleStepPlan | undefined = plans.get(vehicleId);

    if (existingPlan !== undefined) {
        return existingPlan;
    }

    if (visitingVehicleIds.has(vehicleId)) {
        return { nextSpeed: 0, travelDistance: 0 };
    }

    if (runtime.departureHoldSeconds > 0) {
        const heldPlan: VehicleStepPlan = { nextSpeed: 0, travelDistance: 0 };
        plans.set(vehicleId, heldPlan);
        return heldPlan;
    }

    visitingVehicleIds.add(vehicleId);

    const leader: VehicleLeader | null = findLeader(
        runtime,
        pathIndex,
        laneChangeContext !== null &&
            (laneChangeContext.occupanciesByVehicle.has(vehicleId) ||
                laneChangeContext.invalidVehicleIds.has(vehicleId)),
    );
    const targetSpeed: number =
        leader !== null && runtime.reactionDelayRemainingSeconds > 0
            ? runtime.currentVehicle.speed
            : calculateTargetSpeed(runtime.currentVehicle, leader);
    const junctionStopDistance: number | undefined =
        junctionStopDistances.get(vehicleId);
    const junctionTargetSpeed: number = calculateJunctionTargetSpeed(
        runtime.currentVehicle,
        junctionStopDistance,
    );
    const holdDistance: number = getArrivalHoldDistance(runtime);
    const arrivalTargetSpeed: number = Math.min(
        calculateArrivalTargetSpeed(runtime),
        Math.sqrt(
            2 * runtime.dynamics.comfortableBrakingDeceleration * holdDistance,
        ),
    );
    const limitTargetSpeed: number = calculateLimitTargetSpeed(runtime);
    const emergencySpeedLimit: number = runtime.emergencySpeedLimit ?? Infinity;
    const plannedTargetSpeed: number =
        laneChangeContext === null
            ? Math.min(
                  emergencySpeedLimit,
                  targetSpeed,
                  junctionTargetSpeed,
                  arrivalTargetSpeed,
                  limitTargetSpeed,
              )
            : Math.min(
                  emergencySpeedLimit,
                  targetSpeed,
                  junctionTargetSpeed,
                  arrivalTargetSpeed,
                  limitTargetSpeed,
                  getLaneChangeFollowingTargetSpeed(runtime, laneChangeContext),
              );
    const nextSpeed: number = calculateNextSpeed(
        runtime.currentVehicle,
        plannedTargetSpeed,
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
        pathIndex,
        plans,
        visitingVehicleIds,
        junctionStopDistances,
        laneChangeContext,
    );
    const laneFollowingPlan: VehicleStepPlan =
        laneChangeContext === null
            ? followingPlan
            : limitLaneChangeFollowingStep(
                  runtime,
                  followingPlan,
                  laneChangeContext,
                  fixedStepSeconds,
              );
    const stopDistance: number = Math.min(
        junctionStopDistance ?? Infinity,
        holdDistance,
    );
    const plan: VehicleStepPlan =
        stopDistance === Infinity
            ? laneFollowingPlan
            : limitVehicleStepToDistance(
                  runtime.currentVehicle,
                  laneFollowingPlan.travelDistance,
                  laneFollowingPlan.nextSpeed,
                  stopDistance,
                  fixedStepSeconds,
              );

    visitingVehicleIds.delete(vehicleId);
    plans.set(vehicleId, plan);
    return plan;
}

/** A held vehicle stops here, so that it does not complete its route. */
const ARRIVAL_HOLD_DISTANCE: number = 0.02;

/** Returns the distance to the place at which a held vehicle stops. */
function getArrivalHoldDistance(runtime: VehicleRuntime): number {
    return isWaitingForArrival(runtime)
        ? Math.max(
              0,
              getRemainingRouteDistance(runtime) - ARRIVAL_HOLD_DISTANCE,
          )
        : Infinity;
}

/**
 * Returns whether a vehicle stops at the end of its route. An ambulance on a
 * call drives to the scene and not to a parking space.
 */
export function isWaitingForArrival({
    emergency,
    isArrivalHeld,
}: VehicleRuntime): boolean {
    return (
        isArrivalHeld === true &&
        (emergency === undefined ||
            emergency.phase === 'returning' ||
            emergency.phase === 'patrolling')
    );
}

/** Returns the distance to the end of the route. */
export function getRemainingRouteDistance({
    currentVehicle,
    routePaths,
    routeStepIndex,
}: VehicleRuntime): number {
    return routePaths
        .slice(routeStepIndex)
        .reduce(
            (total, { metrics }) => total + metrics.length,
            -currentVehicle.progress,
        );
}

/**
 * Returns the speed that lets a vehicle turn off the road at its destination.
 */
function calculateArrivalTargetSpeed(runtime: VehicleRuntime): number {
    const { arrivalSpeed, comfortableBrakingDeceleration } = runtime.dynamics;
    const { desiredSpeed } = runtime.currentVehicle;
    if (arrivalSpeed === undefined) return Infinity;

    const deceleration: number =
        comfortableBrakingDeceleration * ARRIVAL_BRAKING_SHARE;
    const brakingDistance: number =
        desiredSpeed ** 2 / (2 * Math.max(deceleration, Number.EPSILON));
    let remaining: number = -runtime.currentVehicle.progress;
    for (
        let index: number = runtime.routeStepIndex;
        index < runtime.routePaths.length && remaining < brakingDistance;
        index += 1
    ) {
        remaining += runtime.routePaths[index].metrics.length;
    }

    return Math.sqrt(
        arrivalSpeed ** 2 + 2 * deceleration * Math.max(remaining, 0),
    );
}

/**
 * Returns the speed that lets a vehicle reach slower roads and turns ahead at
 * their speed.
 */
export function calculateLimitTargetSpeed(runtime: VehicleRuntime): number {
    const { currentVehicle, dynamics, routePaths, routeStepIndex } = runtime;
    if (dynamics.aggression === undefined) return Infinity;

    const brakingDistance: number =
        currentVehicle.desiredSpeed ** 2 / (2 * FLOW_BRAKING_DECELERATION);
    let distance: number =
        routePaths[routeStepIndex].metrics.length - currentVehicle.progress;
    let targetSpeed: number = Infinity;
    for (
        let index: number = routeStepIndex + 1;
        index < routePaths.length && distance < brakingDistance;
        index += 1
    ) {
        targetSpeed = Math.min(
            targetSpeed,
            Math.sqrt(
                getPathDesiredSpeed(dynamics, routePaths[index]) ** 2 +
                    2 * FLOW_BRAKING_DECELERATION * Math.max(distance, 0),
            ),
        );
        distance += routePaths[index].metrics.length;
    }

    return targetSpeed;
}

/**
 * Finds the nearest active vehicle ahead on a shared route.
 */
export function findLeader(
    follower: VehicleRuntime,
    pathIndex: VehiclePathIndex,
    excludeLaneChangePairs: boolean = false,
): VehicleLeader | null {
    let closest: IndexedVehicle | null = null;
    let closestDistance: number = Infinity;

    // Only a vehicle on the remaining route can be ahead.
    for (
        let index: number = follower.routeStepIndex;
        index < follower.routePaths.length;
        index += 1
    ) {
        for (const candidate of pathIndex.getVehicles(
            follower.routePaths[index].step,
        )) {
            const { runtime } = candidate;
            if (
                runtime.currentVehicle.id === follower.currentVehicle.id ||
                runtime.currentVehicle.id === follower.passedEmergencyId ||
                isPassingBesideLane(runtime) ||
                (excludeLaneChangePairs &&
                    sharesExecutingLaneChange(follower, runtime))
            ) {
                continue;
            }

            const distance: number | null = getDistanceToVehicleAhead(
                follower,
                runtime,
            );
            if (
                distance !== null &&
                (distance < closestDistance ||
                    (distance === closestDistance &&
                        closest !== null &&
                        isEarlier(candidate, closest, excludeLaneChangePairs)))
            ) {
                closest = candidate;
                closestDistance = distance;
            }
        }
    }

    return closest === null
        ? null
        : { distance: closestDistance, runtime: closest.runtime };
}

/** Breaks a tie between two vehicles at the same distance. */
function isEarlier(
    first: IndexedVehicle,
    second: IndexedVehicle,
    isSortedById: boolean,
): boolean {
    return isSortedById
        ? first.runtime.currentVehicle.id.localeCompare(
              second.runtime.currentVehicle.id,
          ) < 0
        : first.order < second.order;
}

function sharesExecutingLaneChange(
    first: VehicleRuntime,
    second: VehicleRuntime,
): boolean {
    if (
        first.laneChange?.phase !== 'executing' &&
        second.laneChange?.phase !== 'executing'
    )
        return false;
    const firstLanes: readonly string[] =
        first.laneChange?.phase === 'executing'
            ? [first.laneChange.sourceLaneId, first.laneChange.targetLaneId]
            : first.currentVehicle.path?.kind === 'lane'
              ? [first.currentVehicle.path.id]
              : [];
    const secondLanes: readonly string[] =
        second.laneChange?.phase === 'executing'
            ? [second.laneChange.sourceLaneId, second.laneChange.targetLaneId]
            : second.currentVehicle.path?.kind === 'lane'
              ? [second.currentVehicle.path.id]
              : [];
    return firstLanes.some((laneId) => secondLanes.includes(laneId));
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
    pathIndex: VehiclePathIndex,
    plans: Map<VehicleId, VehicleStepPlan>,
    visitingVehicleIds: Set<VehicleId>,
    junctionStopDistances: ReadonlyMap<VehicleId, number>,
    laneChangeContext: LaneChangeFollowingContext | null,
): VehicleStepPlan {
    if (leader === null) {
        return { nextSpeed, travelDistance: requestedDistance };
    }

    const leaderPlan: VehicleStepPlan =
        leader.runtime.currentVehicle.movementState === 'running'
            ? calculateVehicleStepPlan(
                  leader.runtime,
                  pathIndex,
                  fixedStepSeconds,
                  plans,
                  visitingVehicleIds,
                  junctionStopDistances,
                  laneChangeContext,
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
