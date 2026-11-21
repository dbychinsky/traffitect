import {
    calculatePathOffsetPoint,
    calculateRoadPathLength,
} from '#/roads/roadGeometry';
import { getRoadWidth, type RoadPoint, type RoadProfile } from '#/roads/model';
import type { RoadMarkingPath } from '#/roads/markings/roadMarkings';
import type { RoadMarkingStandard } from '#/roads/markings/roadMarkingStandards';

const MINIMUM_PATH_LENGTH: number = 0.000001;

export interface RoadPathPose {
    readonly direction: RoadPoint;
    readonly point: RoadPoint;
}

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

export function createTransitionEdgePath(
    points: readonly RoadPoint[],
    startProfile: RoadProfile,
    endProfile: RoadProfile,
    side: -1 | 1,
    standard: RoadMarkingStandard,
): readonly RoadPoint[] | null {
    const progresses: readonly number[] = calculatePathProgresses(points);
    const startOffset: number =
        getRoadWidth(startProfile) / 2 - standard.edgeInset;
    const endOffset: number = getRoadWidth(endProfile) / 2 - standard.edgeInset;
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

function calculatePathProgresses(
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

    return pathLength <= MINIMUM_PATH_LENGTH
        ? distances.map(() => 0)
        : distances.map((distance: number) => distance / pathLength);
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

function isFiniteRoadPoint(point: RoadPoint): boolean {
    return Number.isFinite(point.x) && Number.isFinite(point.z);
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

function smoothStep(progress: number): number {
    return progress * progress * (3 - 2 * progress);
}

function interpolateNumber(
    start: number,
    end: number,
    progress: number,
): number {
    return start + (end - start) * progress;
}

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

function calculateDistance(startPoint: RoadPoint, endPoint: RoadPoint): number {
    return Math.hypot(endPoint.x - startPoint.x, endPoint.z - startPoint.z);
}

export function freezePoint(point: RoadPoint): RoadPoint {
    return Object.freeze({ x: point.x, z: point.z });
}
