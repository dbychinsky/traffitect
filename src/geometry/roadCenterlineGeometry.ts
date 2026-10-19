import {
    createCubicBezierArcLengthLookup,
    evaluateCubicBezier,
    evaluateCubicBezierDerivative,
    evaluateCubicBezierTangent,
    flattenCubicBezier,
    projectPointOntoCubicBezier,
    type CubicBezierCurve,
    type CurveGeometryOptions,
} from '#/geometry/cubicBezier';
import type { RoadSegment, WorldPoint } from '#/geometry/roadGeometryTypes';

const GEOMETRY_EPSILON = 1e-9;

/** Resolved planar source geometry for one road segment. */
export type CenterlineGeometry =
    | {
          readonly kind: 'straight';
          readonly start: WorldPoint;
          readonly end: WorldPoint;
      }
    | { readonly kind: 'cubic-bezier'; readonly curve: CubicBezierCurve };

/** One centerline sample with the source parameter retained. */
export interface CenterlineSample {
    readonly position: WorldPoint;
    readonly parameter: number;
}

/** A point intersection with normalized parameters on both source geometries. */
export interface CenterlineIntersection {
    readonly position: WorldPoint;
    readonly firstParameter: number;
    readonly secondParameter: number;
}

/** Resolves a source segment into straight or cubic centerline geometry. */
export function resolveCenterlineGeometry(
    segment: RoadSegment,
    start: WorldPoint,
    end: WorldPoint,
): CenterlineGeometry {
    if (segment.geometry?.kind !== 'cubic-bezier') {
        return { kind: 'straight', start, end };
    }
    return {
        kind: 'cubic-bezier',
        curve: {
            start,
            startControl: segment.geometry.startControl,
            endControl: segment.geometry.endControl,
            end,
        },
    };
}

/** Returns deterministic centerline samples for corridor and topology work. */
export function flattenCenterline(
    geometry: CenterlineGeometry,
    options: CurveGeometryOptions = {},
): readonly CenterlineSample[] {
    if (geometry.kind === 'straight') {
        return [
            { position: geometry.start, parameter: 0 },
            { position: geometry.end, parameter: 1 },
        ];
    }
    return flattenCubicBezier(geometry.curve, options);
}

/** Projects a point onto the actual straight or cubic centerline. */
export function projectPointOntoCenterline(
    geometry: CenterlineGeometry,
    point: WorldPoint,
    options: CurveGeometryOptions = {},
): {
    readonly position: WorldPoint;
    readonly parameter: number;
    readonly distanceSquared: number;
} {
    if (geometry.kind === 'cubic-bezier') {
        return projectPointOntoCubicBezier(geometry.curve, point, options);
    }
    const direction = subtract(geometry.end, geometry.start);
    const lengthSquared = dot(direction, direction);
    const parameter =
        lengthSquared <= GEOMETRY_EPSILON
            ? 0
            : clamp(
                  dot(subtract(point, geometry.start), direction) /
                      lengthSquared,
                  0,
                  1,
              );
    const position = interpolate(geometry.start, geometry.end, parameter);
    return {
        position,
        parameter,
        distanceSquared: distanceSquared(point, position),
    };
}

/** Returns a physical centerline point at a normalized source parameter. */
export function evaluateCenterline(
    geometry: CenterlineGeometry,
    parameter: number,
): WorldPoint {
    return geometry.kind === 'straight'
        ? interpolate(geometry.start, geometry.end, parameter)
        : evaluateCubicBezier(geometry.curve, parameter);
}

/** Returns a finite unit tangent, using a chord for straight geometry. */
export function tangentOfCenterline(
    geometry: CenterlineGeometry,
    parameter: number,
): WorldPoint | undefined {
    if (geometry.kind === 'straight') {
        return normalize(subtract(geometry.end, geometry.start));
    }
    return evaluateCubicBezierTangent(geometry.curve, parameter);
}

/** Returns the unnormalized parameter derivative for stable intersection refinement. */
export function derivativeOfCenterline(
    geometry: CenterlineGeometry,
    parameter: number,
): WorldPoint {
    if (geometry.kind === 'straight') {
        return subtract(geometry.end, geometry.start);
    }
    return evaluateCubicBezierDerivative(geometry.curve, parameter);
}

