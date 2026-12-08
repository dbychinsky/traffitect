import {
    DISTANCE_EPSILON,
    JUNCTION_STOP_LINE_DISTANCE,
} from '#/traffic/vehicles/vehicleSimulationConstants';
import type { TrafficSignalIndication } from '#/traffic/signals/trafficSignalRuntime';
import type { TrafficSignalMovementPermissionKind } from '#/traffic/signals/trafficSignalProgram';

/**
 * Describes signal-level eligibility for a vehicle's junction entry.
 */
export type TrafficSignalAdmission = 'permissive' | 'protected' | 'stopped';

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
): TrafficSignalAdmission {
    if (permission === 'prohibited' || indication === 'red') {
        return 'stopped';
    }
    if (indication === 'green') {
        return permission;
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
