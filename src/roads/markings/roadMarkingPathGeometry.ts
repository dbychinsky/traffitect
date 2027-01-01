import { calculatePathOffsetPoint, trimRoadPath } from '#/roads/roadGeometry';
import { getTurnLaneEdgeOffsets } from '#/roads/widening/turnLaneTransition';
import {
    getRoadProfileDescriptor,
    type RoadPoint,
    type RoadProfile,
} from '#/roads/model';
import { getEdgeLineOffset } from '#/roads/markings/longitudinalMarkingBoundaries';
import type { RoadMarkingPath } from '#/roads/markings/roadMarkings';
import type { RoadMarkingStandard } from '#/roads/markings/roadMarkingStandards';
import type {
    JunctionBoundarySegment,
    PathRange,
    RoadTransition,
} from '#/roads/roadGeometryTypes';
import { getReverseCurvePosition } from '#/roads/widening/taperGeometry';
import { getTaperedOffsets } from '#/roads/widening/roadTransition';
import {
    isFiniteRoadPoint,
    clampProgress,
    interpolateNumber,
    normalizeArcAngle,
    calculateRoadPathLength,
} from '#/roads/roadNetworkPrimitives';

const MINIMUM_PATH_LENGTH: number = 0.000001;
const BOUNDARY_INTERSECTION_EPSILON: number = 0.000001;
const MAXIMUM_BOUNDARY_SAMPLES: number = 32;
const BOUNDARY_SAMPLE_LENGTH: number = 0.08;

export interface RoadPathPose {
    readonly direction: RoadPoint;
    readonly point: RoadPoint;
}

/**
 * Describes the usable interval of a marking path.
 */
export interface RoadMarkingPathLimits {
    readonly endDistance: number;
    readonly startDistance: number;
}

/**
 * Groups the authoritative segments that form one closed junction boundary.
 */
export type JunctionBoundarySet = readonly JunctionBoundarySegment[];

export function createMarkingPath(
    points: readonly RoadPoint[],
    startDistance: number,
    endDistance: number,
): RoadMarkingPath | null {
    const path: readonly RoadPoint[] | null = normalizeRoadPath(points);

    if (path === null) {
        return null;
    }

    const length: number = calculateRoadPathLength(path);
    const boundedStart: number = Math.max(0, Math.min(startDistance, length));
    const boundedEnd: number = Math.max(
        boundedStart,
        Math.min(endDistance, length),
    );

    if (boundedEnd - boundedStart <= MINIMUM_PATH_LENGTH) {
        return null;
    }

    return Object.freeze({
        endDistance: boundedEnd,
        points: Object.freeze(path.map(freezePoint)),
        startDistance: boundedStart,
    });
}

/**
 * Clips a marking path to the supplied junction boundaries.
 *
 * The boundaries are sampled from the authoritative line, arc, and Bezier
 * segments rather than reconstructed from a junction centre or road width.
 */
export function getJunctionClippedPathLimits(
    points: readonly RoadPoint[],
    startDistance: number,
    endDistance: number,
    startBoundarySegments: readonly JunctionBoundarySegment[],
    endBoundarySegments: readonly JunctionBoundarySegment[],
    additionalBoundarySets: readonly JunctionBoundarySet[] = [],
): RoadMarkingPathLimits {
    let clippedLimits: RoadMarkingPathLimits = {
        endDistance,
        startDistance,
    };

    for (const boundarySegments of [
        startBoundarySegments,
        endBoundarySegments,
        ...additionalBoundarySets,
    ]) {
        clippedLimits = clipPathToBoundary(
            points,
            clippedLimits,
            boundarySegments,
        );
    }

    return clippedLimits;
}

/** Describes the line between two lanes where one road becomes wider. */
export interface TransitionLaneLine {
    readonly endLaneEdge: number;
    readonly hasLineAtEnd: boolean;
    readonly hasLineAtStart: boolean;
    /** True when the lane beside the line opens in the direction of travel. */
    readonly isOpening: boolean;
    readonly laneWidth: number;
    /** Width of the lanes on the side of the line that keeps all lanes. */
    readonly offset: number;
    /** Signed offsets of the line from the path on both roads. */
    readonly pathOffsets: readonly [start: number, end: number];
    readonly startLaneEdge: number;
    readonly taper: PathRange;
}

/** Contains the parts of a lane line in a transition. */
export interface TransitionLaneLinePaths {
    readonly dashed: readonly RoadPoint[] | null;
    readonly dotted: readonly RoadPoint[] | null;
}