/** Finds all deduplicated point intersections between source centerlines. */
export function intersectCenterlines(
    first: CenterlineGeometry,
    second: CenterlineGeometry,
    options: CurveGeometryOptions = {},
): readonly CenterlineIntersection[] {
    const firstSamples = flattenCenterline(first, options);
    const secondSamples = flattenCenterline(second, options);
    const intersections: CenterlineIntersection[] = [];
    for (
        let firstIndex = 1;
        firstIndex < firstSamples.length;
        firstIndex += 1
    ) {
        for (
            let secondIndex = 1;
            secondIndex < secondSamples.length;
            secondIndex += 1
        ) {
            const hit = intersectLines(
                firstSamples[firstIndex - 1]!,
                firstSamples[firstIndex]!,
                secondSamples[secondIndex - 1]!,
                secondSamples[secondIndex]!,
            );
            if (hit === undefined) {
                continue;
            }
            const refined = refineIntersection(
                first,
                second,
                hit.firstParameter,
                hit.secondParameter,
            );
            if (
                !intersections.some((existing) =>
                    isSameIntersection(existing, refined),
                )
            ) {
                intersections.push(refined);
            }
        }
    }
    return intersections.sort(compareIntersections);
}

/** Detects self-crossing or overlapping non-adjacent pieces of a cubic source. */
export function hasCenterlineSelfIntersection(
    geometry: CenterlineGeometry,
    options: CurveGeometryOptions = {},
): boolean {
    if (geometry.kind === 'straight') {
        return false;
    }
    const samples = flattenCenterline(geometry, options);
    for (let firstIndex = 1; firstIndex < samples.length - 1; firstIndex += 1) {
        for (
            let secondIndex = firstIndex + 2;
            secondIndex < samples.length;
            secondIndex += 1
        ) {
            if (
                intersectLines(
                    samples[firstIndex - 1]!,
                    samples[firstIndex]!,
                    samples[secondIndex - 1]!,
                    samples[secondIndex]!,
                ) !== undefined
            ) {
                return true;
            }
        }
    }
    return false;
}

/** Detects positive-length collinear overlap between two centerline sources. */
export function hasCenterlineOverlap(
    first: CenterlineGeometry,
    second: CenterlineGeometry,
    options: CurveGeometryOptions = {},
): boolean {
    const firstSamples = flattenCenterline(first, options);
    const secondSamples = flattenCenterline(second, options);
    for (
        let firstIndex = 1;
        firstIndex < firstSamples.length;
        firstIndex += 1
    ) {
        for (
            let secondIndex = 1;
            secondIndex < secondSamples.length;
            secondIndex += 1
        ) {
            if (
                hasPositiveCollinearOverlap(
                    firstSamples[firstIndex - 1]!.position,
                    firstSamples[firstIndex]!.position,
                    secondSamples[secondIndex - 1]!.position,
                    secondSamples[secondIndex]!.position,
                )
            ) {
                return true;
            }
        }
    }
    return false;
}

/** Returns physical arc length using the same deterministic curve sampling. */
export function calculateCenterlineLength(
    geometry: CenterlineGeometry,
    options: CurveGeometryOptions = {},
): number {
    if (geometry.kind === 'straight') {
        return Math.sqrt(distanceSquared(geometry.start, geometry.end));
    }
    return createCubicBezierArcLengthLookup(geometry.curve, options)
        .totalLength;
}

function intersectLines(
    firstStart: CenterlineSample,
    firstEnd: CenterlineSample,
    secondStart: CenterlineSample,
    secondEnd: CenterlineSample,
): CenterlineIntersection | undefined {
    const firstDirection = subtract(firstEnd.position, firstStart.position);
    const secondDirection = subtract(secondEnd.position, secondStart.position);
    const denominator = cross(firstDirection, secondDirection);
    if (Math.abs(denominator) <= GEOMETRY_EPSILON) {
        return undefined;
    }
    const offset = subtract(secondStart.position, firstStart.position);
    const firstProgress = cross(offset, secondDirection) / denominator;
    const secondProgress = cross(offset, firstDirection) / denominator;
    if (!isUnitInterval(firstProgress) || !isUnitInterval(secondProgress)) {
        return undefined;
    }
    return {
        position: interpolate(
            firstStart.position,
            firstEnd.position,
            firstProgress,
        ),
        firstParameter: interpolateNumber(
            firstStart.parameter,
            firstEnd.parameter,
            firstProgress,
        ),
        secondParameter: interpolateNumber(
            secondStart.parameter,
            secondEnd.parameter,
            secondProgress,
        ),
    };
}

