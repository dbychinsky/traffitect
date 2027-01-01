import type { ParkingPose } from '#/scenery/parking';
import {
    addApproach,
    sampleParkingPath,
    type ParkingPath,
} from '#/traffic/parking/parkingPath';

/**
 * Describes a running movement of a vehicle beside the road.
 */
export interface ParkingMotion {
    readonly path: ParkingPath;
    readonly seconds: number;
    /** Speeds at both ends of a motion that does not stop there. */
    readonly speeds?: { readonly end: number; readonly start: number };
    readonly startedAt: number;
}

/** Speed at which a car leaves the lane and moves on private ground. */
export const YARD_SPEED: number = 0.9;
/** The motion eases in or out, so its average is lower than its top speed. */
const EASING_SHARE: number = 1.5;

export function createParkingMotion(
    path: ParkingPath,
    startedAt: number,
    speed: number = YARD_SPEED,
): ParkingMotion {
    return {
        path,
        seconds: (path.length * EASING_SHARE) / speed,
        startedAt,
    };
}

/** A vehicle drives faster where it still follows the road. */
const APPROACH_SPEED: number = 2 * YARD_SPEED;

/**
 * Creates the motion of a vehicle that leaves the road, and returns how long it
 * follows the road before its turn.
 */
export function createArrivalMotion(
    path: ParkingPath,
    approach: readonly ParkingPose[],
    startedAt: number,
): { readonly approachSeconds: number; readonly motion: ParkingMotion } {
    if (approach.length === 0) {
        return {
            approachSeconds: 0,
            motion: createParkingMotion(path, startedAt),
        };
    }
    const complete: ParkingPath = addApproach(path, approach, 'start');
    const speed: number = Math.min(
        APPROACH_SPEED,
        (YARD_SPEED * complete.length) / path.length,
    );

    return {
        approachSeconds: (complete.length - path.length) / speed,
        motion: createParkingMotion(complete, startedAt, speed),
    };
}

/** Creates a motion with a steady change of speed and no stop at its end. */
export function createFlowingMotion(
    path: ParkingPath,
    startedAt: number,
    speeds: { readonly end: number; readonly start: number },
): ParkingMotion {
    return {
        path,
        seconds: (path.length * 2) / (speeds.start + speeds.end),
        speeds,
        startedAt,
    };
}

/** Returns how far a leaving vehicle has come, and its speed. */
export function getParkingMotionProgress(
    { path, seconds, startedAt }: ParkingMotion,
    now: number,
): { readonly share: number; readonly speed: number } {
    const time: number = Math.min(1, Math.max(0, (now - startedAt) / seconds));

    return {
        share: time * time * (3 - 2 * time),
        speed: (6 * time * (1 - time) * path.length) / seconds,
    };
}

export function isParkingMotionFinished(
    motion: ParkingMotion | null,
    now: number,
): boolean {
    return motion === null || now >= motion.startedAt + motion.seconds;
}

/** Returns the pose of a vehicle that arrives at a space or leaves it. */
export function getParkingMotionPose(
    { path, seconds, speeds, startedAt }: ParkingMotion,
    now: number,
    isArriving: boolean,
): ParkingPose {
    const time: number =
        seconds === 0
            ? 1
            : Math.min(1, Math.max(0, (now - startedAt) / seconds));
    if (speeds !== undefined) {
        const { end, start } = speeds;
        const distance: number = start * time + ((end - start) * time ** 2) / 2;

        return sampleParkingPath(path, (distance * 2) / (start + end));
    }
    // An arriving car keeps its speed at first and stops gently.
    const share: number = isArriving
        ? 1 - (1 - time) ** EASING_SHARE
        : time * time * (3 - 2 * time);

    return sampleParkingPath(path, share);
}
