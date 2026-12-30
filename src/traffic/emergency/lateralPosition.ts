import type { RoadPoint } from '#/roads/model';

/**
 * Describes how far a vehicle drives beside the centre of its lane.
 *
 * Only an emergency vehicle and the vehicles that make room for it leave the
 * centre. The right side is positive.
 */
export interface LateralPosition {
    readonly offset: number;
    /** Sideways movement for every unit of travel. */
    readonly slope: number;
}

/** Describes how sharply a driver steers to another lateral position. */
export interface LateralSteering {
    readonly maximumSlope: number;
    /** Change of the slope for every unit of travel. */
    readonly slopeRate: number;
}

const APPROACH_RATE: number = 1.6;
const POSITION_TOLERANCE: number = 0.001;
const CENTER: LateralPosition = { offset: 0, slope: 0 };

/**
 * Moves a vehicle toward an offset while it travels a distance.
 *
 * Returns null when it drives in the centre of its lane again. A standing
 * vehicle cannot move sideways.
 */
export function advanceLateralPosition(
    current: LateralPosition | undefined,
    targetOffset: number,
    distance: number,
    { maximumSlope, slopeRate }: LateralSteering,
): LateralPosition | null {
    const { offset, slope }: LateralPosition = current ?? CENTER;
    const missing: number = targetOffset - offset;
    if (
        Math.abs(missing) < POSITION_TOLERANCE &&
        Math.abs(slope) < POSITION_TOLERANCE * 10
    ) {
        return targetOffset === 0 ? null : { offset: targetOffset, slope: 0 };
    }

    const desiredSlope: number = clamp(missing * APPROACH_RATE, maximumSlope);
    const nextSlope: number =
        slope + clamp(desiredSlope - slope, slopeRate * distance);

    return {
        offset: offset + ((slope + nextSlope) / 2) * distance,
        slope: nextSlope,
    };
}

/** Returns the pose beside the centre of a lane. */
export function applyLateralPosition(
    pose: { readonly headingRadians: number; readonly position: RoadPoint },
    { offset, slope }: LateralPosition,
): { readonly headingRadians: number; readonly position: RoadPoint } {
    const { headingRadians, position } = pose;

    return {
        headingRadians: headingRadians + Math.atan(slope),
        position: {
            x: position.x - Math.sin(headingRadians) * offset,
            z: position.z + Math.cos(headingRadians) * offset,
        },
    };
}

function clamp(value: number, limit: number): number {
    return Math.min(limit, Math.max(-limit, value));
}