function refineIntersection(
    first: CenterlineGeometry,
    second: CenterlineGeometry,
    firstParameter: number,
    secondParameter: number,
): CenterlineIntersection {
    let firstParameterValue = firstParameter;
    let secondParameterValue = secondParameter;
    for (let iteration = 0; iteration < 8; iteration += 1) {
        const firstPosition = evaluateCenterline(first, firstParameterValue);
        const secondPosition = evaluateCenterline(second, secondParameterValue);
        const firstDerivative = derivativeOfCenterline(
            first,
            firstParameterValue,
        );
        const secondDerivative = derivativeOfCenterline(
            second,
            secondParameterValue,
        );
        if (
            Math.hypot(firstDerivative.x, firstDerivative.z) <=
                GEOMETRY_EPSILON ||
            Math.hypot(secondDerivative.x, secondDerivative.z) <=
                GEOMETRY_EPSILON
        ) {
            break;
        }
        const determinant = cross(firstDerivative, secondDerivative);
        if (Math.abs(determinant) <= GEOMETRY_EPSILON) {
            break;
        }
        const delta = subtract(secondPosition, firstPosition);
        firstParameterValue = clamp(
            firstParameterValue + cross(delta, secondDerivative) / determinant,
            0,
            1,
        );
        secondParameterValue = clamp(
            secondParameterValue + cross(delta, firstDerivative) / determinant,
            0,
            1,
        );
    }
    const firstPosition = evaluateCenterline(first, firstParameterValue);
    const secondPosition = evaluateCenterline(second, secondParameterValue);
    return {
        position: midpoint(firstPosition, secondPosition),
        firstParameter: firstParameterValue,
        secondParameter: secondParameterValue,
    };
}

function isSameIntersection(
    first: CenterlineIntersection,
    second: CenterlineIntersection,
): boolean {
    return (
        (Math.abs(first.firstParameter - second.firstParameter) <= 1e-7 &&
            Math.abs(first.secondParameter - second.secondParameter) <= 1e-7) ||
        distanceSquared(first.position, second.position) <= 1e-12
    );
}

function hasPositiveCollinearOverlap(
    firstStart: WorldPoint,
    firstEnd: WorldPoint,
    secondStart: WorldPoint,
    secondEnd: WorldPoint,
): boolean {
    const firstDirection = subtract(firstEnd, firstStart);
    const secondDirection = subtract(secondEnd, secondStart);
    if (
        Math.abs(cross(firstDirection, secondDirection)) > GEOMETRY_EPSILON ||
        Math.abs(cross(subtract(secondStart, firstStart), firstDirection)) >
            GEOMETRY_EPSILON
    ) {
        return false;
    }
    const axis =
        Math.abs(firstDirection.x) >= Math.abs(firstDirection.z) ? 'x' : 'z';
    const firstValues = [firstStart[axis], firstEnd[axis]].sort(
        (a, b) => a - b,
    );
    const secondValues = [secondStart[axis], secondEnd[axis]].sort(
        (a, b) => a - b,
    );
    return (
        Math.min(firstValues[1]!, secondValues[1]!) -
            Math.max(firstValues[0]!, secondValues[0]!) >
        GEOMETRY_EPSILON
    );
}

function compareIntersections(
    first: CenterlineIntersection,
    second: CenterlineIntersection,
): number {
    return (
        first.firstParameter - second.firstParameter ||
        first.secondParameter - second.secondParameter
    );
}

function interpolate(
    start: WorldPoint,
    end: WorldPoint,
    parameter: number,
): WorldPoint {
    return {
        x: start.x + (end.x - start.x) * parameter,
        z: start.z + (end.z - start.z) * parameter,
    };
}

function midpoint(first: WorldPoint, second: WorldPoint): WorldPoint {
    return { x: (first.x + second.x) / 2, z: (first.z + second.z) / 2 };
}

function subtract(first: WorldPoint, second: WorldPoint): WorldPoint {
    return { x: first.x - second.x, z: first.z - second.z };
}

function dot(first: WorldPoint, second: WorldPoint): number {
    return first.x * second.x + first.z * second.z;
}

function cross(first: WorldPoint, second: WorldPoint): number {
    return first.x * second.z - first.z * second.x;
}

function normalize(point: WorldPoint): WorldPoint | undefined {
    const length = Math.hypot(point.x, point.z);
    return length <= GEOMETRY_EPSILON
        ? undefined
        : { x: point.x / length, z: point.z / length };
}

function distanceSquared(first: WorldPoint, second: WorldPoint): number {
    return (first.x - second.x) ** 2 + (first.z - second.z) ** 2;
}

function interpolateNumber(
    first: number,
    second: number,
    progress: number,
): number {
    return first + (second - first) * progress;
}

function isUnitInterval(value: number): boolean {
    return value >= -GEOMETRY_EPSILON && value <= 1 + GEOMETRY_EPSILON;
}

function clamp(value: number, minimum: number, maximum: number): number {
    return Math.min(maximum, Math.max(minimum, value));
}
