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

/**
 * Moves a ground-plane point along a direction.
 */
export function offsetPoint(
    point: RoadPoint,
    direction: RoadPoint,
    distance: number,
): RoadPoint {
    return {
        x: point.x + direction.x * distance,
        z: point.z + direction.z * distance,
    };
}

/**
 * Checks whether both coordinates of a point are finite.
 */
export function isFiniteRoadPoint(point: RoadPoint): boolean {
    return Number.isFinite(point.x) && Number.isFinite(point.z);
}

/**
 * Returns the unit direction between two distinct ground-plane points.
 */
export function calculateUnitDirection(
    from: RoadPoint,
    to: RoadPoint,
): RoadPoint {
    const distance: number = calculateDistance(from, to);

    return {
        x: (to.x - from.x) / distance,
        z: (to.z - from.z) / distance,
    };
}

/**
 * Returns the heading from a centre point to another point.
 */
export function calculateAngle(
    centrePoint: RoadPoint,
    point: RoadPoint,
): number {
    return Math.atan2(point.z - centrePoint.z, point.x - centrePoint.x);
}

/**
 * Wraps an angle to the range from -PI to PI.
 */
export function normalizeAngle(angle: number): number {
    return Math.atan2(Math.sin(angle), Math.cos(angle));
}

/**
 * Wraps an arc sweep to the sign of its drawing direction.
 */
export function normalizeArcAngle(angle: number, clockwise: boolean): number {
    const normalizedAngle: number = Math.atan2(
        Math.sin(angle),
        Math.cos(angle),
    );

    if (clockwise) {
        return normalizedAngle > 0
            ? normalizedAngle - Math.PI * 2
            : normalizedAngle;
    }

    return normalizedAngle < 0
        ? normalizedAngle + Math.PI * 2
        : normalizedAngle;
}

/**
 * Interpolates linearly between two numbers.
 */
export function interpolateNumber(
    start: number,
    end: number,
    progress: number,
): number {
    return start + (end - start) * progress;
}

/**
 * Eases a progress value with zero slope at both ends.
 */
export function smoothStep(progress: number): number {
    return progress * progress * (3 - 2 * progress);
}

/**
 * Samples a cubic Bezier curve.
 */
export function calculateCubicBezierPoint(
    startPoint: RoadPoint,
    firstControlPoint: RoadPoint,
    secondControlPoint: RoadPoint,
    endPoint: RoadPoint,
    progress: number,
): RoadPoint {
    const inverseProgress: number = 1 - progress;

    return {
        x:
            inverseProgress ** 3 * startPoint.x +
            3 * inverseProgress ** 2 * progress * firstControlPoint.x +
            3 * inverseProgress * progress ** 2 * secondControlPoint.x +
            progress ** 3 * endPoint.x,
        z:
            inverseProgress ** 3 * startPoint.z +
            3 * inverseProgress ** 2 * progress * firstControlPoint.z +
            3 * inverseProgress * progress ** 2 * secondControlPoint.z +
            progress ** 3 * endPoint.z,
    };
}

/**
 * Returns the position of every path point as a share of the path length.
 */
export function calculatePathProgresses(
    points: readonly RoadPoint[],
): readonly number[] {
    const distances: number[] = [0];

    for (let index: number = 1; index < points.length; index += 1) {
        distances.push(
            distances[index - 1] +
                calculateDistance(points[index - 1], points[index]),
        );
    }

    const pathLength: number = distances.at(-1) ?? 0;

    return pathLength <= 0.000001
        ? distances.map(() => 0)
        : distances.map((distance: number) => distance / pathLength);
}

/**
 * Returns the length of a road path in scene metres.
 */
export function calculateRoadPathLength(points: readonly RoadPoint[]): number {
    let length: number = 0;

    for (let index: number = 0; index < points.length - 1; index += 1) {
        length += calculateDistance(points[index], points[index + 1]);
    }

    return length;
}

/**
 * Returns the point at a distance along a road path.
 */
export function getPointAtPathDistance(
    points: readonly RoadPoint[],
    targetDistance: number,
): RoadPoint {
    let travelledDistance: number = 0;

    for (let index: number = 0; index < points.length - 1; index += 1) {
        const startPoint: RoadPoint = points[index];
        const endPoint: RoadPoint = points[index + 1];
        const segmentLength: number = calculateDistance(startPoint, endPoint);
        const segmentEndDistance: number = travelledDistance + segmentLength;

        if (targetDistance <= segmentEndDistance) {
            const segmentProgress: number =
                segmentLength === 0
                    ? 0
                    : (targetDistance - travelledDistance) / segmentLength;

            return {
                x: startPoint.x + (endPoint.x - startPoint.x) * segmentProgress,
                z: startPoint.z + (endPoint.z - startPoint.z) * segmentProgress,
            };
        }

        travelledDistance = segmentEndDistance;
    }

    return points.at(-1)!;
}