/**
 * Free width beside a lane, as a share of a lane, from which a dotted line
 * leads the traffic past an opening lane. It is reached after a third of the
 * taper.
 */
const DOTTED_LINE_LANE_SHARE: number = 2 / 9;

/**
 * Returns the line between two lanes through a transition.
 *
 * A lane line needs a complete lane on both sides. In a taper, only a lane that
 * opens has a dotted line.
 */
export function createTransitionLaneLinePaths(
    points: readonly RoadPoint[],
    line: TransitionLaneLine,
): TransitionLaneLinePaths {
    const pathLength: number = calculateRoadPathLength(points);
    const createPart = (from: number, to: number): TransitionPart => {
        if (to - from <= MINIMUM_PATH_LENGTH) return null;
        const part: readonly RoadPoint[] = trimRoadPath(
            points,
            from,
            pathLength - to,
        );

        return offsetRoadPathByPoint(
            part,
            getTaperedOffsets(part, ...line.pathOffsets, {
                endDistance: line.taper.endDistance - from,
                startDistance: line.taper.startDistance - from,
            }),
        );
    };

    if (line.hasLineAtStart && line.hasLineAtEnd) {
        return { dashed: createPart(0, pathLength), dotted: null };
    }

    const isWideAtEnd: boolean = line.endLaneEdge > line.startLaneEdge;
    const narrowEdge: number = Math.min(line.startLaneEdge, line.endLaneEdge);
    const growth: number = Math.abs(line.endLaneEdge - line.startLaneEdge);
    /** Returns where the lanes beside the line have a width. */
    const getDistance = (laneShare: number): number => {
        const position: number = getReverseCurvePosition(
            clampProgress(
                (line.offset + laneShare * line.laneWidth - narrowEdge) /
                    growth,
            ),
        );
        const { endDistance, startDistance } = line.taper;

        return isWideAtEnd
            ? interpolateNumber(startDistance, endDistance, position)
            : interpolateNumber(endDistance, startDistance, position);
    };
    const full: number = getDistance(1);
    const open: number = getDistance(DOTTED_LINE_LANE_SHARE);

    return {
        dashed: isWideAtEnd
            ? createPart(full, pathLength)
            : createPart(0, full),
        dotted: !line.isOpening
            ? null
            : isWideAtEnd
              ? createPart(open, full)
              : createPart(full, open),
    };
}

type TransitionPart = readonly RoadPoint[] | null;

export function createTransitionEdgePath(
    points: readonly RoadPoint[],
    startProfile: RoadProfile,
    endProfile: RoadProfile,
    side: -1 | 1,
    standard: RoadMarkingStandard,
    transition: RoadTransition | null,
): readonly RoadPoint[] | null {
    const [startOffset, endOffset] = [startProfile, endProfile].map((profile) =>
        getEdgeLineOffset(
            side === -1
                ? getRoadProfileDescriptor(profile).leftPavementOffset
                : getRoadProfileDescriptor(profile).rightPavementOffset,
            getRoadProfileDescriptor(profile),
            standard.edgeInset,
        ),
    );
    const offsets: readonly number[] =
        transition?.turnLanes != null
            ? getTurnLaneEdgeOffsets(
                  points,
                  [startProfile, endProfile],
                  transition.turnLanes,
                  standard.edgeInset,
              )[side === -1 ? 'left' : 'right']
            : getTaperedOffsets(
                  points,
                  startOffset * side,
                  endOffset * side,
                  side === -1 ? transition?.left : transition?.right,
              );

    return normalizeRoadPath(offsetRoadPathByPoint(points, offsets));
}

/** Moves every point of a path by its own offset. */
export function offsetRoadPathByPoint(
    points: readonly RoadPoint[],
    offsets: readonly number[],
): readonly RoadPoint[] {
    return points.map((_, index) =>
        calculatePathOffsetPoint(points, index, offsets[index]),
    );
}

export function offsetRoadPath(
    points: readonly RoadPoint[],
    offset: number,
): readonly RoadPoint[] {
    return offset === 0
        ? points
        : points.map((_: RoadPoint, index: number) =>
              calculatePathOffsetPoint(points, index, offset),
          );
}

