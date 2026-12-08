import {
    DISTANCE_EPSILON,
    JUNCTION_STOP_LINE_DISTANCE,
} from '#/traffic/vehicles/vehicleSimulationConstants';
import type { LaneMovementType } from '#/traffic/lanes/laneGraph';
import type {
    TrafficSignalIndication,
    TrafficSignalInterval,
} from '#/traffic/signals/trafficSignalRuntime';
import type {
    TrafficSignalMovementPermissionKind,
    TrafficSignalRightOnRedPolicy,
} from '#/traffic/signals/trafficSignalProgram';

/**
 * Describes signal-level eligibility for a vehicle's junction entry.
 */
export type TrafficSignalAdmission =
    'permissive' | 'protected' | 'right-on-red' | 'stopped';

/**
 * Provides the policy and fixed-step stop state needed for a red admission.
 */
export interface TrafficSignalAdmissionContext {
    readonly controllerRightOnRedPolicy?: TrafficSignalRightOnRedPolicy;
    readonly hasCompletedStop: boolean;
    readonly interval: TrafficSignalInterval;
    readonly movement?: LaneMovementType;
    readonly movementRightOnRedPolicy?: TrafficSignalRightOnRedPolicy;
    readonly regionalRightOnRedPolicy: TrafficSignalRightOnRedPolicy;
}

/**
 * Applies the yellow dilemma-zone rule using the vehicle's safe stopping distance.
 */
export function resolveTrafficSignalAdmission(
    indication: TrafficSignalIndication,
    approachDistance: number,
    speed: number,
    comfortableBrakingDeceleration: number,
    stopLineDistance: number = JUNCTION_STOP_LINE_DISTANCE,
    permission: TrafficSignalMovementPermissionKind = 'protected',
    context?: TrafficSignalAdmissionContext,
): TrafficSignalAdmission {
    if (permission === 'prohibited') {
        return 'stopped';
    }
    if (indication === 'green') {
        return permission;
    }
    if (indication === 'red') {
        return isEligibleRightOnRed(context) ? 'right-on-red' : 'stopped';
    }

    const brakingDistance: number =
        (speed * speed) / (2 * comfortableBrakingDeceleration);
    const distanceToStopLine: number = Math.max(
        approachDistance - stopLineDistance,
        0,
    );
    return brakingDistance > distanceToStopLine + DISTANCE_EPSILON
        ? permission
        : 'stopped';
}

function isEligibleRightOnRed(
    context: TrafficSignalAdmissionContext | undefined,
): boolean {
    if (
        context === undefined ||
        context.interval === 'all-red' ||
        context.movement !== 'right' ||
        !context.hasCompletedStop
    ) {
        return false;
    }

    return isRightOnRedAllowed(
        context.regionalRightOnRedPolicy,
        context.controllerRightOnRedPolicy,
        context.movementRightOnRedPolicy,
    );
}

/**
 * Resolves the most specific right-on-red policy without changing green rights.
 */
export function isRightOnRedAllowed(
    regionalPolicy: TrafficSignalRightOnRedPolicy,
    controllerPolicy?: TrafficSignalRightOnRedPolicy,
    movementPolicy?: TrafficSignalRightOnRedPolicy,
): boolean {
    return (movementPolicy ?? controllerPolicy ?? regionalPolicy) === 'allowed';
}
