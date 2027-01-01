import {
    calculateDistance,
    normalizeAngle,
} from '#/roads/roadNetworkPrimitives';
/**
 * Describes a point on the ground plane in scene metres.
 */
export interface RoadPoint {
    readonly x: number;
    readonly z: number;
}

/**
 * Identifies one node of the road network.
 */
export type RoadNodeId = string;
/**
 * Identifies one segment of the road network.
 */
export type RoadSegmentId = string;
/**
 * Names the road cross sections that the road editor offers: balanced
 * bidirectional roads, one-way roads, and one carriageway of a highway.
 */
export type StandardRoadProfile =
    | 'two-lane'
    | 'four-lane'
    | 'highway'
    | 'one-way-one-lane'
    | 'one-way-two-lane'
    | 'one-way-four-lane';

/**
 * Identifies asymmetric bidirectional profiles by forward and backward lane
 * counts.
 *
 * The forward direction follows the segment from its start node to its end
 * node. Road networks accept these profiles internally; the road editor does
 * not offer them yet.
 */
export type AsymmetricRoadProfile =
    | 'asymmetric-1-forward-2-backward'
    | 'asymmetric-2-forward-1-backward'
    | 'asymmetric-2-forward-3-backward'
    | 'asymmetric-3-forward-2-backward';

/**
 * Names the road cross sections without turn lanes.
 */
export type BaseRoadProfile = StandardRoadProfile | AsymmetricRoadProfile;

/** Names the two-way roads that can have turn lanes. */
export type TurnLaneBaseProfile = 'four-lane' | 'two-lane';

/**
 * Names the turn lanes of a road. A `median` is a painted island in place of a
 * left-turn lane. It keeps the through lanes in line with a road that has one.
 */
export type TurnLaneSides =
    'both' | 'left' | 'median' | 'median-right' | 'right';

/**
 * Identifies the part of a two-way road in front of a junction that has
 * additional turn lanes. The traffic in the named direction uses them.
 */
export type TurnLaneRoadProfile =
    `${TurnLaneBaseProfile}-${TurnLaneSides}-turn-${'backward' | 'forward'}`;

/**
 * Names every road cross section that a road network segment can use.
 */
export type RoadProfile = BaseRoadProfile | TurnLaneRoadProfile;

/**
 * Identifies a road profile whose lane counts and pavement are described by
 * `getRoadProfileDescriptor`. It is the same type as `RoadProfile`.
 */
export type RoadProfileDefinition = RoadProfile;

/**
 * Identifies the side of a reference road nearest the construction pointer.
 */
export type RoadMagnetSide = 'left' | 'right';

/**
 * Total paved width of a two-lane road in scene metres.
 */
export const TWO_LANE_ROAD_WIDTH: number = 1.25;
/**
 * Total paved width of a four-lane road in scene metres.
 */
export const FOUR_LANE_ROAD_WIDTH: number = 2.5;
/**
 * Total paved width of a one-way road with one lane in scene metres.
 */
export const ONE_WAY_ONE_LANE_ROAD_WIDTH: number = TWO_LANE_ROAD_WIDTH / 2;
/**
 * Width of the paved shoulder on each side of a highway carriageway.
 *
 * It is half a lane, about six feet. US freeways have a narrower left and a
 * wider right shoulder. Equal shoulders keep the lanes in line with a two-lane
 * one-way road, so both can continue each other.
 */
export const HIGHWAY_SHOULDER_WIDTH: number = TWO_LANE_ROAD_WIDTH / 4;

/**
 * Describes the directional lanes and pavement of a supported road profile.
 *
 * Pavement offsets are positive distances to the left and right of the
 * reference path when looking in the forward direction.
 */
