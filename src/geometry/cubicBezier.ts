import type { WorldPoint } from '#/geometry/roadGeometryTypes';

const CURVE_EPSILON = 1e-9;

/** The four absolute planar control points of a cubic road centerline. */
export interface CubicBezierCurve {
    readonly start: WorldPoint;
    readonly startControl: WorldPoint;
    readonly endControl: WorldPoint;
    readonly end: WorldPoint;
}

/** A curve point paired with its normalized source parameter. */
export interface CurveParameterPoint {
    readonly position: WorldPoint;
    readonly parameter: number;
}

/** A flattened curve point paired with accumulated centerline distance. */
export interface CurveArcLengthPoint extends CurveParameterPoint {
    readonly distance: number;
}

/** A deterministic lookup used to sample a curve by physical distance. */
export interface CurveArcLengthLookup {
    readonly points: readonly CurveArcLengthPoint[];
    readonly totalLength: number;
}

/** A sampled position with a finite unit tangent. */
export interface CubicBezierSample extends CurveParameterPoint {
    readonly tangent: WorldPoint;
}

/** The nearest curve point found by bounded projection refinement. */
export interface CubicBezierProjection extends CurveParameterPoint {
    readonly distanceSquared: number;
}

/** Controls deterministic flattening accuracy and recursion complexity. */
export interface CurveGeometryOptions {
    readonly flatteningError?: number;
    readonly maxSubdivisionDepth?: number;
}

/** Typed validation failures for a source cubic centerline. */
export type CurveValidationError =
    | 'non-finite-point'
    | 'zero-length-endpoints'
    | 'zero-start-tangent'
    | 'zero-end-tangent';

/** The result of validating one source cubic centerline. */
export type CurveValidationResult =
    | { readonly ok: true }
    | { readonly ok: false; readonly error: CurveValidationError };

/** Default curve flattening error in world units. */
export const DEFAULT_CURVE_FLATTENING_ERROR = 0.00004;

/** Maximum adaptive subdivision depth for pathological control geometry. */
export const DEFAULT_CURVE_SUBDIVISION_DEPTH = 14;

/** Validates finite points, distinct endpoints, and usable endpoint tangents. */
export function validateCubicBezier(
    curve: CubicBezierCurve,
): CurveValidationResult {
    if (getCurvePoints(curve).some((point) => !isFinitePoint(point))) {
        return { ok: false, error: 'non-finite-point' };
    }
    if (distanceSquared(curve.start, curve.end) <= CURVE_EPSILON) {
        return { ok: false, error: 'zero-length-endpoints' };
    }
    if (distanceSquared(curve.start, curve.startControl) <= CURVE_EPSILON) {
        return { ok: false, error: 'zero-start-tangent' };
    }
    if (distanceSquared(curve.endControl, curve.end) <= CURVE_EPSILON) {
        return { ok: false, error: 'zero-end-tangent' };
    }
    return { ok: true };
}

/** Evaluates the exact cubic Bezier position at a normalized parameter. */
export function evaluateCubicBezier(
    curve: CubicBezierCurve,
    parameter: number,
): WorldPoint {
    const t = clamp(parameter, 0, 1);
    const inverse = 1 - t;
    return {
        x:
            inverse ** 3 * curve.start.x +
            3 * inverse ** 2 * t * curve.startControl.x +
            3 * inverse * t ** 2 * curve.endControl.x +
            t ** 3 * curve.end.x,
        z:
            inverse ** 3 * curve.start.z +
            3 * inverse ** 2 * t * curve.startControl.z +
            3 * inverse * t ** 2 * curve.endControl.z +
            t ** 3 * curve.end.z,
    };
}

/** Returns a normalized planar tangent or undefined at a cusp. */
export function evaluateCubicBezierTangent(
    curve: CubicBezierCurve,
    parameter: number,
): WorldPoint | undefined {
    return normalize(evaluateCubicBezierDerivative(curve, parameter));
}

