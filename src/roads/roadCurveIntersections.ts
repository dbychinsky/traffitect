import type { RoadPoint, RoadSegmentId } from '#/roads/model';
import {
    calculateDistance,
    clampProgress,
    crossProduct,
    dotProduct,
    interpolatePoint,
    isProgressOnSegment,
    isSamePoint,
    ROAD_GEOMETRY_EPSILON as GEOMETRY_EPSILON,
    subtractPoints,
} from '#/roads/roadNetworkPrimitives';

export interface CurveStraightCrossing {
    readonly point: RoadPoint;
    readonly progress: number;
}

export interface QuadraticCurve {
    readonly startPoint: RoadPoint;
    readonly controlPoint: RoadPoint;
    readonly endPoint: RoadPoint;
}

export interface SegmentCrossing {
    readonly point: RoadPoint;
    readonly candidateProgress: number;
    readonly segmentId: RoadSegmentId;
    readonly segmentProgress: number;
}

export function hasQuadraticCurveOverlap(
    candidate: QuadraticCurve,
    existing: QuadraticCurve,
    segmentId: RoadSegmentId,
): boolean {
    const boundaries: readonly SegmentCrossing[] = [
        ...findCurveEndpointCrossings(candidate, existing, segmentId),
    ].sort(
        (first, second) => first.candidateProgress - second.candidateProgress,
    );
    const start: SegmentCrossing | undefined = boundaries[0];
    const end: SegmentCrossing | undefined = boundaries.at(-1);

    if (
        start === undefined ||
        end === undefined ||
        isSamePoint(start.point, end.point)
    ) {
        return false;
    }

    // Shared endpoints and a shared parametric midpoint define the same
    // quadratic interval.
    return isSamePoint(
        getQuadraticCurvePoint(
            candidate,
            (start.candidateProgress + end.candidateProgress) / 2,
        ),
        getQuadraticCurvePoint(
            existing,
            (start.segmentProgress + end.segmentProgress) / 2,
        ),
    );
}

export function getCollinearCurveExtent(
    curve: QuadraticCurve,
): readonly [RoadPoint, RoadPoint] | null {
    const direction: RoadPoint = subtractPoints(
        curve.endPoint,
        curve.startPoint,
    );
    const controlOffset: RoadPoint = subtractPoints(
        curve.controlPoint,
        curve.startPoint,
    );
    const lengthSquared: number = dotProduct(direction, direction);

    if (lengthSquared === 0) {
        return [curve.startPoint, getQuadraticCurvePoint(curve, 0.5)];
    }

    if (
        Math.abs(crossProduct(direction, controlOffset)) >
        GEOMETRY_EPSILON * Math.sqrt(lengthSquared)
    ) {
        return null;
    }

    const controlProgress: number =
        dotProduct(controlOffset, direction) / lengthSquared;

    if (controlProgress >= 0 && controlProgress <= 1) {
        return [curve.startPoint, curve.endPoint];
    }

    const turningPoint: RoadPoint = getQuadraticCurvePoint(
        curve,
        controlProgress / (2 * controlProgress - 1),
    );

    return controlProgress < 0
        ? [turningPoint, curve.endPoint]
        : [curve.startPoint, turningPoint];
}

