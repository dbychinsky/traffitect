import type { LaneUseControlSignType } from '#/roads/laneUseControlSigns';

/**
 * Contains the shared visual scale and world-space bounds of roadside signs.
 */
export const TRAFFIC_SIGN_DIMENSIONS = Object.freeze({
    scale: 0.4,
    clearance: 0.06,
    stopYieldFaceRadius: 0.27,
    stopYieldPoleRadius: 0.025,
    pedestrianFaceRadius: 0.3,
    pedestrianPlateWidth: 0.42,
    laneUseR37FaceWidth: 0.94,
    laneUseR37FaceHeight: 1.15,
    laneUseR38FaceHeight: 0.74,
    laneUseR38TwoLaneWidth: 0.9,
    laneUseR38ThreeLaneWidth: 1.3,
});

/**
 * Returns a conservative horizontal clearance radius for a sign assembly.
 */
export function getLaneUseSignClearanceRadius(
    type: LaneUseControlSignType,
    laneCount: number,
): number {
    const width: number =
        type === 'r3-8'
            ? laneCount === 2
                ? TRAFFIC_SIGN_DIMENSIONS.laneUseR38TwoLaneWidth
                : TRAFFIC_SIGN_DIMENSIONS.laneUseR38ThreeLaneWidth
            : TRAFFIC_SIGN_DIMENSIONS.laneUseR37FaceWidth;
    const height: number =
        type === 'r3-8'
            ? TRAFFIC_SIGN_DIMENSIONS.laneUseR38FaceHeight
            : TRAFFIC_SIGN_DIMENSIONS.laneUseR37FaceHeight;

    return (
        Math.hypot(width / 2, height / 2) * TRAFFIC_SIGN_DIMENSIONS.scale +
        TRAFFIC_SIGN_DIMENSIONS.clearance
    );
}

/**
 * Returns a conservative horizontal clearance radius for a STOP or YIELD sign.
 */
export function getStopYieldSignClearanceRadius(): number {
    return (
        Math.max(
            TRAFFIC_SIGN_DIMENSIONS.stopYieldFaceRadius,
            TRAFFIC_SIGN_DIMENSIONS.stopYieldPoleRadius,
        ) *
            TRAFFIC_SIGN_DIMENSIONS.scale +
        TRAFFIC_SIGN_DIMENSIONS.clearance
    );
}

/**
 * Returns a conservative horizontal clearance radius for a pedestrian sign.
 */
export function getPedestrianSignClearanceRadius(): number {
    return (
        Math.max(
            TRAFFIC_SIGN_DIMENSIONS.pedestrianFaceRadius,
            TRAFFIC_SIGN_DIMENSIONS.pedestrianPlateWidth / 2,
        ) *
            TRAFFIC_SIGN_DIMENSIONS.scale +
        TRAFFIC_SIGN_DIMENSIONS.clearance
    );
}
