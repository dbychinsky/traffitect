import type { RoadPoint } from '#/roads/model';
import type { RoadSegment } from '#/roads/network';
import {
    getQuadraticCurvePoint,
    projectPointOntoCurve,
    splitQuadraticCurveAt,
    type QuadraticCurve,
} from '#/roads/roadCurveIntersections';
import {
    calculateDistance,
    clampProgress,
    dotProduct,
    normalizeRoadPoint,
    projectPointOntoSegment,
    ROAD_GEOMETRY_EPSILON as GEOMETRY_EPSILON,
    subtractPoints,
    interpolatePoint,
} from '#/roads/roadNetworkPrimitives';

const CURVE_LENGTH_SUBDIVISIONS: number = 32;

export function projectPointOntoRoadSegment(
    segment: RoadSegment,
    points: readonly [RoadPoint, RoadPoint],
    pointerPoint: RoadPoint,
): { readonly point: RoadPoint; readonly progress: number } {
    if (segment.controlPoint === undefined) {
        const point: RoadPoint = projectPointOntoSegment(
            pointerPoint,
            points[0],
            points[1],
        );
        const direction: RoadPoint = subtractPoints(points[1], points[0]);
        const progress: number = clampProgress(
            dotProduct(subtractPoints(point, points[0]), direction) /
                dotProduct(direction, direction),
        );

        return { point, progress };
    }

    return projectPointOntoCurve(
        {
            startPoint: points[0],
            controlPoint: segment.controlPoint,
            endPoint: points[1],
        },
        pointerPoint,
    );
}

export function getRoadSegmentDirection(
    segment: RoadSegment,
    points: readonly [RoadPoint, RoadPoint],
    progress: number,
): RoadPoint {
    if (segment.controlPoint === undefined) {
        return normalizeRoadPoint(subtractPoints(points[1], points[0]));
    }

    const firstTangent: RoadPoint = subtractPoints(
        segment.controlPoint,
        points[0],
    );
    const secondTangent: RoadPoint = subtractPoints(
        points[1],
        segment.controlPoint,
    );
    const tangent: RoadPoint = {
        x: (1 - progress) * firstTangent.x + progress * secondTangent.x,
        z: (1 - progress) * firstTangent.z + progress * secondTangent.z,
    };

    return Math.hypot(tangent.x, tangent.z) <= GEOMETRY_EPSILON
        ? normalizeRoadPoint(subtractPoints(points[1], points[0]))
        : normalizeRoadPoint(tangent);
}

export function calculateRoadSegmentPathLength(
    segment: RoadSegment,
    points: readonly [RoadPoint, RoadPoint],
): number {
    if (segment.controlPoint === undefined) {
        return calculateDistance(points[0], points[1]);
    }

    return calculateQuadraticCurveLength({
        startPoint: points[0],
        controlPoint: segment.controlPoint,
        endPoint: points[1],
    });
}

export function calculateRoadDistanceAtProgress(
    segment: RoadSegment,
    points: readonly [RoadPoint, RoadPoint],
    progress: number,
): number {
    if (segment.controlPoint === undefined) {
        return calculateDistance(points[0], points[1]) * progress;
    }

    return calculateQuadraticCurveLength(
        {
            startPoint: points[0],
            controlPoint: segment.controlPoint,
            endPoint: points[1],
        },
        progress,
    );
}

export function getRoadProgressAtDistance(
    segment: RoadSegment,
    points: readonly [RoadPoint, RoadPoint],
    distance: number,
): number {
    const pathLength: number = calculateRoadSegmentPathLength(segment, points);
    const targetDistance: number = Math.max(0, Math.min(pathLength, distance));

    if (segment.controlPoint === undefined || targetDistance === 0) {
        return pathLength === 0 ? 0 : targetDistance / pathLength;
    }

    const curve: QuadraticCurve = {
        startPoint: points[0],
        controlPoint: segment.controlPoint,
        endPoint: points[1],
    };
    let previousPoint: RoadPoint = getQuadraticCurvePoint(curve, 0);
    let travelledDistance: number = 0;

    for (
        let index: number = 1;
        index <= CURVE_LENGTH_SUBDIVISIONS;
        index += 1
    ) {
        const progress: number = index / CURVE_LENGTH_SUBDIVISIONS;
        const currentPoint: RoadPoint = getQuadraticCurvePoint(curve, progress);
        const sectionLength: number = calculateDistance(
            previousPoint,
            currentPoint,
        );

        if (travelledDistance + sectionLength >= targetDistance) {
            const sectionProgress: number =
                sectionLength === 0
                    ? 0
                    : (targetDistance - travelledDistance) / sectionLength;
            return (index - 1 + sectionProgress) / CURVE_LENGTH_SUBDIVISIONS;
        }

        travelledDistance += sectionLength;
        previousPoint = currentPoint;
    }

    return 1;
}

export function getRetainedRoadRange(
    clickProgress: number,
    boundaryProgress: number,
    isRemovingTowardStart: boolean,
): readonly [number, number] {
    if (isRemovingTowardStart) {
        return clickProgress >= 1 - GEOMETRY_EPSILON
            ? [0, boundaryProgress]
            : [clickProgress, 1];
    }

    return clickProgress <= GEOMETRY_EPSILON
        ? [boundaryProgress, 1]
        : [0, clickProgress];
}

export function getRoadSegmentPointAtProgress(
    segment: RoadSegment,
    points: readonly [RoadPoint, RoadPoint],
    progress: number,
): RoadPoint {
    return segment.controlPoint === undefined
        ? interpolatePoint(points[0], points[1], progress)
        : getQuadraticCurvePoint(
              {
                  startPoint: points[0],
                  controlPoint: segment.controlPoint,
                  endPoint: points[1],
              },
              progress,
          );
}

export function calculateQuadraticCurveLength(
    curve: QuadraticCurve,
    endProgress: number = 1,
): number {
    let length: number = 0;
    let previousPoint: RoadPoint = getQuadraticCurvePoint(curve, 0);
    const endIndex: number = Math.ceil(endProgress * CURVE_LENGTH_SUBDIVISIONS);

    for (let index: number = 1; index <= endIndex; index += 1) {
        const progress: number = Math.min(
            endProgress,
            index / CURVE_LENGTH_SUBDIVISIONS,
        );
        const currentPoint: RoadPoint = getQuadraticCurvePoint(curve, progress);
        length += calculateDistance(previousPoint, currentPoint);
        previousPoint = currentPoint;
    }

    return length;
}

export function getQuadraticCurveSubcurve(
    curve: QuadraticCurve,
    startProgress: number,
    endProgress: number,
): QuadraticCurve {
    const [beforeEnd] = splitQuadraticCurveAt(curve, endProgress);

    if (startProgress <= GEOMETRY_EPSILON) {
        return beforeEnd;
    }

    const relativeStart: number = startProgress / endProgress;
    return splitQuadraticCurveAt(beforeEnd, relativeStart)[1];
}
