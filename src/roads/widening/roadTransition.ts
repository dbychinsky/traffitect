import {
    getRoadProfileDescriptor,
    type RoadPoint,
    type RoadProfileDefinition,
} from '#/roads/model';
import type {
    EdgeTaper,
    PathRange,
    RoadPavementJunction,
    RoadTransition,
} from '#/roads/roadGeometryTypes';
import {
    calculateDistance,
    clampProgress,
    interpolateNumber,
    interpolatePoint,
} from '#/roads/roadNetworkPrimitives';
import { getTaperProgress } from '#/roads/widening/taperGeometry';

/*
 * A road changes its width in a taper. Each edge of the pavement has its own
 * taper, because one edge can open a lane while the other one ends a lane. The
 * asphalt, the sidewalks, the markings, and the ways of the vehicles all read
 * the same tapers.
 */

/** Length of a taper that opens a lane, for each unit of its shift. */
const OPENING_TAPER_RATE: number = 8;
const FAST_OPENING_TAPER_RATE: number = 15;
/** AASHTO uses 8:1 up to 30 mph and 15:1 from 50 mph. */
const SLOW_OPENING_SPEED: number = 30;
const FAST_OPENING_SPEED: number = 50;
/** MUTCD uses L = W * S^2 / 60 below this speed, and L = W * S from it. */
const LONG_MERGE_SPEED: number = 45;
/** A shorter taper looks like a step in the curb. */
const MINIMUM_TAPER_RATE: number = 5;
/** Length of each road where a one-way and a two-way road meet. */
const DIRECTION_CHANGE_LENGTH: number = 3;
/** Distance between two points of a transition. */
const TRANSITION_STEP: number = 0.2;
const MINIMUM_POINT_DISTANCE: number = 0.01;
const EPSILON: number = 0.000001;

/** Signed offsets of both pavement edges at every point of a path. */
export interface RoadEdgeOffsets {
    readonly left: readonly number[];
    readonly right: readonly number[];
}

/** Describes the space that two joined roads have for a transition. */
export interface TransitionSpace {
    /** Length of the corner between the two roads; zero on a straight road. */
    readonly cornerLength: number;
    /** Free length of each road beyond the corner. */
    readonly rooms: readonly [number, number];
    /** Higher speed limit of the two roads in miles per hour. */
    readonly speedLimit: number;
    /** Length of each road that a transition may use on its wide side. */
    readonly wideRooms: readonly [number, number];
}

/** Describes how far a transition reaches into the two joined roads. */
export interface PlannedTransition {
    readonly extents: readonly [number, number];
    /** Part of the extents where vehicles move sideways. */
    readonly laneExtents: readonly [number, number];
    /** Distances count from the point where the first road reaches the corner. */
    readonly transition: RoadTransition;
}

/** Returns the length of an opening taper for each unit of its shift. */
export function getOpeningTaperRate(speedLimit: number): number {
    return interpolateNumber(
        OPENING_TAPER_RATE,
        FAST_OPENING_TAPER_RATE,
        clampProgress(
            (speedLimit - SLOW_OPENING_SPEED) /
                (FAST_OPENING_SPEED - SLOW_OPENING_SPEED),
        ),
    );
}

/** Returns the length of a taper that ends a lane, for each unit of its shift. */
export function getMergeTaperRate(speedLimit: number): number {
    return Math.max(
        OPENING_TAPER_RATE,
        speedLimit < LONG_MERGE_SPEED ? speedLimit ** 2 / 60 : speedLimit,
    );
}

/**
 * Places the tapers of a join between two roads.
 *
 * The profiles are read in the direction from the first road to the second one.
 * A taper lies in the road that is narrower on its side, so the wide road keeps
 * its full width. It reaches into the wide road only when it would be too short
 * otherwise.
 */
