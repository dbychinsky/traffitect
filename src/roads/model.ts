export interface RoadPoint {
    readonly x: number;
    readonly z: number;
}

export interface Road {
    readonly id: string;
    readonly points: readonly RoadPoint[];
}

export interface RoadDraft {
    readonly points: readonly RoadPoint[];
    readonly previewPoint: RoadPoint | null;
    readonly isPreviewAngleSnapped: boolean;
}

export interface RoadPreview {
    readonly point: RoadPoint;
    readonly isAngleSnapped: boolean;
}

export const ROAD_SNAP_INCREMENT_RADIANS: number = Math.PI / 2;
export const ROAD_SNAP_THRESHOLD_RADIANS: number = Math.PI / 18;
export const ROAD_ENDPOINT_SNAP_DISTANCE: number = 0.65;

const MINIMUM_ROAD_SEGMENT_LENGTH: number = 0.2;

export function resolveRoadPreview(
    committedPoints: readonly RoadPoint[],
    pointerPoint: RoadPoint,
    isAngleSnapEnabled: boolean,
): RoadPreview {
    const previousPoint: RoadPoint | undefined = committedPoints.at(-2);
    const currentPoint: RoadPoint | undefined = committedPoints.at(-1);

    if (
        !isAngleSnapEnabled ||
        previousPoint === undefined ||
        currentPoint === undefined
    ) {
        return { point: pointerPoint, isAngleSnapped: false };
    }

    return snapPointToRoadDirection(previousPoint, currentPoint, pointerPoint);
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

export function findNearestRoadEndpoint(
    roads: readonly Road[],
    pointerPoint: RoadPoint,
    maxDistance: number = ROAD_ENDPOINT_SNAP_DISTANCE,
): RoadPoint | null {
    let nearestEndpoint: RoadPoint | null = null;
    let nearestDistance: number = maxDistance;

    for (const road of roads) {
        const endpoints: readonly RoadPoint[] = [
            road.points[0],
            road.points.at(-1)!,
        ];

        for (const endpoint of endpoints) {
            const distance: number = calculateRoadPointDistance(
                endpoint,
                pointerPoint,
            );

            if (distance <= nearestDistance) {
                nearestEndpoint = endpoint;
                nearestDistance = distance;
            }
        }
    }

    return nearestEndpoint;
}

function snapPointToRoadDirection(
    previousPoint: RoadPoint,
    currentPoint: RoadPoint,
    pointerPoint: RoadPoint,
): RoadPreview {
    const baseAngle: number = calculateRoadAngle(previousPoint, currentPoint);
    const pointerAngle: number = calculateRoadAngle(currentPoint, pointerPoint);
    const pointerDistance: number = calculateRoadPointDistance(
        currentPoint,
        pointerPoint,
    );

    if (pointerDistance === 0) {
        return { point: pointerPoint, isAngleSnapped: false };
    }

    const snappedAngle: number = findNearestSnappedAngle(
        baseAngle,
        pointerAngle,
    );

    if (!isWithinSnapThreshold(pointerAngle, snappedAngle)) {
        return { point: pointerPoint, isAngleSnapped: false };
    }

    return {
        point: {
            x: currentPoint.x + Math.cos(snappedAngle) * pointerDistance,
            z: currentPoint.z + Math.sin(snappedAngle) * pointerDistance,
        },
        isAngleSnapped: true,
    };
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