export interface RoadProfileDescriptor {
    readonly forwardLaneCount: number;
    readonly backwardLaneCount: number;
    readonly totalLaneCount: number;
    /**
     * Signed offset of the line between both directions from the reference
     * path. The path is the middle of the pavement, so this line lies beside it
     * when the directions have different numbers of lanes.
     */
    readonly centerOffset: number;
    readonly laneWidth: number;
    /** Width of the painted island between both directions. */
    readonly medianWidth: number;
    /** Paved width between the outermost lanes and each pavement edge. */
    readonly shoulderWidth: number;
    readonly pavedWidth: number;
    readonly forwardPavedWidth: number;
    readonly backwardPavedWidth: number;
    readonly leftPavementOffset: number;
    readonly rightPavementOffset: number;
    /** Signed offsets relative to the forward path's right-hand normal. */
    readonly leftBoundaryOffset: number;
    readonly rightBoundaryOffset: number;
    /** Lane offsets ordered from the outermost lane toward the center. */
    readonly forwardLaneCenterOffsets: readonly number[];
    readonly backwardLaneCenterOffsets: readonly number[];
    readonly directionMode: 'one-way' | 'bidirectional';
    readonly asymmetricOrientation: 'forward-extra' | 'backward-extra' | null;
}

const ROAD_PROFILE_LANE_COUNTS: Readonly<
    Record<BaseRoadProfile, readonly [number, number]>
> = {
    'two-lane': [1, 1],
    'four-lane': [2, 2],
    highway: [2, 0],
    'one-way-one-lane': [1, 0],
    'one-way-two-lane': [2, 0],
    'one-way-four-lane': [4, 0],
    'asymmetric-1-forward-2-backward': [1, 2],
    'asymmetric-2-forward-1-backward': [2, 1],
    'asymmetric-2-forward-3-backward': [2, 3],
    'asymmetric-3-forward-2-backward': [3, 2],
};

/** Names the side of the through lanes on which a turn lane lies. */
export type TurnLaneSide = 'left' | 'right';

/** Describes a road with turn lanes by the road that it widens. */
export interface TurnLaneProfileParts {
    readonly base: TurnLaneBaseProfile;
    /** Travel direction that has the turn lanes. */
    readonly direction: 'backward' | 'forward';
    readonly hasLeft: boolean;
    /** Whether an island takes the place of the left-turn lane. */
    readonly hasMedian: boolean;
    readonly hasRight: boolean;
}

const describeTurnLanes = (
    base: TurnLaneBaseProfile,
    sides: TurnLaneSides,
    direction: TurnLaneProfileParts['direction'],
): TurnLaneProfileParts =>
    Object.freeze({
        base,
        direction,
        hasLeft: sides === 'left' || sides === 'both',
        hasMedian: sides === 'median' || sides === 'median-right',
        hasRight: sides !== 'left' && sides !== 'median',
    });

const TURN_LANE_PROFILES: Readonly<
    Record<TurnLaneRoadProfile, TurnLaneProfileParts>