export function planRoadTransition(
    profiles: readonly [RoadProfileDefinition, RoadProfileDefinition],
    space: TransitionSpace,
): PlannedTransition {
    const [first, second] = profiles.map(getRoadProfileDescriptor);
    const isOneWay: boolean =
        first.directionMode === 'one-way' && second.directionMode === 'one-way';
    const right: EdgeTaper = planTaper(
        second.rightBoundaryOffset - first.rightBoundaryOffset,
        true,
        space,
    );
    const left: EdgeTaper = planTaper(
        first.leftBoundaryOffset - second.leftBoundaryOffset,
        isOneWay,
        space,
    );
    const getExtents = (
        ranges: readonly PathRange[],
    ): readonly [number, number] => [
        Math.max(0, ...ranges.map(({ startDistance }) => -startDistance)),
        Math.max(
            0,
            ...ranges.map(
                ({ endDistance }) => endDistance - space.cornerLength,
            ),
        ),
    ];

    // Vehicles cross the middle of the pavement between a one-way and a two-way
    // road, also where both roads have the same width.
    const [firstCrossing, secondCrossing] = space.rooms.map((room) =>
        first.directionMode === second.directionMode
            ? 0
            : Math.max(0, Math.min(DIRECTION_CHANGE_LENGTH, room)),
    );
    const reach = ([firstExtent, secondExtent]: readonly [
        number,
        number,
    ]): readonly [number, number] => [
        Math.max(firstExtent, firstCrossing),
        Math.max(secondExtent, secondCrossing),
    ];

    return {
        extents: reach(getExtents([left, right])),
        laneExtents: reach(getExtents([left.movement, right.movement])),
        transition: { left, right },
    };
}

/** `growth` is the added width of one side; it is negative for a narrowing. */
function planTaper(
    growth: number,
    isTravelledForward: boolean,
    { cornerLength, rooms, speedLimit, wideRooms }: TransitionSpace,
): EdgeTaper {
    const width: number = Math.abs(growth);
    const isWidening: boolean = growth > 0;
    if (width <= EPSILON) {
        const range: PathRange = { endDistance: 0, startDistance: 0 };
        return { ...range, movement: range };
    }

    const narrow: 0 | 1 = isWidening ? 0 : 1;
    const wide: 0 | 1 = isWidening ? 1 : 0;
    const openingLength: number = width * getOpeningTaperRate(speedLimit);
    const desiredLength: number =
        isWidening === isTravelledForward
            ? openingLength
            : width * getMergeTaperRate(speedLimit);
    const room: number = Math.max(0, rooms[narrow]);
    const borrowed: number = Math.max(
        0,
        Math.min(
            width * OPENING_TAPER_RATE - room,
            cornerLength + Math.max(0, wideRooms[wide]),
        ),
    );
    const length: number = Math.min(desiredLength, room + borrowed);
    // The place where the wide road has its full width.
    const full: number = isWidening ? borrowed : cornerLength - borrowed;
    const createRange = (rangeLength: number): PathRange =>
        isWidening
            ? { endDistance: full, startDistance: full - rangeLength }
            : { endDistance: full + rangeLength, startDistance: full };

    return {
        ...createRange(length),
        movement: createRange(Math.min(length, openingLength)),
    };
}

/** Moves both tapers along their path. */
export function moveRoadTransition(
    { left, right }: RoadTransition,
    distance: number,
): RoadTransition {
    const moveRange = ({
        endDistance,
        startDistance,
    }: PathRange): PathRange => ({
        endDistance: endDistance + distance,
        startDistance: startDistance + distance,
    });
    const moveTaper = (taper: EdgeTaper): EdgeTaper => ({
        ...moveRange(taper),
        movement: moveRange(taper.movement),
    });

    return { left: moveTaper(left), right: moveTaper(right) };
}

