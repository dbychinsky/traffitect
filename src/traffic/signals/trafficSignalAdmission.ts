import {
    DISTANCE_EPSILON,
    JUNCTION_STOP_LINE_DISTANCE,
} from '#/traffic/vehicles/vehicleSimulationConstants';
import type { TrafficSignalIndication } from '#/traffic/signals/trafficSignalRuntime';
import type { TrafficSignalMovementPermissionKind } from '#/traffic/signals/trafficSignalProgram';

export type TrafficSignalAdmission = 'permitted' | 'stopped';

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
    if (permission !== 'protected') {
        return 'stopped';
    }
    if (indication === 'red') {
        return 'stopped';
    }
    if (indication === 'green') {
        return 'permitted';
    }

    const brakingDistance: number =
        (speed * speed) / (2 * comfortableBrakingDeceleration);
    const distanceToStopLine: number = Math.max(
        approachDistance - stopLineDistance,
        0,
    );
    return brakingDistance > distanceToStopLine + DISTANCE_EPSILON
        ? 'permitted'
        : 'stopped';
}