> = Object.freeze({
    'two-lane-left-turn-forward': describeTurnLanes(
        'two-lane',
        'left',
        'forward',
    ),
    'two-lane-left-turn-backward': describeTurnLanes(
        'two-lane',
        'left',
        'backward',
    ),
    'two-lane-right-turn-forward': describeTurnLanes(
        'two-lane',
        'right',
        'forward',
    ),
    'two-lane-right-turn-backward': describeTurnLanes(
        'two-lane',
        'right',
        'backward',
    ),
    'two-lane-both-turn-forward': describeTurnLanes(
        'two-lane',
        'both',
        'forward',
    ),
    'two-lane-both-turn-backward': describeTurnLanes(
        'two-lane',
        'both',
        'backward',
    ),
    'four-lane-left-turn-forward': describeTurnLanes(
        'four-lane',
        'left',
        'forward',
    ),
    'four-lane-left-turn-backward': describeTurnLanes(
        'four-lane',
        'left',
        'backward',
    ),
    'four-lane-right-turn-forward': describeTurnLanes(
        'four-lane',
        'right',
        'forward',
    ),
    'four-lane-right-turn-backward': describeTurnLanes(
        'four-lane',
        'right',
        'backward',
    ),
    'four-lane-both-turn-forward': describeTurnLanes(
        'four-lane',
        'both',
        'forward',
    ),
    'four-lane-both-turn-backward': describeTurnLanes(
        'four-lane',
        'both',
        'backward',
    ),
    'two-lane-median-turn-forward': describeTurnLanes(
        'two-lane',
        'median',
        'forward',
    ),
    'two-lane-median-turn-backward': describeTurnLanes(
        'two-lane',
        'median',
        'backward',
    ),
    'two-lane-median-right-turn-forward': describeTurnLanes(
        'two-lane',
        'median-right',
        'forward',
    ),
    'two-lane-median-right-turn-backward': describeTurnLanes(
        'two-lane',
        'median-right',
        'backward',
    ),
    'four-lane-median-turn-forward': describeTurnLanes(
        'four-lane',
        'median',
        'forward',
    ),
    'four-lane-median-turn-backward': describeTurnLanes(
        'four-lane',
        'median',
        'backward',
    ),
    'four-lane-median-right-turn-forward': describeTurnLanes(
        'four-lane',
        'median-right',
        'forward',
    ),
    'four-lane-median-right-turn-backward': describeTurnLanes(
        'four-lane',
        'median-right',
        'backward',
    ),
});

/** Returns whether a value names a road with turn lanes. */
export function isTurnLaneRoadProfile(
    value: unknown,
): value is TurnLaneRoadProfile {
    return (
        typeof value === 'string' && Object.hasOwn(TURN_LANE_PROFILES, value)
    );
}

/** Describes the turn lanes of a road, or returns null when it has none. */
export function getTurnLaneProfileParts(
    profile: RoadProfileDefinition,
): TurnLaneProfileParts | null {
    return isTurnLaneRoadProfile(profile) ? TURN_LANE_PROFILES[profile] : null;
}

/** Returns the profile of a road with the given turn lanes. */
export function createTurnLaneProfile({
    base,
    direction,
    hasLeft,
    hasMedian,
    hasRight,
}: TurnLaneProfileParts): RoadProfile {
    if (!hasLeft && !hasMedian && !hasRight) return base;
    const sides: TurnLaneSides = hasLeft
        ? hasRight
            ? 'both'
            : 'left'
        : hasMedian
          ? hasRight
              ? 'median-right'
              : 'median'
          : 'right';

    return `${base}-${sides}-turn-${direction}`;
}

/** Returns the road that turn lanes were added to. */
export function getBaseRoadProfile(
    profile: RoadProfileDefinition,
): BaseRoadProfile {
    return isTurnLaneRoadProfile(profile)
        ? TURN_LANE_PROFILES[profile].base
        : profile;
}

/**
 * Returns the side of a turn lane, or null for an ordinary lane. Lanes count
 * from the outermost one of their direction.
 */
export function getTurnLaneSide(
    profile: RoadProfileDefinition,
    direction: 'backward' | 'forward',
    laneIndex: number,
): TurnLaneSide | null {
    const parts: TurnLaneProfileParts | null = getTurnLaneProfileParts(profile);
    if (parts === null || parts.direction !== direction) return null;
    if (parts.hasRight && laneIndex === 0) return 'right';

    return parts.hasLeft &&
        laneIndex === getRoadProfileLaneCount(profile, direction) - 1
        ? 'left'
        : null;
}

function getLaneCounts(
    profile: RoadProfileDefinition,
): readonly [forward: number, backward: number] {
    if (!isTurnLaneRoadProfile(profile)) {
        return ROAD_PROFILE_LANE_COUNTS[profile];
    }
    const { base, direction, hasLeft, hasRight } = TURN_LANE_PROFILES[profile];
    const [count] = ROAD_PROFILE_LANE_COUNTS[base];
    const turnCount: number = count + Number(hasLeft) + Number(hasRight);

    return direction === 'forward' ? [turnCount, count] : [count, turnCount];
}

