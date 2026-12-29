import type { LaneUseControlSignType } from '#/roads/laneUseControlSigns';
import type { SpeedLimitSignSize } from '#/roads/speedLimitSigns';

/**
 * Contains the shared visual scale and world-space bounds of roadside signs.
 */
export const TRAFFIC_SIGN_DIMENSIONS = Object.freeze({
    scale: 0.3,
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
 * Width and height of each R2-1 size in the units of a sign model.
 *
 * The MUTCD sizes are 24 x 30, 30 x 36, and 36 x 48 inches. The scale is that
 * of a 30-inch STOP sign.
 */
export const SPEED_LIMIT_SIGN_FACES: Readonly<
    Record<SpeedLimitSignSize, readonly [width: number, height: number]>
> = Object.freeze({
    freeway: Object.freeze([0.6, 0.8] as const),
    'multi-lane': Object.freeze([0.5, 0.6] as const),
    'single-lane': Object.freeze([0.4, 0.5] as const),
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
