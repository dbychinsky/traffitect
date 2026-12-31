import { calculatePathOffsetPoint } from '#/roads/roadGeometry';
import {
    getRoadProfileDescriptor,
    getRoadWidth,
    type RoadPoint,
    type RoadProfile,
} from '#/roads/model';
import { getEdgeLineOffset } from '#/roads/markings/longitudinalMarkingBoundaries';
import type { RoadMarkingPath } from '#/roads/markings/roadMarkings';
import type { RoadMarkingStandard } from '#/roads/markings/roadMarkingStandards';
import type { JunctionBoundarySegment } from '#/roads/roadGeometryTypes';
import {
    calculatePathProgresses,
    offsetPoint,
    isFiniteRoadPoint,
    smoothStep,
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

export function createTransitionDividerPath(
    points: readonly RoadPoint[],
    isWideAtStart: boolean,
    side: -1 | 1,
): readonly RoadPoint[] | null {
    const progresses: readonly number[] = calculatePathProgresses(points);
    const dividerOffset: number = getRoadWidth('four-lane') / 4;
    const dividerPoints: readonly RoadPoint[] = points.map(
        (point: RoadPoint, index: number) => {
            const direction: RoadPoint | null = calculatePathDirection(
                points,
                index,
            );

            if (direction === null) {
                return point;
            }

            const wideProgress: number = isWideAtStart
                ? 1 - progresses[index]
                : progresses[index];
            const offset: number =
                dividerOffset * smoothStep(wideProgress) * side;

            return offsetPoint(
                point,
                { x: -direction.z, z: direction.x },
                offset,
            );
        },
    );

    return normalizeRoadPath(dividerPoints);
}

/**
 * Returns the line between two lanes of one travel direction, from the place
 * where the pavement is wide enough for the outer lane.
 *
 * `laneBoundary` counts lanes from the centre line. The function returns null
 * when no road of the join has a lane outside that line.
 */
export function createLaneDropDividerPath(
    points: readonly RoadPoint[],
    startLaneCount: number,
    endLaneCount: number,
    laneBoundary: number,
    offset: number,
): RoadMarkingPath | null {
    const path: readonly RoadPoint[] = offsetRoadPath(points, offset);
    const length: number = calculateRoadPathLength(path);
    const hasLaneAtStart: boolean = startLaneCount > laneBoundary;
    const hasLaneAtEnd: boolean = endLaneCount > laneBoundary;

    if (hasLaneAtStart && hasLaneAtEnd) {
        return createMarkingPath(path, 0, length);
    }
    if (!hasLaneAtStart && !hasLaneAtEnd) {
        return null;
    }

    // Half of the outer lane is open at this progress.
    const openProgress: number = Math.min(
        1,
        (laneBoundary + 0.5 - Math.min(startLaneCount, endLaneCount)) /
            Math.abs(endLaneCount - startLaneCount),
    );

    return hasLaneAtEnd
        ? createMarkingPath(path, length * openProgress, length)
        : createMarkingPath(path, 0, length * (1 - openProgress));
}

export function createTransitionEdgePath(
    points: readonly RoadPoint[],
    startProfile: RoadProfile,
    endProfile: RoadProfile,
    side: -1 | 1,
    standard: RoadMarkingStandard,
): readonly RoadPoint[] | null {
    const progresses: readonly number[] = calculatePathProgresses(points);
    const [startOffset, endOffset] = [startProfile, endProfile].map((profile) =>
        getEdgeLineOffset(
            side === -1
                ? getRoadProfileDescriptor(profile).leftPavementOffset
                : getRoadProfileDescriptor(profile).rightPavementOffset,
            getRoadProfileDescriptor(profile),
            standard.edgeInset,
        ),
    );
    const edgePoints: readonly RoadPoint[] = points.map(
        (_: RoadPoint, index: number) =>
            calculatePathOffsetPoint(
                points,
                index,
                interpolateNumber(
                    startOffset,
                    endOffset,
                    smoothStep(progresses[index]),
                ) * side,
            ),
    );

    return normalizeRoadPath(edgePoints);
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

function calculatePathDirection(
    points: readonly RoadPoint[],
    pointIndex: number,
): RoadPoint | null {
    for (let distance: number = 1; distance < points.length; distance += 1) {
        const previousIndex: number = Math.max(0, pointIndex - distance);
        const nextIndex: number = Math.min(
            points.length - 1,
            pointIndex + distance,
        );
        const direction: RoadPoint | null = normalizeDirection(
            points[previousIndex],
            points[nextIndex],
        );

        if (direction !== null) {
            return direction;
        }
    }

    return null;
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