const REVERSED_ASYMMETRIC_PROFILES: Readonly<
    Record<AsymmetricRoadProfile, AsymmetricRoadProfile>
> = {
    'asymmetric-1-forward-2-backward': 'asymmetric-2-forward-1-backward',
    'asymmetric-2-forward-1-backward': 'asymmetric-1-forward-2-backward',
    'asymmetric-2-forward-3-backward': 'asymmetric-3-forward-2-backward',
    'asymmetric-3-forward-2-backward': 'asymmetric-2-forward-3-backward',
};

/**
 * Returns whether a profile has different forward and backward lane counts.
 */
export function isAsymmetricRoadProfile(
    profile: RoadProfile,
): profile is AsymmetricRoadProfile {
    return profile in REVERSED_ASYMMETRIC_PROFILES;
}

/**
 * Returns whether the two directions of a two-way road have different numbers
 * of lanes. This is true for asymmetric roads and for roads with turn lanes.
 */
export function hasUnequalDirections(profile: RoadProfileDefinition): boolean {
    return getRoadProfileDescriptor(profile).asymmetricOrientation !== null;
}

/**
 * Returns a profile as seen by a traveller who follows a segment against its
 * start-to-end direction.
 *
 * An asymmetric profile exchanges its lane counts, and turn lanes change their
 * direction. Balanced and one-way profiles are returned unchanged.
 */
export function orientRoadProfile(
    profile: RoadProfile,
    isTravelledAgainstSegment: boolean,
): RoadProfile {
    if (!isTravelledAgainstSegment) return profile;
    const turnLanes: TurnLaneProfileParts | null =
        getTurnLaneProfileParts(profile);
    if (turnLanes !== null) {
        return createTurnLaneProfile({
            ...turnLanes,
            direction:
                turnLanes.direction === 'forward' ? 'backward' : 'forward',
        });
    }

    return isAsymmetricRoadProfile(profile)
        ? reverseAsymmetricRoadProfile(profile)
        : profile;
}

/**
 * Returns the same asymmetric profile with its lane counts exchanged.
 */
export function reverseAsymmetricRoadProfile(
    profile: AsymmetricRoadProfile,
): AsymmetricRoadProfile {
    return REVERSED_ASYMMETRIC_PROFILES[profile];
}

/**
 * Returns lane counts, offsets and pavement dimensions for a profile definition.
 */
export function getRoadProfileDescriptor(
    profile: RoadProfileDefinition,
): RoadProfileDescriptor {
    const [forwardLaneCount, backwardLaneCount] = getLaneCounts(profile);
    const turnLanes: TurnLaneProfileParts | null =
        getTurnLaneProfileParts(profile);
    const laneWidth: number = TWO_LANE_ROAD_WIDTH / 2;
    const totalLaneCount: number = forwardLaneCount + backwardLaneCount;
    const shoulderWidth: number = isHighwayProfile(profile)
        ? HIGHWAY_SHOULDER_WIDTH
        : 0;
    const medianWidth: number = turnLanes?.hasMedian === true ? laneWidth : 0;
    const pavedWidth: number =
        totalLaneCount * laneWidth + medianWidth + 2 * shoulderWidth;
    const isOneWay: boolean = backwardLaneCount === 0;
    const centerOffset: number =
        turnLanes === null
            ? isOneWay
                ? 0
                : ((backwardLaneCount - forwardLaneCount) * laneWidth) / 2
            : getTurnLaneCenterOffset(turnLanes, laneWidth);
    const leftPavementOffset: number = isOneWay
        ? pavedWidth / 2
        : backwardLaneCount * laneWidth + medianWidth / 2 - centerOffset;
    const rightPavementOffset: number = isOneWay
        ? pavedWidth / 2
        : forwardLaneCount * laneWidth + medianWidth / 2 + centerOffset;

    return {
        forwardLaneCount,
        backwardLaneCount,
        totalLaneCount,
        centerOffset,
        laneWidth,
        medianWidth,
        shoulderWidth,
        pavedWidth,
        forwardPavedWidth: isOneWay
            ? pavedWidth
            : forwardLaneCount * laneWidth + medianWidth / 2,
        backwardPavedWidth: backwardLaneCount * laneWidth + medianWidth / 2,
        leftPavementOffset,
        rightPavementOffset,
        leftBoundaryOffset: -leftPavementOffset,
        rightBoundaryOffset: rightPavementOffset,
        forwardLaneCenterOffsets: Array.from(
            { length: forwardLaneCount },
            (_, index) =>
                rightPavementOffset - shoulderWidth - (index + 0.5) * laneWidth,
        ),
        backwardLaneCenterOffsets: Array.from(
            { length: backwardLaneCount },
            (_, index) => -leftPavementOffset + (index + 0.5) * laneWidth,
        ),
        directionMode: isOneWay ? 'one-way' : 'bidirectional',
        asymmetricOrientation:
            isOneWay || forwardLaneCount === backwardLaneCount
                ? null
                : forwardLaneCount > backwardLaneCount
                  ? 'forward-extra'
                  : 'backward-extra',
    };
}