/** Returns the unnormalized planar derivative with respect to the curve parameter. */
export function evaluateCubicBezierDerivative(
    curve: CubicBezierCurve,
    parameter: number,
): WorldPoint {
    const t = clamp(parameter, 0, 1);
    const inverse = 1 - t;
    return {
        x:
            3 *
            (inverse ** 2 * (curve.startControl.x - curve.start.x) +
                2 * inverse * t * (curve.endControl.x - curve.startControl.x) +
                t ** 2 * (curve.end.x - curve.endControl.x)),
        z:
            3 *
            (inverse ** 2 * (curve.startControl.z - curve.start.z) +
                2 * inverse * t * (curve.endControl.z - curve.startControl.z) +
                t ** 2 * (curve.end.z - curve.endControl.z)),
    };
}

/** Samples a curve and searches nearby parameters when an interior cusp occurs. */
export function sampleCubicBezier(
    curve: CubicBezierCurve,
    parameter: number,
): CubicBezierSample {
    const boundedParameter = clamp(parameter, 0, 1);
    const tangent = findFiniteTangent(curve, boundedParameter) ?? {
        x: 0,
        z: 1,
    };
    return {
        position: evaluateCubicBezier(curve, boundedParameter),
        parameter: boundedParameter,
        tangent,
    };
}

/** Flattens a curve adaptively while retaining exact source parameters. */
export function flattenCubicBezier(
    curve: CubicBezierCurve,
    options: CurveGeometryOptions = {},
): readonly CurveParameterPoint[] {
    const error = normalizeFlatteningError(options.flatteningError);
    const depth = normalizeSubdivisionDepth(options.maxSubdivisionDepth);
    const points: CurveParameterPoint[] = [
        { position: { ...curve.start }, parameter: 0 },
    ];
    flattenSubcurve(curve, 0, 1, error, depth, points);
    return points;
}

/** Builds a deterministic arc-length lookup from adaptive curve samples. */
export function createCubicBezierArcLengthLookup(
    curve: CubicBezierCurve,
    options: CurveGeometryOptions = {},
): CurveArcLengthLookup {
    const flattened = flattenCubicBezier(curve, options);
    const points: CurveArcLengthPoint[] = [{ ...flattened[0]!, distance: 0 }];
    let totalLength = 0;
    for (let index = 1; index < flattened.length; index += 1) {
        totalLength += distanceBetween(
            flattened[index - 1]!.position,
            flattened[index]!.position,
        );
        points.push({ ...flattened[index]!, distance: totalLength });
    }
    return { points, totalLength };
}

/** Samples a curve by physical distance using an existing lookup. */
export function sampleCubicBezierByDistance(
    curve: CubicBezierCurve,
    lookup: CurveArcLengthLookup,
    distance: number,
): CubicBezierSample {
    const boundedDistance = clamp(distance, 0, lookup.totalLength);
    const intervalIndex = findDistanceInterval(lookup.points, boundedDistance);
    const previous = lookup.points[intervalIndex]!;
    const next =
        lookup.points[Math.min(intervalIndex + 1, lookup.points.length - 1)]!;
    const range = next.distance - previous.distance;
    const progress =
        range <= CURVE_EPSILON
            ? 0
            : (boundedDistance - previous.distance) / range;
    return sampleCubicBezier(
        curve,
        previous.parameter + (next.parameter - previous.parameter) * progress,
    );
}

/** Projects a point onto the nearest bounded curve interval. */
export function projectPointOntoCubicBezier(
    curve: CubicBezierCurve,
    point: WorldPoint,
    options: CurveGeometryOptions = {},
    lookup?: CurveArcLengthLookup,
): CubicBezierProjection {
    const flattened = lookup?.points ?? flattenCubicBezier(curve, options);
    let nearest = createProjection(curve, point, 0);
    for (let index = 0; index < flattened.length - 1; index += 1) {
        const first = flattened[index]!;
        const second = flattened[index + 1]!;
        const chordProgress = projectParameterToChord(
            point,
            first.position,
            second.position,
        );
        const initial =
            first.parameter +
            (second.parameter - first.parameter) * chordProgress;
        const refined = refineProjectionParameter(
            curve,
            point,
            first.parameter,
            second.parameter,
            initial,
        );
        const candidate = createProjection(curve, point, refined);
        if (candidate.distanceSquared < nearest.distanceSquared) {
            nearest = candidate;
        }
    }
    return nearest;
}

