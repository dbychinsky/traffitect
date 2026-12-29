import type { RoadPoint } from '#/roads/model';
import type {
    ParkingPlace,
    ParkingPose,
    ParkingSpace,
} from '#/scenery/parking';

/**
 * Describes the movement of a vehicle between a lane and a parking space.
 */
export interface ParkingPath {
    readonly length: number;
    readonly poses: readonly ParkingPose[];
    /** Distance from the start of the path to each pose. */
    readonly poseDistances: readonly number[];
}

/** Length of the turn between the aisle of a lot and a space. */
const AISLE_TURN_DISTANCE: number = 0.6;
const HANDLE_SHARE: number = 0.45;
const LEG_STEP_COUNT: number = 12;

/**
 * Creates the way from a lane into a space. The vehicle parks forward.
 */
export function createArrivalPath(
    lanePose: ParkingPose,
    place: ParkingPlace,
    { aisle, pose }: ParkingSpace,
): ParkingPath {
    return createPath(
        aisle === null
            ? createLeg(lanePose, pose)
            : [
                  ...createLeg(lanePose, place.entrance),
                  ...createLeg(
                      place.entrance,
                      movePose(aisle, -AISLE_TURN_DISTANCE),
                  ),
                  ...createLeg(movePose(aisle, -AISLE_TURN_DISTANCE), pose),
              ],
    );
}

/**
 * Creates the way out of a space of a lot to its entrance.
 *
 * The vehicle backs into the aisle and continues forward. Returns null for a
 * space directly beside the road.
 */
export function createLotExitPath(
    place: ParkingPlace,
    { aisle, pose }: ParkingSpace,
): ParkingPath | null {
    if (aisle === null) return null;

    const outward: ParkingPose = movePose(
        turnAround(aisle),
        -AISLE_TURN_DISTANCE,
    );

    return createPath([
        ...createLeg(outward, pose).reverse(),
        ...createLeg(outward, turnAround(place.entrance)),
    ]);
}

/**
 * Creates the last part of a departure, which ends on the lane.
 *
 * A vehicle backs out of a driveway and drives forward out of a lot.
 */
export function createDeparturePath(
    lanePose: ParkingPose,
    place: ParkingPlace,
    { aisle, pose }: ParkingSpace,
): ParkingPath {
    return createPath(
        aisle === null
            ? createLeg(lanePose, pose).reverse()
            : createLeg(turnAround(place.entrance), lanePose),
    );
}

/**
 * Returns the position after a share of the path, from zero to one.
 */
export function sampleParkingPath(
    { length, poseDistances, poses }: ParkingPath,
    share: number,
): ParkingPose {
    const distance: number = Math.min(1, Math.max(0, share)) * length;
    const next: number = poseDistances.findIndex((end) => end >= distance);
    if (next <= 0) return poses[next === 0 ? 0 : poses.length - 1];

    const start: ParkingPose = poses[next - 1];
    const end: ParkingPose = poses[next];
    const span: number = poseDistances[next] - poseDistances[next - 1];
    const progress: number =
        span === 0 ? 1 : (distance - poseDistances[next - 1]) / span;
    const turn: number = end.headingRadians - start.headingRadians;

    return {
        headingRadians:
            start.headingRadians +
            Math.atan2(Math.sin(turn), Math.cos(turn)) * progress,
        position: interpolate(start.position, end.position, progress),
    };
}

/** Creates a smooth forward curve between two poses. */
function createLeg(start: ParkingPose, end: ParkingPose): ParkingPose[] {
    const handle: number =
        Math.hypot(
            end.position.x - start.position.x,
            end.position.z - start.position.z,
        ) * HANDLE_SHARE;
    const controls: readonly RoadPoint[] = [
        start.position,
        movePose(start, handle).position,
        movePose(end, -handle).position,
        end.position,
    ];

    return Array.from({ length: LEG_STEP_COUNT + 1 }, (_, step) => {
        if (step === 0) return start;
        if (step === LEG_STEP_COUNT) return end;

        const progress: number = step / LEG_STEP_COUNT;
        const [a, b, c] = [0, 1, 2].map((index) =>
            interpolate(controls[index], controls[index + 1], progress),
        );
        const before: RoadPoint = interpolate(a, b, progress);
        const after: RoadPoint = interpolate(b, c, progress);

        return {
            headingRadians: Math.atan2(after.z - before.z, after.x - before.x),
            position: interpolate(before, after, progress),
        };
    });
}

function createPath(poses: readonly ParkingPose[]): ParkingPath {
    const poseDistances: number[] = [0];
    for (let index: number = 1; index < poses.length; index += 1) {
        const { position } = poses[index];
        const previous: RoadPoint = poses[index - 1].position;
        poseDistances.push(
            poseDistances[index - 1] +
                Math.hypot(position.x - previous.x, position.z - previous.z),
        );
    }

    return { length: poseDistances[poses.length - 1], poseDistances, poses };
}

function movePose(pose: ParkingPose, distance: number): ParkingPose {
    const { headingRadians, position } = pose;

    return {
        headingRadians,
        position: {
            x: position.x + Math.cos(headingRadians) * distance,
            z: position.z + Math.sin(headingRadians) * distance,
        },
    };
}

function turnAround({ headingRadians, position }: ParkingPose): ParkingPose {
    return { headingRadians: headingRadians + Math.PI, position };
}

function interpolate(
    start: RoadPoint,
    end: RoadPoint,
    progress: number,
): RoadPoint {
    return {
        x: start.x + (end.x - start.x) * progress,
        z: start.z + (end.z - start.z) * progress,
    };
}