export function getRoadPathPose(
    points: readonly RoadPoint[],
    progress: number,
): RoadPathPose | null {
    const pathLength: number = calculateRoadPathLength(points);
    const targetDistance: number = pathLength * progress;
    let travelledDistance: number = 0;

    for (let index: number = 0; index < points.length - 1; index += 1) {
        const startPoint: RoadPoint = points[index];
        const endPoint: RoadPoint = points[index + 1];
        const segmentLength: number = calculateDistance(startPoint, endPoint);

        if (segmentLength <= MINIMUM_PATH_LENGTH) {
            continue;
        }

        if (travelledDistance + segmentLength >= targetDistance) {
            const segmentProgress: number =
                (targetDistance - travelledDistance) / segmentLength;

            return {
                direction: normalizeDirection(startPoint, endPoint)!,
                point: {
                    x:
                        startPoint.x +
                        (endPoint.x - startPoint.x) * segmentProgress,
                    z:
                        startPoint.z +
                        (endPoint.z - startPoint.z) * segmentProgress,
                },
            };
        }

        travelledDistance += segmentLength;
    }

    const lastStartPoint: RoadPoint = points.at(-2)!;
    const lastEndPoint: RoadPoint = points.at(-1)!;
    const direction: RoadPoint | null = normalizeDirection(
        lastStartPoint,
        lastEndPoint,
    );

    return direction === null ? null : { direction, point: lastEndPoint };
}

export function normalizeRoadPath(
    points: readonly RoadPoint[],
): readonly RoadPoint[] | null {
    const finitePoints: readonly RoadPoint[] = points.filter(isFiniteRoadPoint);

    if (finitePoints.length !== points.length) {
        return null;
    }

    const normalizedPoints: RoadPoint[] = [];

    for (const point of points) {
        if (
            normalizedPoints.length === 0 ||
            calculateDistance(normalizedPoints.at(-1)!, point) >
                MINIMUM_PATH_LENGTH
        ) {
            normalizedPoints.push(point);
        }
    }

    return normalizedPoints.length >= 2 &&
        calculateRoadPathLength(normalizedPoints) > MINIMUM_PATH_LENGTH
        ? normalizedPoints
        : null;
}

function normalizeDirection(
    startPoint: RoadPoint,
    endPoint: RoadPoint,
): RoadPoint | null {
    const length: number = calculateDistance(startPoint, endPoint);

    return length <= MINIMUM_PATH_LENGTH
        ? null
        : {
              x: (endPoint.x - startPoint.x) / length,
              z: (endPoint.z - startPoint.z) / length,
          };
}

function calculateDistance(startPoint: RoadPoint, endPoint: RoadPoint): number {
    return Math.hypot(endPoint.x - startPoint.x, endPoint.z - startPoint.z);
}

function clipPathToBoundary(
    points: readonly RoadPoint[],
    limits: RoadMarkingPathLimits,
    boundarySegments: JunctionBoundarySet,
): RoadMarkingPathLimits {
    const interiorIntervals: readonly RoadMarkingPathLimits[] =
        getBoundaryInteriorIntervals(points, limits, boundarySegments);
    let clippedStartDistance: number = limits.startDistance;
    let clippedEndDistance: number = limits.endDistance;

    for (const interval of interiorIntervals) {
        if (
            interval.endDistance <=
            clippedStartDistance + BOUNDARY_INTERSECTION_EPSILON
        ) {
            continue;
        }

        if (
            interval.startDistance <=
            clippedStartDistance + BOUNDARY_INTERSECTION_EPSILON
        ) {
            clippedStartDistance = Math.max(
                clippedStartDistance,
                interval.endDistance,
            );
            continue;
        }

        clippedEndDistance = Math.min(
            clippedEndDistance,
            interval.startDistance,
        );
        break;
    }

    return {
        endDistance: clippedEndDistance,
        startDistance: clippedStartDistance,
    };
}

function getBoundaryInteriorIntervals(
    points: readonly RoadPoint[],
    limits: RoadMarkingPathLimits,
    boundarySegments: JunctionBoundarySet,
): readonly RoadMarkingPathLimits[] {
    if (
        boundarySegments.length === 0 ||
        limits.startDistance >= limits.endDistance
    ) {
        return [];
    }

    const intersections: readonly number[] = [
        limits.startDistance,
        ...getBoundaryIntersectionDistances(points, boundarySegments).filter(
            (distance: number) =>
                distance >
                    limits.startDistance + BOUNDARY_INTERSECTION_EPSILON &&
                distance < limits.endDistance - BOUNDARY_INTERSECTION_EPSILON,
        ),
        limits.endDistance,
    ].sort((first: number, second: number) => first - second);
    const intervals: RoadMarkingPathLimits[] = [];

    for (let index: number = 0; index < intersections.length - 1; index += 1) {
        const intervalStart: number = intersections[index];
        const intervalEnd: number = intersections[index + 1];

        if (intervalEnd - intervalStart <= BOUNDARY_INTERSECTION_EPSILON) {
            continue;
        }

        const midpoint: RoadPoint = getPathPointAtDistance(
            points,
            (intervalStart + intervalEnd) / 2,
        );

        if (isPointInsideBoundary(midpoint, boundarySegments)) {
            intervals.push({
                endDistance: intervalEnd,
                startDistance: intervalStart,
            });
        }
    }

    return intervals;
}

