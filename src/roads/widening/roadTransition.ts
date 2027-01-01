import {
    getRoadProfileDescriptor,
    type RoadPoint,
    type RoadProfileDefinition,
    type RoadProfileDescriptor,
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
import { getTaperProgressAt } from '#/roads/widening/taperGeometry';
import {
    createTurnLaneTransition,
    findOpeningTurnLanes,
    getTurnLaneCenterOffsets,
    getTurnLaneEdgeOffsets,
} from '#/roads/widening/turnLaneTransition';

/*
 * A road changes its width in a taper. Each edge of the pavement has its own
 * taper, because one edge can open a lane while the other one ends a lane. The
 * line between both directions is not the middle of the pavement. It has its own
 * taper, so the directions can exchange a lane while the edges stay straight.
 * The asphalt, the sidewalks, the markings, and the ways of the vehicles all
 * read the same tapers.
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

/** Describes how the cross section changes from one road to another one. */
interface ProfileChange {
    /** Movement of the line between both directions. */
    readonly center: number;
    /** Largest change of the width of one direction. */
    readonly direction: number;
    /** Added width of each direction; negative where lanes end. */
    readonly backward: number;
    readonly forward: number;
    /** Added width of each side; negative for a narrowing. */
    readonly left: number;
    readonly right: number;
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
    const turnLanes = planTurnLanes(profiles, space);
    if (turnLanes !== null) return turnLanes;
    const [first, second] = profiles.map(getRoadProfileDescriptor);
    const isOneWay: boolean =
        first.directionMode === 'one-way' && second.directionMode === 'one-way';
    const change: ProfileChange = getProfileChange(profiles);
    const center: EdgeTaper | null =
        Math.abs(change.center) <= EPSILON
            ? null
            : planCenterTaper(change, space);
    const right: EdgeTaper = center ?? planTaper(change.right, true, space);
    const left: EdgeTaper = center ?? planTaper(change.left, isOneWay, space);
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
        transition: {
            center: center ?? { endDistance: 0, startDistance: 0 },
            left,
            right,
            turnLanes: null,
        },
    };
}

/** Compares the cross sections of two joined roads. */
function getProfileChange(
    profiles: readonly [RoadProfileDefinition, RoadProfileDefinition],
): ProfileChange {
    const [first, second] = profiles.map(getRoadProfileDescriptor);
    const [firstCenter, secondCenter] = getCenterOffsets(first, second);
    const center: number = secondCenter - firstCenter;
    const right: number =
        second.rightBoundaryOffset - first.rightBoundaryOffset;
    const left: number = first.leftBoundaryOffset - second.leftBoundaryOffset;
    const forward: number = right - center;
    const backward: number = left + center;

    return {
        backward,
        center,
        direction: Math.max(Math.abs(forward), Math.abs(backward)),
        forward,
        left,
        right,
    };
}

/** A one-way road has no such line, so it continues the one of a two-way road. */
function getCenterOffsets(
    first: RoadProfileDescriptor,
    second: RoadProfileDescriptor,
): readonly [number, number] {
    return [
        (first.directionMode === 'one-way' ? second : first).centerOffset,
        (second.directionMode === 'one-way' ? first : second).centerOffset,
    ];
}

/**
 * Plans the one taper of a join that moves the line between both directions.
 * Both edges share it, so every lane keeps its width. Roads of the same width
 * have straight edges, and the taper lies in the middle of the join.
 */
function planCenterTaper(
    { backward, direction, forward, left, right }: ProfileChange,
    space: TransitionSpace,
): EdgeTaper {
    const { cornerLength, rooms, speedLimit } = space;
    const openingRate: number = getOpeningTaperRate(speedLimit);
    const mergeRate: number = getMergeTaperRate(speedLimit);
    const desiredLength: number = Math.max(
        forward * openingRate,
        -forward * mergeRate,
        // This direction travels from the second road to the first one.
        -backward * openingRate,
        backward * mergeRate,
        Math.abs(left) * mergeRate,
        Math.abs(right) * mergeRate,
    );
    const growth: number = left + right;
    if (Math.abs(growth) > EPSILON) {
        const range: PathRange = placeTaper(
            desiredLength,
            direction * OPENING_TAPER_RATE,
            growth > 0,
            space,
        );

        return { ...range, movement: range };
    }

    const from: number = -Math.max(0, rooms[0]);
    const to: number = cornerLength + Math.max(0, rooms[1]);
    const length: number = Math.min(desiredLength, to - from);
    const startDistance: number = Math.max(
        from,
        Math.min((cornerLength - length) / 2, to - length),
    );
    const range: PathRange = {
        endDistance: startDistance + length,
        startDistance,
    };

    return { ...range, movement: range };
}

/**
 * Plans the way from a narrow road to its turn lanes. It lies completely in the
 * narrow road, so every turn lane keeps its length.
 */
