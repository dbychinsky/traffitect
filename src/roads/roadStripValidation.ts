import {
    getRoadProfileDescriptor,
    type RoadPoint,
    type RoadProfileDefinition,
} from '#/roads/model';
import { calculatePathOffsetPoint } from '#/roads/roadGeometryPrimitives';
import {
    calculatePathProgresses,
    crossProduct,
    interpolateNumber,
    smoothStep,
    subtractPoints,
} from '#/roads/roadNetworkPrimitives';

/**
 * Identifies why a sampled profile strip cannot form a safe paved surface.
 */
export type RoadStripValidationError =
    | 'invalid-coordinate'
    | 'degenerate-path'
    | 'self-intersecting-boundary'
    | 'inverted-or-degenerate-triangle';

/**
 * Describes whether sampled pavement boundaries form a valid strip.
 */
export type RoadStripValidation =
    | { readonly valid: true }
    | { readonly valid: false; readonly reason: RoadStripValidationError };

/**
 * Reports an invalid sampled asymmetric road strip.
 */
export class InvalidRoadStripError extends Error {
    constructor(readonly reason: RoadStripValidationError) {
        super(`Invalid road strip: ${reason}`);
        this.name = 'InvalidRoadStripError';
    }
}

const EPSILON: number = 0.00000001;

/**
 * Validates the exact sampled strip vertices and triangles used for rendering.
 *
 * With an end profile, the strip changes its width along the path.
 */
export function validateProfileRoadStrip(
    points: readonly RoadPoint[],
    profile: RoadProfileDefinition,
    endProfile: RoadProfileDefinition = profile,
): RoadStripValidation {
    if (
        points.some(
            (point) => !Number.isFinite(point.x) || !Number.isFinite(point.z),
        )
    ) {
        return { valid: false, reason: 'invalid-coordinate' };
    }
    if (
        points.length < 2 ||
        points.some(
            (point, index) =>
                index > 0 &&
                distanceSquared(point, points[index - 1]) <= EPSILON * EPSILON,
        )
    ) {
        return { valid: false, reason: 'degenerate-path' };
    }

    const start = getRoadProfileDescriptor(profile);
    const end = getRoadProfileDescriptor(endProfile);
    const left = createStripBoundary(
        points,
        start.leftBoundaryOffset,
        end.leftBoundaryOffset,
    );
    const right = createStripBoundary(
        points,
        start.rightBoundaryOffset,
        end.rightBoundaryOffset,
    );
    if (
        [...left, ...right].some(
            (point) => !Number.isFinite(point.x) || !Number.isFinite(point.z),
        )
    ) {
        return { valid: false, reason: 'invalid-coordinate' };
    }
    if (
        hasBoundaryIntersection(left) ||
        hasBoundaryIntersection(right) ||
        boundariesIntersect(left, right)
    ) {
        return { valid: false, reason: 'self-intersecting-boundary' };
    }
    for (let index = 0; index < points.length - 1; index += 1) {
        if (
            triangleArea(right[index], left[index], right[index + 1]) <=
                EPSILON ||
            triangleArea(left[index], left[index + 1], right[index + 1]) <=
                EPSILON
        ) {
            return { valid: false, reason: 'inverted-or-degenerate-triangle' };
        }
    }
    return { valid: true };
}

function createStripBoundary(
    points: readonly RoadPoint[],
    startOffset: number,
    endOffset: number,
): readonly RoadPoint[] {
    const progresses: readonly number[] = calculatePathProgresses(points);

    return points.map((_, index) =>
        calculatePathOffsetPoint(
            points,
            index,
            interpolateNumber(
                startOffset,
                endOffset,
                smoothStep(progresses[index]),
            ),
        ),
    );
}

function distanceSquared(first: RoadPoint, second: RoadPoint): number {
    return (first.x - second.x) ** 2 + (first.z - second.z) ** 2;
}

function triangleArea(
    first: RoadPoint,
    second: RoadPoint,
    third: RoadPoint,
): number {
    return crossProduct(
        subtractPoints(second, first),
        subtractPoints(third, first),
    );
}

function hasBoundaryIntersection(points: readonly RoadPoint[]): boolean {
    for (let first = 0; first < points.length - 1; first += 1) {
        for (let second = first + 2; second < points.length - 1; second += 1) {
            if (
                segmentsIntersect(
                    points[first],
                    points[first + 1],
                    points[second],
                    points[second + 1],
                )
            ) {
                return true;
            }
        }
    }
    return false;
}

function boundariesIntersect(
    left: readonly RoadPoint[],
    right: readonly RoadPoint[],
): boolean {
    for (let first = 0; first < left.length - 1; first += 1) {
        for (let second = 0; second < right.length - 1; second += 1) {
            if (
                segmentsIntersect(
                    left[first],
                    left[first + 1],
                    right[second],
                    right[second + 1],
                )
            ) {
                return true;
            }
        }
    }
    return false;
}

function segmentsIntersect(
    a: RoadPoint,
    b: RoadPoint,
    c: RoadPoint,
    d: RoadPoint,
): boolean {
    const abC = triangleArea(a, b, c);
    const abD = triangleArea(a, b, d);
    const cdA = triangleArea(c, d, a);
    const cdB = triangleArea(c, d, b);
    if (
        ((abC > EPSILON && abD < -EPSILON) ||
            (abC < -EPSILON && abD > EPSILON)) &&
        ((cdA > EPSILON && cdB < -EPSILON) || (cdA < -EPSILON && cdB > EPSILON))
    ) {
        return true;
    }
    return (
        (Math.abs(abC) <= EPSILON && isOnSegment(a, b, c)) ||
        (Math.abs(abD) <= EPSILON && isOnSegment(a, b, d)) ||
        (Math.abs(cdA) <= EPSILON && isOnSegment(c, d, a)) ||
        (Math.abs(cdB) <= EPSILON && isOnSegment(c, d, b))
    );
}

function isOnSegment(a: RoadPoint, b: RoadPoint, point: RoadPoint): boolean {
    return (
        point.x >= Math.min(a.x, b.x) - EPSILON &&
        point.x <= Math.max(a.x, b.x) + EPSILON &&
        point.z >= Math.min(a.z, b.z) - EPSILON &&
        point.z <= Math.max(a.z, b.z) + EPSILON
    );
}