/** Splits a cubic curve exactly with De Casteljau interpolation. */
export function splitCubicBezier(
    curve: CubicBezierCurve,
    parameter: number,
): { readonly first: CubicBezierCurve; readonly second: CubicBezierCurve } {
    const t = clamp(parameter, 0, 1);
    const firstControl = interpolate(curve.start, curve.startControl, t);
    const secondControl = interpolate(curve.startControl, curve.endControl, t);
    const thirdControl = interpolate(curve.endControl, curve.end, t);
    const firstMiddle = interpolate(firstControl, secondControl, t);
    const secondMiddle = interpolate(secondControl, thirdControl, t);
    const splitPoint = interpolate(firstMiddle, secondMiddle, t);
    return {
        first: {
            start: { ...curve.start },
            startControl: firstControl,
            endControl: firstMiddle,
            end: splitPoint,
        },
        second: {
            start: splitPoint,
            startControl: secondMiddle,
            endControl: thirdControl,
            end: { ...curve.end },
        },
    };
}

/** Reverses a cubic curve without changing its physical shape. */
export function reverseCubicBezier(curve: CubicBezierCurve): CubicBezierCurve {
    return {
        start: { ...curve.end },
        startControl: { ...curve.endControl },
        endControl: { ...curve.startControl },
        end: { ...curve.start },
    };
}

/** Converts a quadratic-style editor bend point into legacy cubic controls. */
export function createCurveFromControlPoint(
    start: WorldPoint,
    controlPoint: WorldPoint,
    end: WorldPoint,
): CubicBezierCurve {
    return {
        start: { ...start },
        startControl: interpolate(start, controlPoint, 2 / 3),
        endControl: interpolate(end, controlPoint, 2 / 3),
        end: { ...end },
    };
}

function flattenSubcurve(
    curve: CubicBezierCurve,
    startParameter: number,
    endParameter: number,
    error: number,
    remainingDepth: number,
    points: CurveParameterPoint[],
): void {
    if (remainingDepth === 0 || controlPolygonDeviation(curve) <= error) {
        points.push({ position: { ...curve.end }, parameter: endParameter });
        return;
    }
    const split = splitCubicBezier(curve, 0.5);
    const middle = (startParameter + endParameter) / 2;
    flattenSubcurve(
        split.first,
        startParameter,
        middle,
        error,
        remainingDepth - 1,
        points,
    );
    flattenSubcurve(
        split.second,
        middle,
        endParameter,
        error,
        remainingDepth - 1,
        points,
    );
}

function controlPolygonDeviation(curve: CubicBezierCurve): number {
    return Math.max(
        distanceToChord(curve.startControl, curve.start, curve.end),
        distanceToChord(curve.endControl, curve.start, curve.end),
    );
}

function distanceToChord(
    point: WorldPoint,
    start: WorldPoint,
    end: WorldPoint,
): number {
    const lengthSquared = distanceSquared(start, end);
    if (lengthSquared <= CURVE_EPSILON) {
        return Math.sqrt(distanceSquared(point, start));
    }
    const progress = clamp(
        ((point.x - start.x) * (end.x - start.x) +
            (point.z - start.z) * (end.z - start.z)) /
            lengthSquared,
        0,
        1,
    );
    return Math.sqrt(distanceSquared(point, interpolate(start, end, progress)));
}