function planTurnLanes(
    profiles: readonly [RoadProfileDefinition, RoadProfileDefinition],
    { cornerLength, rooms, speedLimit }: TransitionSpace,
): PlannedTransition | null {
    const turnLanes = findOpeningTurnLanes(profiles);
    if (turnLanes === null) return null;

    const { isApproachForward } = turnLanes;
    const { laneWidth } = getRoadProfileDescriptor(turnLanes.base);
    const shiftWidth: number =
        turnLanes.hasLeft || turnLanes.hasMedian ? laneWidth / 2 : 0;
    const lengths: readonly [opening: number, shift: number] = [
        turnLanes.hasLeft || turnLanes.hasRight
            ? laneWidth * getOpeningTaperRate(speedLimit)
            : 0,
        shiftWidth * getMergeTaperRate(speedLimit),
    ];
    const room: number = Math.max(0, rooms[isApproachForward ? 0 : 1]);
    const scale: number = Math.min(1, room / (lengths[0] + lengths[1]));
    const [openingLength, shiftLength] = lengths.map(
        (length) => length * scale,
    );
    const total: number = openingLength + shiftLength;
    const full: number = isApproachForward ? 0 : cornerLength;
    const range: PathRange = isApproachForward
        ? { endDistance: full, startDistance: full - total }
        : { endDistance: full + total, startDistance: full };
    const edge: EdgeTaper = { ...range, movement: range };
    const extents: readonly [number, number] = isApproachForward
        ? [total, 0]
        : [0, total];

    return {
        extents,
        laneExtents: extents,
        transition: {
            center: range,
            left: edge,
            right: edge,
            turnLanes: createTurnLaneTransition({
                full,
                isApproachForward,
                openingLength,
                shiftLength,
                shiftWidth,
            }),
        },
    };
}

/** `growth` is the added width of one side; it is negative for a narrowing. */
function planTaper(
    growth: number,
    isTravelledForward: boolean,
    space: TransitionSpace,
): EdgeTaper {
    const width: number = Math.abs(growth);
    const isWidening: boolean = growth > 0;
    if (width <= EPSILON) {
        const range: PathRange = { endDistance: 0, startDistance: 0 };
        return { ...range, movement: range };
    }

    const openingLength: number = width * getOpeningTaperRate(space.speedLimit);
    const range: PathRange = placeTaper(
        isWidening === isTravelledForward
            ? openingLength
            : width * getMergeTaperRate(space.speedLimit),
        width * OPENING_TAPER_RATE,
        isWidening,
        space,
    );
    const movementLength: number = Math.min(
        range.endDistance - range.startDistance,
        openingLength,
    );

    return {
        ...range,
        movement: isWidening
            ? { ...range, startDistance: range.endDistance - movementLength }
            : { ...range, endDistance: range.startDistance + movementLength },
    };
}

/**
 * Places a taper in the narrow road. It reaches into the wide road only as far
 * as the shortest good length needs.
 */
function placeTaper(
    desiredLength: number,
    shortestLength: number,
    isWidening: boolean,
    { cornerLength, rooms, wideRooms }: TransitionSpace,
): PathRange {
    const narrow: 0 | 1 = isWidening ? 0 : 1;
    const wide: 0 | 1 = isWidening ? 1 : 0;
    const room: number = Math.max(0, rooms[narrow]);
    const borrowed: number = Math.max(
        0,
        Math.min(
            shortestLength - room,
            cornerLength + Math.max(0, wideRooms[wide]),
        ),
    );
    const length: number = Math.min(desiredLength, room + borrowed);
    // The place where the wide road has its full width.
    const full: number = isWidening ? borrowed : cornerLength - borrowed;

    return isWidening
        ? { endDistance: full, startDistance: full - length }
        : { endDistance: full + length, startDistance: full };
}

/** Moves all tapers along their path. */
export function moveRoadTransition(
    { center, left, right, turnLanes }: RoadTransition,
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

    return {
        center: moveRange(center),
        left: moveTaper(left),
        right: moveTaper(right),
        turnLanes:
            turnLanes === null
                ? null
                : {
                      ...turnLanes,
                      opening: moveRange(turnLanes.opening),
                      shift: moveRange(turnLanes.shift),
                  },
    };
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
    if (transition?.turnLanes != null) {
        return getTurnLaneEdgeOffsets(
            points,
            [startProfile, endProfile],
            transition.turnLanes,
        );
    }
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

/** Returns the line between both directions of the pavement of a join. */
export function getJoinCenterOffsets(
    points: readonly RoadPoint[],
    [startProfile, endProfile]: readonly [
        RoadProfileDefinition,
        RoadProfileDefinition,
    ],
    transition: RoadPavementJunction['transition'],
): readonly number[] {
    if (transition?.turnLanes != null) {
        return getTurnLaneCenterOffsets(points, transition.turnLanes);
    }
    const [start, end] = getCenterOffsets(
        getRoadProfileDescriptor(startProfile),
        getRoadProfileDescriptor(endProfile),
    );

    return getTaperedOffsets(points, start, end, transition?.center);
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

/** Tests whether a join has too little space for a smooth change of its width. */
export function isTransitionTooShort({
    pathProfiles,
    transition,
}: Pick<RoadPavementJunction, 'pathProfiles' | 'transition'>): boolean {
    if (pathProfiles === null || transition == null) return false;
    const { laneWidth } = getRoadProfileDescriptor(pathProfiles[0]);
    const isShort = (
        { endDistance, startDistance }: PathRange,
        shift: number,
    ): boolean =>
        endDistance - startDistance <
        Math.abs(shift) * MINIMUM_TAPER_RATE - EPSILON;

    if (transition.turnLanes !== null) {
        const { opening, shift, shiftWidth } = transition.turnLanes;
        const parts = findOpeningTurnLanes(pathProfiles);
        const isOpening: boolean =
            parts?.hasLeft === true || parts?.hasRight === true;

        return (
            (isOpening && isShort(opening, laneWidth)) ||
            isShort(shift, shiftWidth)
        );
    }

    const change: ProfileChange = getProfileChange(pathProfiles);
    if (Math.abs(change.center) > EPSILON) {
        return isShort(transition.center, change.direction);
    }

    return (
        isShort(transition.left, change.left) ||
        isShort(transition.right, change.right)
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