export function findQuadraticLineCrossings(
    curve: QuadraticCurve,
    lineStart: RoadPoint,
    lineEnd: RoadPoint,
): readonly CurveStraightCrossing[] {
    const lineDirection: RoadPoint = subtractPoints(lineEnd, lineStart);
    const quadratic: RoadPoint = {
        x: curve.startPoint.x - 2 * curve.controlPoint.x + curve.endPoint.x,
        z: curve.startPoint.z - 2 * curve.controlPoint.z + curve.endPoint.z,
    };
    const linear: RoadPoint = {
        x: 2 * (curve.controlPoint.x - curve.startPoint.x),
        z: 2 * (curve.controlPoint.z - curve.startPoint.z),
    };
    const constant: RoadPoint = subtractPoints(curve.startPoint, lineStart);
    const roots: readonly number[] = solveQuadraticEquation(
        crossProduct(quadratic, lineDirection),
        crossProduct(linear, lineDirection),
        crossProduct(constant, lineDirection),
    );

    return deduplicateCurveCrossings(
        roots.flatMap((root) => {
            if (!isProgressOnSegment(root)) {
                return [];
            }
            const progress: number = clampProgress(root);
            const point: RoadPoint = getQuadraticCurvePoint(curve, progress);
            const lineProgress: number =
                dotProduct(subtractPoints(point, lineStart), lineDirection) /
                dotProduct(lineDirection, lineDirection);

            return lineProgress >= -GEOMETRY_EPSILON &&
                lineProgress <= 1 + GEOMETRY_EPSILON
                ? [{ point, progress }]
                : [];
        }),
    );
}

function solveQuadraticEquation(
    quadratic: number,
    linear: number,
    constant: number,
): readonly number[] {
    if (Math.abs(quadratic) <= GEOMETRY_EPSILON) {
        return Math.abs(linear) <= GEOMETRY_EPSILON ? [] : [-constant / linear];
    }

    const discriminant: number = linear * linear - 4 * quadratic * constant;

    if (discriminant < -GEOMETRY_EPSILON) {
        return [];
    }

    const root: number = Math.sqrt(Math.max(0, discriminant));

    return [
        (-linear - root) / (2 * quadratic),
        (-linear + root) / (2 * quadratic),
    ];
}

function deduplicateCurveCrossings(
    crossings: readonly CurveStraightCrossing[],
): readonly CurveStraightCrossing[] {
    const sortedCrossings: readonly CurveStraightCrossing[] = [
        ...crossings,
    ].sort((first, second) => first.progress - second.progress);

    return sortedCrossings.filter(
        (crossing, index) =>
            index === 0 ||
            Math.abs(crossing.progress - sortedCrossings[index - 1].progress) >
                GEOMETRY_EPSILON,
    );
}

export function splitQuadraticCurve(
    curve: QuadraticCurve,
    progresses: readonly number[],
): readonly QuadraticCurve[] {
    const curves: QuadraticCurve[] = [];
    let remainingCurve: QuadraticCurve = curve;
    let previousProgress: number = 0;

    for (const progress of progresses) {
        const relativeProgress: number =
            (progress - previousProgress) / (1 - previousProgress);
        const [firstCurve, secondCurve] = splitQuadraticCurveAt(
            remainingCurve,
            relativeProgress,
        );

        curves.push(firstCurve);
        remainingCurve = secondCurve;
        previousProgress = progress;
    }

    curves.push(remainingCurve);

    return curves;
}

export function splitQuadraticCurveAt(
    curve: QuadraticCurve,
    progress: number,
): readonly [QuadraticCurve, QuadraticCurve] {
    const startControlPoint: RoadPoint = interpolatePoint(
        curve.startPoint,
        curve.controlPoint,
        progress,
    );
    const controlEndPoint: RoadPoint = interpolatePoint(
        curve.controlPoint,
        curve.endPoint,
        progress,
    );
    const splitPoint: RoadPoint = interpolatePoint(
        startControlPoint,
        controlEndPoint,
        progress,
    );

    return [
        {
            startPoint: curve.startPoint,
            controlPoint: startControlPoint,
            endPoint: splitPoint,
        },
        {
            startPoint: splitPoint,
            controlPoint: controlEndPoint,
            endPoint: curve.endPoint,
        },
    ];
}

export function getQuadraticCurvePoint(
    curve: QuadraticCurve,
    progress: number,
): RoadPoint {
    const inverseProgress: number = 1 - progress;

    return {
        x:
            inverseProgress ** 2 * curve.startPoint.x +
            2 * inverseProgress * progress * curve.controlPoint.x +
            progress ** 2 * curve.endPoint.x,
        z:
            inverseProgress ** 2 * curve.startPoint.z +
            2 * inverseProgress * progress * curve.controlPoint.z +
            progress ** 2 * curve.endPoint.z,
    };
}

