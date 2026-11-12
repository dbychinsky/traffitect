import type { RoadPoint } from '#/roads/model';

/** Stores arc-length data for sampling one physical vehicle path. */
export interface VehiclePathMetrics {
    readonly length: number;
    readonly points: readonly RoadPoint[];
    readonly segmentEndDistances: readonly number[];
}

/** Contains one sampled position and heading on a physical path. */
export interface VehiclePathSample {
    readonly headingRadians: number;
    readonly position: RoadPoint;
}

/** Precomputes arc-length metrics for a lane or connection centerline. */
export function createVehiclePathMetrics(
    points: readonly RoadPoint[],
): VehiclePathMetrics | null {
    if (points.length === 0) {
        return null;
    }

    const segmentEndDistances: number[] = [0];
    let length: number = 0;

    for (let index: number = 1; index < points.length; index += 1) {
        length += calculateDistance(points[index - 1], points[index]);
        segmentEndDistances.push(length);
    }

    return Object.freeze({
        length,
        points: Object.freeze(
            points.map((point) => Object.freeze({ ...point })),
        ),
        segmentEndDistances: Object.freeze(segmentEndDistances),
    });
}

/** Samples a position and movement heading by world-space distance. */
export function sampleVehiclePath(
    path: VehiclePathMetrics,
    distance: number,
): VehiclePathSample {
    const clampedDistance: number = Math.max(
        0,
        Math.min(distance, path.length),
    );
    const segmentIndex: number = findSegmentIndex(path, clampedDistance);
    const start: RoadPoint = path.points[segmentIndex];
    const end: RoadPoint = path.points[segmentIndex + 1] ?? start;
    const startDistance: number = path.segmentEndDistances[segmentIndex];
    const segmentLength: number = calculateDistance(start, end);
    const progress: number =
        segmentLength === 0
            ? 0
            : (clampedDistance - startDistance) / segmentLength;
    const direction: RoadPoint = getPathDirection(path, segmentIndex, progress);

    return Object.freeze({
        headingRadians: Math.atan2(direction.z, direction.x),
        position: Object.freeze({
            x: start.x + (end.x - start.x) * progress,
            z: start.z + (end.z - start.z) * progress,
        }),
    });
}

function findSegmentIndex(path: VehiclePathMetrics, distance: number): number {
    if (path.points.length < 2) {
        return 0;
    }

    for (
        let index: number = 1;
        index < path.segmentEndDistances.length;
        index += 1
    ) {
        if (distance < path.segmentEndDistances[index]) {
            return index - 1;
        }
    }

    return path.points.length - 2;
}

function getPathDirection(
    path: VehiclePathMetrics,
    preferredSegmentIndex: number,
    segmentProgress: number,
): RoadPoint {
    const currentDirection: RoadPoint | null = findSegmentDirection(
        path,
        preferredSegmentIndex,
    );
    const nextDirection: RoadPoint | null = findSegmentDirection(
        path,
        preferredSegmentIndex + 1,
    );

    if (currentDirection === null) {
        return nextDirection ?? { x: 1, z: 0 };
    }

    if (nextDirection === null) {
        return currentDirection;
    }

    return normalizeDirection(
        currentDirection.x * (1 - segmentProgress) +
            nextDirection.x * segmentProgress,
        currentDirection.z * (1 - segmentProgress) +
            nextDirection.z * segmentProgress,
    );
}

function findSegmentDirection(
    path: VehiclePathMetrics,
    startIndex: number,
): RoadPoint | null {
    for (
        let index: number = startIndex;
        index < path.points.length - 1;
        index += 1
    ) {
        const direction: RoadPoint | null = getNormalizedDirection(
            path.points[index],
            path.points[index + 1],
        );

        if (direction !== null) {
            return direction;
        }
    }

    for (
        let index: number = Math.min(startIndex - 1, path.points.length - 2);
        index >= 0;
        index -= 1
    ) {
        const direction: RoadPoint | null = getNormalizedDirection(
            path.points[index],
            path.points[index + 1],
        );

        if (direction !== null) {
            return direction;
        }
    }

    return null;
}

function normalizeDirection(x: number, z: number): RoadPoint {
    const length: number = Math.hypot(x, z);

    return length === 0 ? { x: 1, z: 0 } : { x: x / length, z: z / length };
}

function getNormalizedDirection(
    start: RoadPoint,
    end: RoadPoint,
): RoadPoint | null {
    const x: number = end.x - start.x;
    const z: number = end.z - start.z;
    const length: number = Math.hypot(x, z);

    return length === 0 ? null : { x: x / length, z: z / length };
}

function calculateDistance(first: RoadPoint, second: RoadPoint): number {
    return Math.hypot(second.x - first.x, second.z - first.z);
}
