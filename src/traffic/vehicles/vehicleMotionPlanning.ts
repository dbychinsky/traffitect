import type { Vehicle, VehicleId } from '#/traffic/vehicles/vehicleModel';
import {
    DISTANCE_EPSILON,
    FLOW_BRAKING_DECELERATION,
    FLOW_GAP_RECOVERY_SHARE,
    JUNCTION_STOP_FRONT_GAP,
    MAX_FOLLOWING_GAP_VARIATION,
} from '#/traffic/vehicles/vehicleSimulationConstants';
import type {
    VehicleLeader,
    VehicleStepPlan,
} from '#/traffic/vehicles/vehicleSimulationRuntime';

/**
 * Returns a deterministic fraction derived from a vehicle identifier.
 */
export function getStableVehicleFraction(vehicleId: VehicleId): number {
    let hash: number = 0;

    for (const character of vehicleId) {
        hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
    }

    hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
    hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
    hash = (hash ^ (hash >>> 16)) >>> 0;
    return hash / 0xffffffff;
}

/**
 * Returns the following gap for a vehicle with deterministic variation.
 */
export function getPreferredFollowingGap(vehicle: Vehicle): number {
    return (
        vehicle.minimumFollowingGap +
        MAX_FOLLOWING_GAP_VARIATION * getStableVehicleFraction(vehicle.id)
    );
}

/**
 * Returns the centre clearance required to keep a stopped vehicle behind a
 * transverse control line.
 *
 * A line is not a leading vehicle, so the front stops just behind it instead
 * of keeping a following gap.
 */
export function getRequiredVehicleStopClearance(vehicle: Vehicle): number {
    return vehicle.length / 2 + JUNCTION_STOP_FRONT_GAP;
}

/**
 * Calculates a target speed from the available gap to a leader.
 */
export function calculateTargetSpeed(
    vehicle: Vehicle,
    leader: VehicleLeader | null,
): number {
    if (leader === null) {
        return vehicle.desiredSpeed;
    }

    const availableGap: number =
        leader.distance -
        (vehicle.length + leader.runtime.currentVehicle.length) / 2;
    const stoppingGap: number =
        availableGap - getPreferredFollowingGap(vehicle);

    if (stoppingGap <= 0) {
        return 0;
    }

    const safeSpeedSquared: number =
        leader.runtime.currentVehicle.speed ** 2 +
        2 * vehicle.comfortableBrakingDeceleration * stoppingGap;

    return Math.min(
        vehicle.desiredSpeed,
        Math.sqrt(Math.max(safeSpeedSquared, 0)),
        calculateFlowSpeed(
            vehicle.headwaySeconds,
            leader.runtime.currentVehicle.speed,
            stoppingGap,
        ),
    );
}

/**
 * Returns the speed at which a driver joins the flow behind a vehicle.
 *
 * A faster driver slows down early and then keeps the speed of the vehicle
 * ahead. Without this, it would brake late and speed up again all the time.
 */
function calculateFlowSpeed(
    headwaySeconds: number | undefined,
    leaderSpeed: number,
    gap: number,
): number {
    if (headwaySeconds === undefined) return Number.POSITIVE_INFINITY;

    const headway: number = leaderSpeed * headwaySeconds;
    if (gap < headway) {
        return (
            leaderSpeed * (1 - FLOW_GAP_RECOVERY_SHARE * (1 - gap / headway))
        );
    }

    return Math.sqrt(
        leaderSpeed ** 2 + 2 * FLOW_BRAKING_DECELERATION * (gap - headway),
    );
}

/**
 * Calculates a target speed for an approaching junction stop line.
 */
export function calculateJunctionTargetSpeed(
    vehicle: Vehicle,
    stopDistance: number | undefined,
): number {
    if (stopDistance === undefined) {
        return vehicle.desiredSpeed;
    }

    const brakingDistance: number = Math.max(
        stopDistance - getRequiredVehicleStopClearance(vehicle),
        0,
    );

    return Math.min(
        vehicle.desiredSpeed,
        Math.sqrt(
            Math.max(
                2 * vehicle.comfortableBrakingDeceleration * brakingDistance,
                0,
            ),
        ),
    );
}