/** Returns the edges of a road that keeps its width. */
export function getProfileEdgeOffsets(
    points: readonly RoadPoint[],
    profile: RoadProfileDefinition,
): RoadEdgeOffsets {
    const { leftBoundaryOffset, rightBoundaryOffset } =
        getRoadProfileDescriptor(profile);

    return {
        left: points.map(() => leftBoundaryOffset),
        right: points.map(() => rightBoundaryOffset),
    };
}

/** Returns the edges of the pavement that joins two roads. */
export function getJoinEdgeOffsets(
    points: readonly RoadPoint[],
    [startProfile, endProfile]: readonly [
        RoadProfileDefinition,
        RoadProfileDefinition,
    ],
    transition: RoadPavementJunction['transition'],
): RoadEdgeOffsets {
    const start = getRoadProfileDescriptor(startProfile);
    const end = getRoadProfileDescriptor(endProfile);

    return {
        left: getTaperedOffsets(
            points,
            start.leftBoundaryOffset,
            end.leftBoundaryOffset,
            transition?.left,
        ),
        right: getTaperedOffsets(
            points,
            start.rightBoundaryOffset,
            end.rightBoundaryOffset,
            transition?.right,
        ),
    };
}

/** Returns the offset of a line at every point of a path with a taper. */
export function getTaperedOffsets(
    points: readonly RoadPoint[],
    startOffset: number,
    endOffset: number,
    taper: PathRange | undefined,
): readonly number[] {
    let distance: number = 0;

    return points.map((point, index) => {
        if (index > 0) distance += calculateDistance(points[index - 1], point);

        return interpolateNumber(
            startOffset,
            endOffset,
            taper === undefined ? 0 : getTaperProgressAt(taper, distance),
        );
    });
}

/** Returns the finished part of a taper at a distance along its path. */
export function getTaperProgressAt(
    { endDistance, startDistance }: PathRange,
    distance: number,
): number {
    return endDistance - startDistance <= EPSILON
        ? Number(distance >= startDistance)
        : getTaperProgress(
              'reverse-curve',
              (distance - startDistance) / (endDistance - startDistance),
          );
}

/** Tests whether a join has too little space for a smooth change of its width. */
export function isTransitionTooShort({
    pathProfiles,
    transition,
}: Pick<RoadPavementJunction, 'pathProfiles' | 'transition'>): boolean {
    if (pathProfiles === null || transition == null) return false;
    const [start, end] = pathProfiles.map(getRoadProfileDescriptor);
    const isShort = (
        { endDistance, startDistance }: PathRange,
        shift: number,
    ): boolean =>
        endDistance - startDistance <
        Math.abs(shift) * MINIMUM_TAPER_RATE - EPSILON;

    return (
        isShort(
            transition.left,
            end.leftBoundaryOffset - start.leftBoundaryOffset,
        ) ||
        isShort(
            transition.right,
            end.rightBoundaryOffset - start.rightBoundaryOffset,
        )
    );
}

/**
 * Adds points to a path, so that a taper is smooth on a road with few points.
 * The first and the last point stay.
 */
export function refineTransitionPath(
    points: readonly RoadPoint[],
): readonly RoadPoint[] {
    const last: RoadPoint = points[points.length - 1];
    const corners: readonly RoadPoint[] = [
        ...points
            .slice(0, -1)
            .filter(
                (point, index) =>
                    index === 0 ||
                    (calculateDistance(points[index - 1], point) >
                        MINIMUM_POINT_DISTANCE &&
                        calculateDistance(point, last) >
                            MINIMUM_POINT_DISTANCE),
            ),
        last,
    ];

    return corners.flatMap((point, index) => {
        if (index === 0) return [point];
        const previous: RoadPoint = corners[index - 1];
        const count: number = Math.max(
            1,
            Math.ceil(calculateDistance(previous, point) / TRANSITION_STEP),
        );

        return Array.from({ length: count }, (_, step) =>
            step === count - 1
                ? point
                : interpolatePoint(previous, point, (step + 1) / count),
        );
    });
}