/**
 * Returns the line between both directions beside turn lanes.
 *
 * A left-turn lane takes half of its width from each side of the road. A
 * right-turn lane widens its own side only, so the through lanes stay in line
 * with the road behind the junction.
 */
function getTurnLaneCenterOffset(
    { direction, hasLeft }: TurnLaneProfileParts,
    laneWidth: number,
): number {
    if (!hasLeft) return 0;

    return (direction === 'forward' ? -laneWidth : laneWidth) / 2;
}

/**
 * Returns the number of lanes a profile has in one travel direction.
 *
 * The forward direction follows the segment from its start node to its end
 * node.
 */
export function getRoadProfileLaneCount(
    profile: RoadProfile,
    direction: 'forward' | 'backward',
): number {
    const [forwardLaneCount, backwardLaneCount] = getLaneCounts(profile);

    return direction === 'forward' ? forwardLaneCount : backwardLaneCount;
}

/**
 * Returns the total paved width of a road profile in scene metres.
 */
export function getRoadWidth(profile: RoadProfile): number {
    return getRoadProfileDescriptor(profile).pavedWidth;
}

/**
 * Returns the largest distance from the reference path to either pavement edge
 * in scene metres. It equals half the paved width for a balanced profile.
 */
export function getRoadMaximumPavementOffset(profile: RoadProfile): number {
    const descriptor: RoadProfileDescriptor = getRoadProfileDescriptor(profile);

    return Math.max(
        descriptor.leftPavementOffset,
        descriptor.rightPavementOffset,
    );
}

/**
 * Returns whether a road profile carries traffic in one direction only.
 */
export function isOneWayRoadProfile(profile: RoadProfileDefinition): boolean {
    return getRoadProfileDescriptor(profile).directionMode === 'one-way';
}

/**
 * Returns whether a road is a carriageway of a highway.
 *
 * A highway has shoulders. It has no sidewalks, crosswalks, driveways, or
 * buildings at its side.
 */
export function isHighwayProfile(profile: RoadProfileDefinition): boolean {
    return profile === 'highway';
}

/**
 * Returns whether a road profile is one of the two four-lane profiles.
 *
 * Asymmetric profiles are never wide, even when they have five lanes.
 */
export function isWideRoadProfile(profile: RoadProfile): boolean {
    return (
        getBaseRoadProfile(profile) === 'four-lane' ||
        profile === 'one-way-four-lane'
    );
}

/**
 * Returns the profile with the same lane count and the requested direction
 * mode.
 *
 * An asymmetric profile has no one-way variant, and a highway has no two-way
 * variant, so both are returned unchanged.
 */
export function getRoadProfileWithDirection(
    profile: RoadProfile,
    isOneWay: boolean,
): RoadProfile {
    if (isAsymmetricRoadProfile(profile) || isHighwayProfile(profile)) {
        return profile;
    }

    if (isWideRoadProfile(profile)) {
        return isOneWay ? 'one-way-four-lane' : 'four-lane';
    }

    if (profile === 'one-way-two-lane') {
        return isOneWay ? profile : 'two-lane';
    }

    return isOneWay ? 'one-way-two-lane' : 'two-lane';
}

