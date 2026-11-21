import type { RoadPoint } from '#/roads/model';

/**
 * Tolerance used by road-network ground-plane calculations.
 */
export const ROAD_GEOMETRY_EPSILON: number = 0.000001;

/**
 * Checks whether two ground-plane points are equal within geometry tolerance.
 */
export function isSamePoint(
    firstPoint: RoadPoint,
    secondPoint: RoadPoint,
): boolean {
    return (
        Math.abs(firstPoint.x - secondPoint.x) <= ROAD_GEOMETRY_EPSILON &&
        Math.abs(firstPoint.z - secondPoint.z) <= ROAD_GEOMETRY_EPSILON
    );
}

/**
 * Calculates the distance between two ground-plane points.
 */
export function calculateDistance(
    firstPoint: RoadPoint,
    secondPoint: RoadPoint,
): number {
    return Math.hypot(
        secondPoint.x - firstPoint.x,
        secondPoint.z - firstPoint.z,
    );
}

/**
 * Projects a point onto a finite line segment.
 */
export function projectPointOntoSegment(
    point: RoadPoint,
    startPoint: RoadPoint,
    endPoint: RoadPoint,
): RoadPoint {
    const direction: RoadPoint = subtractPoints(endPoint, startPoint);
    const lengthSquared: number = dotProduct(direction, direction);
    const offset: RoadPoint = subtractPoints(point, startPoint);
    const progress: number = clampProgress(
        dotProduct(offset, direction) / lengthSquared,
    );

    return interpolatePoint(startPoint, endPoint, progress);
}

/**
 * Returns a point's progress on a segment when it lies on that segment.
 */
export function calculatePointProgressOnSegment(
    point: RoadPoint,
    startPoint: RoadPoint,
    endPoint: RoadPoint,
): number | null {
    const projectedPoint: RoadPoint = projectPointOntoSegment(
        point,
        startPoint,
        endPoint,
    );

    if (!isSamePoint(point, projectedPoint)) {
        return null;
    }

    const direction: RoadPoint = subtractPoints(endPoint, startPoint);
    const lengthSquared: number = dotProduct(direction, direction);

    return clampProgress(
        dotProduct(subtractPoints(point, startPoint), direction) /
            lengthSquared,
    );
}

/**
 * Subtracts one ground-plane point from another.
 */
export function subtractPoints(
    firstPoint: RoadPoint,
    secondPoint: RoadPoint,
): RoadPoint {
    return {
        x: firstPoint.x - secondPoint.x,
        z: firstPoint.z - secondPoint.z,
    };
}

/**
 * Interpolates between two ground-plane points.
 */
export function interpolatePoint(
    startPoint: RoadPoint,
    endPoint: RoadPoint,
    progress: number,
): RoadPoint {
    return {
        x: startPoint.x + (endPoint.x - startPoint.x) * progress,
        z: startPoint.z + (endPoint.z - startPoint.z) * progress,
    };
}

/**
 * Calculates the dot product of two ground-plane vectors.
 */
export function dotProduct(
    firstPoint: RoadPoint,
    secondPoint: RoadPoint,
): number {
    return firstPoint.x * secondPoint.x + firstPoint.z * secondPoint.z;
}

/**
 * Normalizes a ground-plane vector.
 */
export function normalizeRoadPoint(point: RoadPoint): RoadPoint {
    const length: number = Math.hypot(point.x, point.z);

    return length <= ROAD_GEOMETRY_EPSILON
        ? { x: 1, z: 0 }
        : { x: point.x / length, z: point.z / length };
}

/**
 * Calculates the cross product of two ground-plane vectors.
 */
export function crossProduct(
    firstPoint: RoadPoint,
    secondPoint: RoadPoint,
): number {
    return firstPoint.x * secondPoint.z - firstPoint.z * secondPoint.x;
}

/**
 * Checks whether a progress value lies on a segment.
 */
export function isProgressOnSegment(progress: number): boolean {
    return (
        progress >= -ROAD_GEOMETRY_EPSILON &&
        progress <= 1 + ROAD_GEOMETRY_EPSILON
    );
}

/**
 * Clamps a progress value to a segment.
 */
export function clampProgress(progress: number): number {
    return Math.max(0, Math.min(1, progress));
}