/**
 * Applies acceleration and braking limits for one fixed simulation step.
 */
export function calculateNextSpeed(
    vehicle: Vehicle,
    targetSpeed: number,
    fixedStepSeconds: number,
): number {
    return targetSpeed >= vehicle.speed
        ? Math.min(
              targetSpeed,
              vehicle.speed + vehicle.maximumAcceleration * fixedStepSeconds,
          )
        : Math.max(
              targetSpeed,
              vehicle.speed -
                  vehicle.comfortableBrakingDeceleration * fixedStepSeconds,
          );
}

/**
 * Calculates distance travelled using the average speed for a fixed step.
 */
export function calculateTravelDistance(
    currentSpeed: number,
    nextSpeed: number,
    fixedStepSeconds: number,
): number {
    return Math.max(0, ((currentSpeed + nextSpeed) / 2) * fixedStepSeconds);
}

/**
 * Estimates travel time while the vehicle accelerates toward its desired speed.
 */
export function estimateVehicleTravelTimeSeconds(
    vehicle: Vehicle,
    distance: number,
): number {
    if (
        !Number.isFinite(distance) ||
        distance < 0 ||
        !Number.isFinite(vehicle.speed) ||
        vehicle.speed < 0 ||
        !Number.isFinite(vehicle.desiredSpeed) ||
        vehicle.desiredSpeed < 0 ||
        !Number.isFinite(vehicle.maximumAcceleration) ||
        vehicle.maximumAcceleration < 0
    ) {
        return Number.POSITIVE_INFINITY;
    }
    if (distance === 0) return 0;
    if (
        vehicle.speed >= vehicle.desiredSpeed ||
        vehicle.maximumAcceleration === 0
    ) {
        return vehicle.speed > 0
            ? distance / vehicle.speed
            : Number.POSITIVE_INFINITY;
    }

    const accelerationTime: number =
        (vehicle.desiredSpeed - vehicle.speed) / vehicle.maximumAcceleration;
    const accelerationDistance: number =
        vehicle.speed * accelerationTime +
        (vehicle.maximumAcceleration * accelerationTime ** 2) / 2;
    if (distance <= accelerationDistance) {
        return (
            (Math.sqrt(
                vehicle.speed ** 2 + 2 * vehicle.maximumAcceleration * distance,
            ) -
                vehicle.speed) /
            vehicle.maximumAcceleration
        );
    }
    return (
        accelerationTime +
        (distance - accelerationDistance) / vehicle.desiredSpeed
    );
}

/**
 * Limits a vehicle step so it does not exceed the available centre distance.
 */
export function limitVehicleStepToDistance(
    vehicle: Vehicle,
    requestedDistance: number,
    nextSpeed: number,
    availableDistance: number,
    fixedStepSeconds: number,
): VehicleStepPlan {
    if (requestedDistance <= availableDistance + DISTANCE_EPSILON) {
        return { nextSpeed, travelDistance: requestedDistance };
    }

    const maximumAverageSpeed: number = availableDistance / fixedStepSeconds;
    const limitedSpeed: number = Math.min(
        nextSpeed,
        Math.max(0, 2 * maximumAverageSpeed - vehicle.speed),
    );

    return {
        nextSpeed: limitedSpeed,
        travelDistance: Math.min(
            availableDistance,
            calculateTravelDistance(
                vehicle.speed,
                limitedSpeed,
                fixedStepSeconds,
            ),
        ),
    };
}

/**
 * Returns the required centre distance between two vehicles.
 */
export function getRequiredVehicleCenterDistance(
    follower: Vehicle,
    leader: Vehicle,
): number {
    return (
        (follower.length + leader.length) / 2 +
        getPreferredFollowingGap(follower)
    );
}