/**
 * Describes a committed road as a polyline with a profile.
 */
export interface Road {
    readonly id: string;
    readonly points: readonly RoadPoint[];
    readonly profile: RoadProfile;
}

/**
 * Holds the state of the road that is being drawn before it is committed.
 */
export interface RoadDraft {
    readonly points: readonly RoadPoint[];
    readonly profile: RoadProfile;
    readonly startNodeId: RoadNodeId | null;
    readonly previewPoint: RoadPoint | null;
    readonly magnetAngle?: number;
    readonly magnetPoint?: RoadPoint;
    readonly magnetProfile?: RoadProfile;
    readonly magnetReferenceAngle?: number;
    readonly magnetSide?: RoadMagnetSide;
    readonly previewValidation?: RoadPreviewValidation;
}

/**
 * Describes whether the currently displayed road preview can be committed.
 */
export interface RoadPreviewValidation {
    readonly isValid: boolean;
    readonly reason?: RoadPreviewValidationReason;
}

/**
 * Identifies the construction rule that rejected a road preview.
 */
export type RoadPreviewValidationReason =
    | 'blocked-by-building'
    | 'blocked-by-site'
    | 'duplicate-segment'
    | 'invalid-node'
    | 'invalid-route'
    | 'junction-too-acute'
    | 'no-pedestrian-passage'
    | 'same-road-segment'
    | 'transition-too-short'
    | 'unsupported-profile-geometry'
    | 'zero-length-segment';

/**
 * Describes the resolved pointer position of a road preview.
 */
export interface RoadPreview {
    readonly point: RoadPoint;
    readonly isAngleSnapped: boolean;
    readonly snappedAngle?: number;
}

/**
 * Angle step of the road angle snap in radians.
 */
export const ROAD_SNAP_INCREMENT_RADIANS: number = Math.PI / 2;
/**
 * Largest deviation from a snap direction that still snaps, in radians.
 */
const ROAD_SNAP_THRESHOLD_PI_DIVISOR: number = 18;
export const ROAD_SNAP_THRESHOLD_RADIANS: number =
    Math.PI / ROAD_SNAP_THRESHOLD_PI_DIVISOR;
/**
 * Deviation from the magnet direction at which the magnet releases, in radians.
 */
const ROAD_MAGNET_RELEASE_PI_DIVISOR: number = 12;
export const ROAD_MAGNET_RELEASE_THRESHOLD_RADIANS: number =
    Math.PI / ROAD_MAGNET_RELEASE_PI_DIVISOR;
/**
 * Sideways distance of the pointer from the locked magnet line at which the
 * magnet releases, in scene metres. It also releases a long road early, where
 * a small angle already means a large distance.
 */
export const ROAD_MAGNET_RELEASE_DISTANCE: number = 0.75;
const SECOND_LAST_ITEM_INDEX: number = -2;
const MINIMUM_ROAD_SEGMENT_LENGTH: number = 0.2;

/**
 * Resolves the preview point of a road and snaps it to a direction when
 * snapping is enabled.
 */
export function resolveRoadPreview(
    committedPoints: readonly RoadPoint[],
    pointerPoint: RoadPoint,
    isAngleSnapEnabled: boolean,
    referenceAngles: readonly number[] = [],
    lockedAngle?: number,
): RoadPreview {
    const currentPoint: RoadPoint | undefined = committedPoints.at(-1);
    const previousPoint: RoadPoint | undefined = committedPoints.at(
        SECOND_LAST_ITEM_INDEX,
    );

    if (!isAngleSnapEnabled || currentPoint === undefined) {
        return { point: pointerPoint, isAngleSnapped: false };
    }

    return snapPointToRoadDirection(
        previousPoint,
        currentPoint,
        pointerPoint,
        referenceAngles,
        lockedAngle,
    );
}