function getPathPointAtDistance(
    points: readonly RoadPoint[],
    targetDistance: number,
): RoadPoint {
    let travelledDistance: number = 0;

    for (let index: number = 0; index < points.length - 1; index += 1) {
        const startPoint: RoadPoint = points[index];
        const endPoint: RoadPoint = points[index + 1];
        const segmentLength: number = calculateDistance(startPoint, endPoint);

        if (travelledDistance + segmentLength >= targetDistance) {
            const progress: number =
                segmentLength <= MINIMUM_PATH_LENGTH
                    ? 0
                    : (targetDistance - travelledDistance) / segmentLength;

            return {
                x: startPoint.x + (endPoint.x - startPoint.x) * progress,
                z: startPoint.z + (endPoint.z - startPoint.z) * progress,
            };
        }

        travelledDistance += segmentLength;
    }

    return points.at(-1)!;
}

function isPointInsideBoundary(
    point: RoadPoint,
    boundarySegments: JunctionBoundarySet,
): boolean {
    const boundaryPoints: readonly RoadPoint[] =
        createSampledBoundaryLoop(boundarySegments);
    let isInside: boolean = false;

    for (
        let index = 0, previousIndex = boundaryPoints.length - 1;
        index < boundaryPoints.length;
        previousIndex = index++
    ) {
        const currentPoint: RoadPoint = boundaryPoints[index];
        const previousPoint: RoadPoint = boundaryPoints[previousIndex];
        const crossesPointHeight: boolean =
            currentPoint.z > point.z !== previousPoint.z > point.z;

        if (
            crossesPointHeight &&
            point.x <
                ((previousPoint.x - currentPoint.x) *
                    (point.z - currentPoint.z)) /
                    (previousPoint.z - currentPoint.z) +
                    currentPoint.x
        ) {
            isInside = !isInside;
        }
    }

    return isInside;
}

function createSampledBoundaryLoop(
    boundarySegments: JunctionBoundarySet,
): readonly RoadPoint[] {
    return boundarySegments.flatMap(
        (segment: JunctionBoundarySegment, index: number) =>
            sampleBoundarySegment(segment).filter(
                (_point: RoadPoint, pointIndex: number) =>
                    index === 0 || pointIndex > 0,
            ),
    );
}

function getBoundaryIntersectionDistances(
    points: readonly RoadPoint[],
    boundarySegments: readonly JunctionBoundarySegment[],
): readonly number[] {
    const distances: number[] = [];
    let pathDistance: number = 0;

    for (
        let pathIndex: number = 0;
        pathIndex < points.length - 1;
        pathIndex += 1
    ) {
        const pathStart: RoadPoint = points[pathIndex];
        const pathEnd: RoadPoint = points[pathIndex + 1];
        const pathLength: number = calculateDistance(pathStart, pathEnd);

        for (const boundarySegment of boundarySegments) {
            const boundaryPoints: readonly RoadPoint[] =
                sampleBoundarySegment(boundarySegment);

            for (
                let boundaryIndex: number = 0;
                boundaryIndex < boundaryPoints.length - 1;
                boundaryIndex += 1
            ) {
                const intersectionProgress: number | null =
                    calculateLineIntersectionProgress(
                        pathStart,
                        pathEnd,
                        boundaryPoints[boundaryIndex],
                        boundaryPoints[boundaryIndex + 1],
                    );

                if (intersectionProgress !== null) {
                    distances.push(
                        pathDistance + pathLength * intersectionProgress,
                    );
                }
            }
        }

        pathDistance += pathLength;
    }

    return distances;
}

/** Every marking path is clipped against the same immutable boundaries. */
const boundarySamples: WeakMap<JunctionBoundarySegment, readonly RoadPoint[]> =
    new WeakMap();

