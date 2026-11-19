export interface RoadPoint {
    readonly x: number;
    readonly z: number;
}

export type RoadNodeId = string;
export type RoadSegmentId = string;
export type RoadProfile =
    | 'two-lane'
    | 'four-lane'
    | 'one-way-one-lane'
    | 'one-way-two-lane'
    | 'one-way-four-lane';

/** Identifies the side of a reference road nearest the construction pointer. */
export type RoadMagnetSide = 'left' | 'right';

export const TWO_LANE_ROAD_WIDTH: number = 1.25;
export const FOUR_LANE_ROAD_WIDTH: number = 2.5;
export const ONE_WAY_ONE_LANE_ROAD_WIDTH: number = TWO_LANE_ROAD_WIDTH / 2;

export function getRoadWidth(profile: RoadProfile): number {
    if (profile === 'one-way-one-lane') {
        return ONE_WAY_ONE_LANE_ROAD_WIDTH;
    }

    return isWideRoadProfile(profile)
        ? FOUR_LANE_ROAD_WIDTH
        : TWO_LANE_ROAD_WIDTH;
}

export function isOneWayRoadProfile(profile: RoadProfile): boolean {
    return (
        profile === 'one-way-one-lane' ||
        profile === 'one-way-two-lane' ||
        profile === 'one-way-four-lane'
    );
}

export function isWideRoadProfile(profile: RoadProfile): boolean {
    return profile === 'four-lane' || profile === 'one-way-four-lane';
}

export function getRoadProfileWithDirection(
    profile: RoadProfile,
    isOneWay: boolean,
): RoadProfile {
    if (isWideRoadProfile(profile)) {
        return isOneWay ? 'one-way-four-lane' : 'four-lane';
    }

    if (profile === 'one-way-two-lane') {
        return isOneWay ? profile : 'two-lane';
    }

    return isOneWay ? 'one-way-two-lane' : 'two-lane';
}

export interface Road {
    readonly id: string;
    readonly points: readonly RoadPoint[];
    readonly profile: RoadProfile;
}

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

/** Describes whether the currently displayed road preview can be committed. */
export interface RoadPreviewValidation {
    readonly isValid: boolean;
    readonly reason?: RoadPreviewValidationReason;
}

/** Identifies the construction rule that rejected a road preview. */
export type RoadPreviewValidationReason =
    | 'duplicate-segment'
    | 'invalid-node'
    | 'invalid-route'
    | 'same-road-segment'
    | 'zero-length-segment';

export interface RoadPreview {
    readonly point: RoadPoint;
    readonly isAngleSnapped: boolean;
    readonly snappedAngle?: number;
}

export const ROAD_SNAP_INCREMENT_RADIANS: number = Math.PI / 2;
export const ROAD_SNAP_THRESHOLD_RADIANS: number = Math.PI / 18;
export const ROAD_MAGNET_RELEASE_THRESHOLD_RADIANS: number = Math.PI / 12;
const MINIMUM_ROAD_SEGMENT_LENGTH: number = 0.2;

export function resolveRoadPreview(
    committedPoints: readonly RoadPoint[],
    pointerPoint: RoadPoint,
    isAngleSnapEnabled: boolean,
    referenceAngles: readonly number[] = [],
    lockedAngle?: number,
): RoadPreview {
    const currentPoint: RoadPoint | undefined = committedPoints.at(-1);
    const previousPoint: RoadPoint | undefined = committedPoints.at(-2);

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

export function canAppendRoadPoint(
    previousPoint: RoadPoint,
    nextPoint: RoadPoint,
): boolean {
    return (
        calculateRoadPointDistance(previousPoint, nextPoint) >=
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
    const pointerDistance: number = calculateRoadPointDistance(
        currentPoint,
        pointerPoint,
    );

    if (pointerDistance === 0) {
        return { point: pointerPoint, isAngleSnapped: false };
    }

    if (lockedAngle !== undefined) {
        return {
            ...createSnappedPreview(currentPoint, pointerDistance, lockedAngle),
            snappedAngle: lockedAngle,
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

function calculateRoadPointDistance(from: RoadPoint, to: RoadPoint): number {
    return Math.hypot(to.x - from.x, to.z - from.z);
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

function normalizeAngle(angle: number): number {
    return Math.atan2(Math.sin(angle), Math.cos(angle));
}