/**
 * Returns whether two road points are far enough apart to form a segment.
 */
export function canAppendRoadPoint(
    previousPoint: RoadPoint,
    nextPoint: RoadPoint,
): boolean {
    return (
        calculateDistance(previousPoint, nextPoint) >=
        MINIMUM_ROAD_SEGMENT_LENGTH
    );
}

function snapPointToRoadDirection(
    previousPoint: RoadPoint | undefined,
    currentPoint: RoadPoint,
    pointerPoint: RoadPoint,
    referenceAngles: readonly number[],
    lockedAngle?: number,
): RoadPreview {
    const pointerAngle: number = calculateRoadAngle(currentPoint, pointerPoint);
    const pointerDistance: number = calculateDistance(
        currentPoint,
        pointerPoint,
    );

    if (pointerDistance === 0) {
        return { point: pointerPoint, isAngleSnapped: false };
    }

    if (lockedAngle !== undefined) {
        const directedAngle: number =
            Math.abs(normalizeAngle(pointerAngle - lockedAngle)) <= Math.PI / 2
                ? lockedAngle
                : lockedAngle + Math.PI;

        return {
            ...createSnappedPreview(
                currentPoint,
                pointerDistance,
                directedAngle,
            ),
            snappedAngle: directedAngle,
        };
    }

    const candidateAngles: number[] = [];

    if (previousPoint !== undefined) {
        const baseAngle: number = calculateRoadAngle(
            previousPoint,
            currentPoint,
        );
        candidateAngles.push(findNearestSnappedAngle(baseAngle, pointerAngle));
    }

    for (const referenceAngle of referenceAngles) {
        candidateAngles.push(referenceAngle, referenceAngle + Math.PI);
    }

    const snappedAngle: number | null = findNearestCandidateAngle(
        pointerAngle,
        candidateAngles,
    );

    if (
        snappedAngle === null ||
        !isWithinSnapThreshold(pointerAngle, snappedAngle)
    ) {
        return { point: pointerPoint, isAngleSnapped: false };
    }

    return {
        ...createSnappedPreview(currentPoint, pointerDistance, snappedAngle),
        snappedAngle,
        isAngleSnapped: true,
    };
}

function createSnappedPreview(
    currentPoint: RoadPoint,
    pointerDistance: number,
    snappedAngle: number,
): RoadPreview {
    return {
        point: {
            x: currentPoint.x + Math.cos(snappedAngle) * pointerDistance,
            z: currentPoint.z + Math.sin(snappedAngle) * pointerDistance,
        },
        isAngleSnapped: true,
        snappedAngle,
    };
}

function findNearestCandidateAngle(
    pointerAngle: number,
    candidateAngles: readonly number[],
): number | null {
    return candidateAngles.reduce<number | null>((nearest, candidate) => {
        if (
            nearest === null ||
            Math.abs(normalizeAngle(pointerAngle - candidate)) <
                Math.abs(normalizeAngle(pointerAngle - nearest))
        ) {
            return candidate;
        }

        return nearest;
    }, null);
}

function calculateRoadAngle(from: RoadPoint, to: RoadPoint): number {
    return Math.atan2(to.z - from.z, to.x - from.x);
}

function findNearestSnappedAngle(
    baseAngle: number,
    pointerAngle: number,
): number {
    const relativeAngle: number = normalizeAngle(pointerAngle - baseAngle);
    const snappedRelativeAngle: number =
        Math.round(relativeAngle / ROAD_SNAP_INCREMENT_RADIANS) *
        ROAD_SNAP_INCREMENT_RADIANS;

    return baseAngle + snappedRelativeAngle;
}

function isWithinSnapThreshold(angle: number, snappedAngle: number): boolean {
    const difference: number = Math.abs(normalizeAngle(angle - snappedAngle));

    return difference <= ROAD_SNAP_THRESHOLD_RADIANS;
}
