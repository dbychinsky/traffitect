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

/**
 * Describes a curve crossing with a straight line and its progress on both.
 */
export interface CurveLineCrossing extends CurveStraightCrossing {
    readonly lineProgress: number;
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
): readonly CurveLineCrossing[] {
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
                ? [
                      {
                          lineProgress: clampProgress(lineProgress),
                          point,
                          progress,
                      },
                  ]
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

function deduplicateCurveCrossings<TCrossing extends CurveStraightCrossing>(
    crossings: readonly TCrossing[],
): readonly TCrossing[] {
    const sortedCrossings: readonly TCrossing[] = [...crossings].sort(
        (first, second) => first.progress - second.progress,
    );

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

const CURVE_CROSSING_SAMPLES: number = 64;
const CURVE_CROSSING_REFINEMENT_STEPS: number = 8;

/**
 * Finds proper crossings where the interiors of two quadratic curves meet.
 *
 * Both curves are sampled into polylines to locate candidate crossings. Each
 * candidate is refined with Newton iterations on the exact curves. Crossings
 * at a curve end are left to `findCurveEndpointCrossings`.
 */
export function findQuadraticCurveCrossings(
    candidate: QuadraticCurve,
    existing: QuadraticCurve,
    segmentId: RoadSegmentId,
): readonly SegmentCrossing[] {
    const crossings: SegmentCrossing[] = [];

    for (let first: number = 0; first < CURVE_CROSSING_SAMPLES; first += 1) {
        const candidateStart: RoadPoint = getQuadraticCurvePoint(
            candidate,
            first / CURVE_CROSSING_SAMPLES,
        );
        const candidateEnd: RoadPoint = getQuadraticCurvePoint(
            candidate,
            (first + 1) / CURVE_CROSSING_SAMPLES,
        );

        for (
            let second: number = 0;
            second < CURVE_CROSSING_SAMPLES;
            second += 1
        ) {
            const existingStart: RoadPoint = getQuadraticCurvePoint(
                existing,
                second / CURVE_CROSSING_SAMPLES,
            );
            const existingEnd: RoadPoint = getQuadraticCurvePoint(
                existing,
                (second + 1) / CURVE_CROSSING_SAMPLES,
            );
            const hit: readonly [number, number] | null =
                intersectSampledSegments(
                    candidateStart,
                    candidateEnd,
                    existingStart,
                    existingEnd,
                );

            if (hit === null) {
                continue;
            }

            const refined: readonly [number, number] | null =
                refineCurveCrossing(
                    candidate,
                    existing,
                    (first + hit[0]) / CURVE_CROSSING_SAMPLES,
                    (second + hit[1]) / CURVE_CROSSING_SAMPLES,
                );

            if (refined === null) {
                continue;
            }

            const point: RoadPoint = getQuadraticCurvePoint(
                candidate,
                refined[0],
            );

            if (!crossings.some((item) => isSamePoint(item.point, point))) {
                crossings.push({
                    point,
                    candidateProgress: refined[0],
                    segmentId,
                    segmentProgress: refined[1],
                });
            }
        }
    }

    return crossings;
}

function intersectSampledSegments(
    firstStart: RoadPoint,
    firstEnd: RoadPoint,
    secondStart: RoadPoint,
    secondEnd: RoadPoint,
): readonly [number, number] | null {
    const firstDirection: RoadPoint = subtractPoints(firstEnd, firstStart);
    const secondDirection: RoadPoint = subtractPoints(secondEnd, secondStart);
    const denominator: number = crossProduct(firstDirection, secondDirection);

    if (Math.abs(denominator) <= GEOMETRY_EPSILON) {
        return null;
    }

    const offset: RoadPoint = subtractPoints(secondStart, firstStart);
    const firstProgress: number =
        crossProduct(offset, secondDirection) / denominator;
    const secondProgress: number =
        crossProduct(offset, firstDirection) / denominator;

    return firstProgress >= 0 &&
        firstProgress < 1 &&
        secondProgress >= 0 &&
        secondProgress < 1
        ? [firstProgress, secondProgress]
        : null;
}

function refineCurveCrossing(
    candidate: QuadraticCurve,
    existing: QuadraticCurve,
    initialCandidate: number,
    initialExisting: number,
): readonly [number, number] | null {
    let candidateProgress: number = initialCandidate;
    let existingProgress: number = initialExisting;

    for (
        let step: number = 0;
        step < CURVE_CROSSING_REFINEMENT_STEPS;
        step += 1
    ) {
        const difference: RoadPoint = subtractPoints(
            getQuadraticCurvePoint(candidate, candidateProgress),
            getQuadraticCurvePoint(existing, existingProgress),
        );
        const candidateTangent: RoadPoint = getQuadraticCurveTangent(
            candidate,
            candidateProgress,
        );
        const existingTangent: RoadPoint = getQuadraticCurveTangent(
            existing,
            existingProgress,
        );
        const determinant: number = crossProduct(
            candidateTangent,
            existingTangent,
        );

        if (Math.abs(determinant) <= GEOMETRY_EPSILON) {
            break;
        }

        // Solves candidateTangent * dt - existingTangent * ds = -difference.
        candidateProgress +=
            crossProduct(existingTangent, difference) / determinant;
        existingProgress +=
            crossProduct(candidateTangent, difference) / determinant;
    }

    const residual: number = calculateDistance(
        getQuadraticCurvePoint(candidate, candidateProgress),
        getQuadraticCurvePoint(existing, existingProgress),
    );

    return residual <= GEOMETRY_EPSILON &&
        candidateProgress > GEOMETRY_EPSILON &&
        candidateProgress < 1 - GEOMETRY_EPSILON &&
        existingProgress > GEOMETRY_EPSILON &&
        existingProgress < 1 - GEOMETRY_EPSILON
        ? [candidateProgress, existingProgress]
        : null;
}

function getQuadraticCurveTangent(
    curve: QuadraticCurve,
    progress: number,
): RoadPoint {
    return {
        x:
            2 * (1 - progress) * (curve.controlPoint.x - curve.startPoint.x) +
            2 * progress * (curve.endPoint.x - curve.controlPoint.x),
        z:
            2 * (1 - progress) * (curve.controlPoint.z - curve.startPoint.z) +
            2 * progress * (curve.endPoint.z - curve.controlPoint.z),
    };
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