function findFiniteTangent(
    curve: CubicBezierCurve,
    parameter: number,
): WorldPoint | undefined {
    const direct = evaluateCubicBezierTangent(curve, parameter);
    if (direct !== undefined) {
        return direct;
    }
    for (let offset = 0.01; offset <= 0.5; offset += 0.01) {
        const before = evaluateCubicBezierTangent(curve, parameter - offset);
        if (before !== undefined) {
            return before;
        }
        const after = evaluateCubicBezierTangent(curve, parameter + offset);
        if (after !== undefined) {
            return after;
        }
    }
    return undefined;
}

function normalize(point: WorldPoint): WorldPoint | undefined {
    const length = Math.hypot(point.x, point.z);
    return length <= CURVE_EPSILON || !Number.isFinite(length)
        ? undefined
        : { x: point.x / length, z: point.z / length };
}

function createProjection(
    curve: CubicBezierCurve,
    point: WorldPoint,
    parameter: number,
): CubicBezierProjection {
    const bounded = clamp(parameter, 0, 1);
    const position = evaluateCubicBezier(curve, bounded);
    return {
        position,
        parameter: bounded,
        distanceSquared: distanceSquared(point, position),
    };
}

function refineProjectionParameter(
    curve: CubicBezierCurve,
    point: WorldPoint,
    minimum: number,
    maximum: number,
    initial: number,
): number {
    let lower = minimum;
    let upper = maximum;
    let candidate = initial;
    for (let iteration = 0; iteration < 18; iteration += 1) {
        const left = lower + (upper - lower) / 3;
        const right = upper - (upper - lower) / 3;
        if (
            distanceSquared(point, evaluateCubicBezier(curve, left)) <
            distanceSquared(point, evaluateCubicBezier(curve, right))
        ) {
            upper = right;
            candidate = left;
        } else {
            lower = left;
            candidate = right;
        }
    }
    return candidate;
}

function projectParameterToChord(
    point: WorldPoint,
    start: WorldPoint,
    end: WorldPoint,
): number {
    const lengthSquared = distanceSquared(start, end);
    if (lengthSquared <= CURVE_EPSILON) {
        return 0;
    }
    return clamp(
        ((point.x - start.x) * (end.x - start.x) +
            (point.z - start.z) * (end.z - start.z)) /
            lengthSquared,
        0,
        1,
    );
}

function findDistanceInterval(
    points: readonly CurveArcLengthPoint[],
    distance: number,
): number {
    for (let index = 0; index < points.length - 1; index += 1) {
        if (distance <= points[index + 1]!.distance) {
            return index;
        }
    }
    return Math.max(0, points.length - 2);
}

function getCurvePoints(curve: CubicBezierCurve): readonly WorldPoint[] {
    return [curve.start, curve.startControl, curve.endControl, curve.end];
}

function interpolate(
    start: WorldPoint,
    end: WorldPoint,
    progress: number,
): WorldPoint {
    return {
        x: start.x + (end.x - start.x) * progress,
        z: start.z + (end.z - start.z) * progress,
    };
}

function distanceBetween(first: WorldPoint, second: WorldPoint): number {
    return Math.sqrt(distanceSquared(first, second));
}

function distanceSquared(first: WorldPoint, second: WorldPoint): number {
    return (first.x - second.x) ** 2 + (first.z - second.z) ** 2;
}

function isFinitePoint(point: WorldPoint): boolean {
    return Number.isFinite(point.x) && Number.isFinite(point.z);
}

function normalizeFlatteningError(error: number | undefined): number {
    return error !== undefined && Number.isFinite(error) && error > 0
        ? error
        : DEFAULT_CURVE_FLATTENING_ERROR;
}

function normalizeSubdivisionDepth(depth: number | undefined): number {
    return depth !== undefined && Number.isFinite(depth) && depth >= 0
        ? Math.floor(depth)
        : DEFAULT_CURVE_SUBDIVISION_DEPTH;
}

function clamp(value: number, minimum: number, maximum: number): number {
    return Math.min(maximum, Math.max(minimum, value));
}