export function projectPointOntoCurve(
    curve: QuadraticCurve,
    point: RoadPoint,
): CurveStraightCrossing {
    const a: RoadPoint = {
        x: curve.startPoint.x - 2 * curve.controlPoint.x + curve.endPoint.x,
        z: curve.startPoint.z - 2 * curve.controlPoint.z + curve.endPoint.z,
    };
    const b: RoadPoint = {
        x: 2 * (curve.controlPoint.x - curve.startPoint.x),
        z: 2 * (curve.controlPoint.z - curve.startPoint.z),
    };
    const c: RoadPoint = subtractPoints(curve.startPoint, point);
    const coefficients: readonly [number, number, number, number] = [
        2 * dotProduct(a, a),
        3 * dotProduct(a, b),
        dotProduct(b, b) + 2 * dotProduct(a, c),
        dotProduct(b, c),
    ];
    const candidates: readonly number[] = [
        0,
        ...findUnitCubicRoots(coefficients),
        1,
    ];
    return candidates
        .map((progress) => ({
            progress,
            point: getQuadraticCurvePoint(curve, progress),
        }))
        .reduce((nearest, candidate) =>
            calculateDistance(candidate.point, point) <
            calculateDistance(nearest.point, point)
                ? candidate
                : nearest,
        );
}

function findUnitCubicRoots(
    coefficients: readonly [number, number, number, number],
): readonly number[] {
    const [a, b, c, d] = coefficients;
    if (Math.abs(a) <= GEOMETRY_EPSILON) {
        return solveQuadraticEquation(b, c, d)
            .filter(isProgressOnSegment)
            .map(clampProgress);
    }
    const boundaries: number[] = [
        0,
        ...solveQuadraticEquation(3 * a, 2 * b, c)
            .filter((t) => t > 0 && t < 1)
            .sort((x, y) => x - y),
        1,
    ];
    const value: (t: number) => number = (t: number): number =>
        ((a * t + b) * t + c) * t + d;
    const roots: number[] = boundaries.filter(
        (t) => Math.abs(value(t)) < GEOMETRY_EPSILON,
    );
    for (let index: number = 1; index < boundaries.length; index += 1) {
        let low: number = boundaries[index - 1];
        let high: number = boundaries[index];
        if (value(low) * value(high) >= 0) {
            continue;
        }
        for (let iteration: number = 0; iteration < 48; iteration += 1) {
            const middle: number = (low + high) / 2;
            if (value(low) * value(middle) <= 0) {
                high = middle;
            } else {
                low = middle;
            }
        }
        roots.push((low + high) / 2);
    }
    return roots;
}

export function findCurveEndpointCrossings(
    candidate: QuadraticCurve,
    existing: QuadraticCurve,
    segmentId: RoadSegmentId,
): readonly SegmentCrossing[] {
    const crossings: SegmentCrossing[] = [];
    for (const progress of [0, 1]) {
        const point: RoadPoint = getQuadraticCurvePoint(candidate, progress);
        const projected: CurveStraightCrossing = projectPointOntoCurve(
            existing,
            point,
        );
        if (isSamePoint(point, projected.point)) {
            crossings.push({
                point,
                candidateProgress: progress,
                segmentId,
                segmentProgress: projected.progress,
            });
        }
        const existingPoint: RoadPoint = getQuadraticCurvePoint(
            existing,
            progress,
        );
        const projectedCandidate: CurveStraightCrossing = projectPointOntoCurve(
            candidate,
            existingPoint,
        );
        if (isSamePoint(existingPoint, projectedCandidate.point)) {
            crossings.push({
                point: existingPoint,
                candidateProgress: projectedCandidate.progress,
                segmentId,
                segmentProgress: progress,
            });
        }
    }
    return crossings;
}