function sampleBoundarySegment(
    segment: JunctionBoundarySegment,
): readonly RoadPoint[] {
    const existing: readonly RoadPoint[] | undefined =
        boundarySamples.get(segment);
    if (existing !== undefined) return existing;

    const samples: readonly RoadPoint[] = createBoundarySamples(segment);
    boundarySamples.set(segment, samples);

    return samples;
}

function createBoundarySamples(
    segment: JunctionBoundarySegment,
): readonly RoadPoint[] {
    if (segment.kind === 'line') {
        return [segment.start, segment.end];
    }

    if (segment.kind === 'arc') {
        return sampleArcSegment(segment);
    }

    return sampleBezierSegment(segment);
}

function sampleArcSegment(
    segment: Extract<JunctionBoundarySegment, { readonly kind: 'arc' }>,
): readonly RoadPoint[] {
    const startAngle: number = Math.atan2(
        segment.start.z - segment.center.z,
        segment.start.x - segment.center.x,
    );
    const endAngle: number = Math.atan2(
        segment.end.z - segment.center.z,
        segment.end.x - segment.center.x,
    );
    const angleDelta: number = normalizeArcAngle(
        endAngle - startAngle,
        segment.clockwise,
    );
    const sampleCount: number = Math.min(
        MAXIMUM_BOUNDARY_SAMPLES,
        Math.max(
            2,
            Math.ceil(
                (segment.radius * Math.abs(angleDelta)) /
                    BOUNDARY_SAMPLE_LENGTH,
            ),
        ),
    );

    return Array.from({ length: sampleCount + 1 }, (_, index) => {
        const angle: number = startAngle + (angleDelta * index) / sampleCount;

        return {
            x: segment.center.x + Math.cos(angle) * segment.radius,
            z: segment.center.z + Math.sin(angle) * segment.radius,
        };
    });
}

function sampleBezierSegment(
    segment: Extract<JunctionBoundarySegment, { readonly kind: 'bezier' }>,
): readonly RoadPoint[] {
    return Array.from({ length: MAXIMUM_BOUNDARY_SAMPLES + 1 }, (_, index) => {
        const progress: number = index / MAXIMUM_BOUNDARY_SAMPLES;
        const inverseProgress: number = 1 - progress;

        return {
            x:
                inverseProgress ** 3 * segment.start.x +
                3 * inverseProgress ** 2 * progress * segment.control1.x +
                3 * inverseProgress * progress ** 2 * segment.control2.x +
                progress ** 3 * segment.end.x,
            z:
                inverseProgress ** 3 * segment.start.z +
                3 * inverseProgress ** 2 * progress * segment.control1.z +
                3 * inverseProgress * progress ** 2 * segment.control2.z +
                progress ** 3 * segment.end.z,
        };
    });
}

function calculateLineIntersectionProgress(
    firstStart: RoadPoint,
    firstEnd: RoadPoint,
    secondStart: RoadPoint,
    secondEnd: RoadPoint,
): number | null {
    const firstDirection: RoadPoint = {
        x: firstEnd.x - firstStart.x,
        z: firstEnd.z - firstStart.z,
    };
    const secondDirection: RoadPoint = {
        x: secondEnd.x - secondStart.x,
        z: secondEnd.z - secondStart.z,
    };
    const denominator: number =
        firstDirection.x * secondDirection.z -
        firstDirection.z * secondDirection.x;

    if (Math.abs(denominator) <= BOUNDARY_INTERSECTION_EPSILON) {
        return null;
    }

    const offset: RoadPoint = {
        x: secondStart.x - firstStart.x,
        z: secondStart.z - firstStart.z,
    };
    const firstProgress: number =
        (offset.x * secondDirection.z - offset.z * secondDirection.x) /
        denominator;
    const secondProgress: number =
        (offset.x * firstDirection.z - offset.z * firstDirection.x) /
        denominator;

    return firstProgress >= -BOUNDARY_INTERSECTION_EPSILON &&
        firstProgress <= 1 + BOUNDARY_INTERSECTION_EPSILON &&
        secondProgress >= -BOUNDARY_INTERSECTION_EPSILON &&
        secondProgress <= 1 + BOUNDARY_INTERSECTION_EPSILON
        ? Math.max(0, Math.min(1, firstProgress))
        : null;
}

export function freezePoint(point: RoadPoint): RoadPoint {
    return Object.freeze({ x: point.x, z: point.z });
}
