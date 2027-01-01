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
/** The front of the longest vehicle stays off the road while it waits. */
const EXIT_STOP_DISTANCE: number = 0.55;
/** Way from the entrance to the turn into the lane of the doors. */
const ENTRANCE_TURN_DISTANCE: number = 1.3;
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
    if (aisle === null) return createPath(createLeg(lanePose, pose));

    const entrance: ParkingPose = moveRight(place.entrance, place.laneOffset);
    const turn: ParkingPose = getSpaceTurn(place, aisle);
    const stops: readonly ParkingPose[] = [
        entrance,
        ...(place.arrivalWaypoints ?? []),
        turn,
        pose,
    ];

    return createPath([
        ...createLeg(lanePose, stops[0]),
        ...stops
            .slice(1)
            .flatMap((stop, index) => createLeg(stops[index], stop)),
    ]);
}

/**
 * Creates the way from a lane to the doors of a building beside the aisle. The
 * waypoint is the start of the lane that leads to them.
 */
export function createUnloadingPath(
    lanePose: ParkingPose,
    place: ParkingPlace,
    { doors, waypoint }: UnloadingWay,
): ParkingPath {
    const turn: ParkingPose = getEntranceTurn(place);

    return createPath([
        ...createLeg(lanePose, moveRight(place.entrance, place.laneOffset)),
        ...createLeg(moveRight(place.entrance, place.laneOffset), turn),
        ...createLeg(turn, waypoint),
        ...createLeg(waypoint, doors),
    ]);
}

/** Creates the way from the doors back into the aisle and to a space. */
export function createUnloadedPath(
    place: ParkingPlace,
    { aisle, pose }: ParkingSpace,
    { doors, waypoint }: UnloadingWay,
): ParkingPath | null {
    if (aisle === null) return null;

    const entranceTurn: ParkingPose = getEntranceTurn(place);
    const turn: ParkingPose = getSpaceTurn(place, aisle);

    return createPath([
        ...createLeg(waypoint, doors).reverse(),
        ...createLeg(entranceTurn, waypoint).reverse(),
        ...createLeg(entranceTurn, turn),
        ...createLeg(turn, pose),
    ]);
}

/** Describes the lane that leads to the doors of a building. */
export interface UnloadingWay {
    readonly doors: ParkingPose;
    readonly waypoint: ParkingPose;
}

/** Returns the place in the aisle from which a vehicle turns to the doors. */
function getEntranceTurn({ entrance, laneOffset }: ParkingPlace): ParkingPose {
    return moveRight(movePose(entrance, ENTRANCE_TURN_DISTANCE), laneOffset);
}

/** Returns the place in the aisle from which a vehicle turns into a space. */
function getSpaceTurn(place: ParkingPlace, aisle: ParkingPose): ParkingPose {
    return moveRight(movePose(aisle, -AISLE_TURN_DISTANCE), place.laneOffset);
}

/**
 * Creates the way out of a space of a lot to its entrance.
 *
 * The vehicle backs into the aisle and continues forward. Returns null for a
 * space directly beside the road. Waypoints lead to an exit away from the
 * aisle.
 */
export function createLotExitPath(
    place: ParkingPlace,
    { aisle, pose }: ParkingSpace,
    waypoints: readonly ParkingPose[] = [],
): ParkingPath | null {
    if (aisle === null) return null;

    const outward: ParkingPose = moveRight(
        movePose(
            turnAround(aisle),
            -(place.reverseDistance ?? AISLE_TURN_DISTANCE),
        ),
        place.laneOffset,
    );

    const stops: readonly ParkingPose[] = [
        ...waypoints,
        ...(place.departureWaypoints ?? []),
        getExitPose(place),
    ];

    return createPath([
        ...createLeg(outward, pose).reverse(),
        ...stops.flatMap((stop, index) =>
            createLeg(index === 0 ? outward : stops[index - 1], stop),
        ),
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
            : createLeg(getExitPose(place), lanePose),
    );
}

/** Creates the way from a stop to a lane, also out of a space at an aisle. */
export function createStopExitPath(
    lanePose: ParkingPose,
    stop: ParkingPlace,
): ParkingPath {
    const [space] = stop.spaces;
    const toLane: ParkingPath = createDeparturePath(lanePose, stop, space);
    const toExit: ParkingPath | null = createLotExitPath(stop, space);

    // The share 0 keeps the whole first path.
    return toExit === null ? toLane : joinPaths(toExit, 0, toLane);
}

/** Adds the way between a lane and the turn at an entrance to a path. */
export function addApproach(
    path: ParkingPath,
    approach: readonly ParkingPose[],
    endpoint: 'end' | 'start',
): ParkingPath {
    if (approach.length === 0) return path;

    return createPath(
        endpoint === 'start'
            ? [...approach, ...path.poses]
            : [...path.poses, ...approach],
    );
}

/** Continues one path with another one, from a share of the first path. */
export function joinPaths(
    first: ParkingPath,
    share: number,
    second: ParkingPath,
): ParkingPath {
    const distance: number = share * first.length;

    return createPath([
        sampleParkingPath(first, share),
        ...first.poses.filter(
            (_, index) => first.poseDistances[index] > distance,
        ),
        ...second.poses,
    ]);
}

/**
 * Creates a turn in three moves on a two-lane road: forward to the left,
 * back, and forward into the opposite lane.
 */
export function createTurnAroundPath(
    start: ParkingPose,
    end: ParkingPose,
): ParkingPath {
    const { headingRadians, position } = start;
    const forward: RoadPoint = {
        x: Math.cos(headingRadians),
        z: Math.sin(headingRadians),
    };
    const place = (ahead: number, left: number, turn: number): ParkingPose => ({
        headingRadians: headingRadians - turn,
        position: {
            x: position.x + forward.x * ahead + forward.z * left,
            z: position.z + forward.z * ahead - forward.x * left,
        },
    });
    const across: ParkingPose = place(0.62, 0.36, (Math.PI * 65) / 180);
    const back: ParkingPose = place(0.62, 0.16, (Math.PI * 115) / 180);

    return createPath([
        ...createLeg(start, across),
        ...createLeg(back, across).reverse(),
        ...createLeg(back, end),
    ]);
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

/** Returns the place at which a vehicle waits for a gap on the road. */
function getExitPose({ entrance, laneOffset }: ParkingPlace): ParkingPose {
    return moveRight(
        movePose(turnAround(entrance), -EXIT_STOP_DISTANCE),
        laneOffset,
    );
}

function moveRight(pose: ParkingPose, distance: number): ParkingPose {
    const { headingRadians, position } = pose;

    return {
        headingRadians,
        position: {
            x: position.x - Math.sin(headingRadians) * distance,
            z: position.z + Math.cos(headingRadians) * distance,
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
