import type { RoadPoint } from '#/roads/model';
import {
    isVehiclePathWithinPavement,
    type RoadRenderLayout,
    type RoadRenderSection,
} from '#/roads/roadGeometry';
import { findAdjacentLane } from '#/traffic/lanes/laneAdjacency';
import { MINIMUM_LANE_CHANGE_DISTANCE_FACTOR } from '#/traffic/lanes/laneChangeDistance';
import type { Lane, LaneGraph, LaneId } from '#/traffic/lanes/laneGraph';
import {
    createVehiclePathMetrics,
    sampleVehiclePath,
    type VehiclePathMetrics,
} from '#/traffic/vehicles/vehiclePath';

/**
 * Describes a requested geometric lane change.
 *
 * Distances are measured along the source lane in its travel direction.
 */
export interface LaneChangeTrajectoryRequest {
    readonly graph: LaneGraph;
    readonly layout: RoadRenderLayout;
    readonly sourceLaneId: LaneId;
    readonly targetLaneId: LaneId;
    readonly startDistance: number;
    readonly longitudinalDistance: number;
    readonly vehicleLength: number;
    readonly vehicleWidth: number;
    /**
     * Supplies the active route path when it starts inside the source lane.
     */
    readonly entryPath?: {
        readonly metrics: VehiclePathMetrics;
        readonly distance: number;
    };
    /**
     * Supplies a continuation path and its absolute target-lane start distance.
     */
    readonly exitPath?: {
        readonly metrics: VehiclePathMetrics;
        readonly laneStartDistance: number;
    };
}

/**
 * Reports a geometric trajectory or the reason it cannot be constructed.
 *
 * A successful result does not imply that crossing markings is legal or that
 * the maneuver is safe in traffic.
 */
export type LaneChangeTrajectoryResult =
    | {
          readonly success: true;
          readonly points: readonly RoadPoint[];
          readonly controlPoints: readonly [
              RoadPoint,
              RoadPoint,
              RoadPoint,
              RoadPoint,
          ];
          readonly sourceStartDistance: number;
          readonly sourceEndDistance: number;
          readonly targetEndDistance: number;
      }
    | {
          readonly success: false;
          readonly reason:
              | 'invalid-request'
              | 'non-adjacent-lanes'
              | 'invalid-geometry'
              | 'insufficient-distance'
              | 'outside-pavement';
      };

const EPSILON: number = 0.000001;
const SAMPLE_SPACING: number = 0.05;
const MINIMUM_SAMPLES: number = 32;

/**
 * Builds a cubic trajectory and checks its sampled vehicle footprint.
 *
 * The segment's rendered pavement is checked without junction surfaces.
 * The existing pavement checker tests sampled footprints, not a continuous
 * swept volume.
 * Curves that fail the correspondence or containment checks are rejected.
 * Endpoint directions match the supplied route paths, or the full lane
 * centerlines when route paths are not supplied.
 */
export function buildLaneChangeTrajectory(
    request: LaneChangeTrajectoryRequest,
): LaneChangeTrajectoryResult {
    if (!isValidRequest(request)) {
        return { success: false, reason: 'invalid-request' };
    }
    const source: Lane | undefined = request.graph.lanes.find(
        (lane) => lane.id === request.sourceLaneId,
    );
    const target: Lane | undefined = request.graph.lanes.find(
        (lane) => lane.id === request.targetLaneId,
    );
    if (
        source === undefined ||
        target === undefined ||
        !['left', 'right'].some(
            (direction) =>
                findAdjacentLane(
                    request.graph,
                    source.id,
                    direction === 'left' ? 'left' : 'right',
                )?.id === target.id,
        )
    ) {
        return { success: false, reason: 'non-adjacent-lanes' };
    }
    const section: RoadRenderSection | undefined = request.layout.sections.find(
        (candidate) => candidate.id === source.segmentId,
    );
    if (section === undefined || section.profile !== source.roadProfile) {
        return { success: false, reason: 'invalid-geometry' };
    }
    return createTrajectory(request, source, target, section);
}

interface PathPosition {
    readonly distance: number;
    readonly point: RoadPoint;
    readonly tangent: RoadPoint;
}

function createTrajectory(
    request: LaneChangeTrajectoryRequest,
    source: Lane,
    target: Lane,
    section: RoadRenderSection,
): LaneChangeTrajectoryResult {
    const start: PathPosition | null = positionAtDistance(
        source.centerline,
        request.startDistance,
    );
    const end: PathPosition | null = positionAtDistance(
        source.centerline,
        request.startDistance + request.longitudinalDistance,
    );
    if (start === null || end === null) {
        return { success: false, reason: 'insufficient-distance' };
    }
    const targetStart: PathPosition | null = projectPoint(
        target.centerline,
        start.point,
    );
    const targetEnd: PathPosition | null = projectPoint(
        target.centerline,
        end.point,
    );
    if (
        targetStart === null ||
        targetEnd === null ||
        !hasEndpointTangent(source.centerline, start.distance) ||
        !hasEndpointTangent(target.centerline, targetEnd.distance) ||
        !isCorrespondingPosition(start, targetStart, source.width) ||
        !isCorrespondingPosition(end, targetEnd, source.width) ||
        targetEnd.distance <= targetStart.distance
    ) {
        return { success: false, reason: 'invalid-geometry' };
    }
    const sourceMetrics: VehiclePathMetrics | null = createVehiclePathMetrics(
        source.centerline,
    );
    const targetMetrics: VehiclePathMetrics | null = createVehiclePathMetrics(
        target.centerline,
    );
    if (sourceMetrics === null || targetMetrics === null) {
        return { success: false, reason: 'invalid-geometry' };
    }
    const entryPath: VehiclePathMetrics =
        request.entryPath?.metrics ?? sourceMetrics;
    const entryDistance: number = request.entryPath?.distance ?? start.distance;
    if (
        !Number.isFinite(entryDistance) ||
        entryDistance < 0 ||
        entryDistance > entryPath.length
    ) {
        return { success: false, reason: 'invalid-geometry' };
    }
    const entrySample = sampleVehiclePath(entryPath, entryDistance);
    if (
        !Number.isFinite(entrySample.headingRadians) ||
        !Number.isFinite(entrySample.position.x) ||
        !Number.isFinite(entrySample.position.z) ||
        Math.hypot(
            entrySample.position.x - start.point.x,
            entrySample.position.z - start.point.z,
        ) > EPSILON
    ) {
        return { success: false, reason: 'invalid-geometry' };
    }
    const entryHeading: number = entrySample.headingRadians;
    const exitPath: VehiclePathMetrics =
        request.exitPath?.metrics ?? targetMetrics;
    const exitDistance: number =
        targetEnd.distance - (request.exitPath?.laneStartDistance ?? 0);
    if (
        !Number.isFinite(exitDistance) ||
        exitDistance < 0 ||
        exitDistance > exitPath.length
    ) {
        return { success: false, reason: 'invalid-geometry' };
    }
    const exitSample = sampleVehiclePath(exitPath, exitDistance);
    if (
        !Number.isFinite(exitSample.headingRadians) ||
        !Number.isFinite(exitSample.position.x) ||
        !Number.isFinite(exitSample.position.z) ||
        Math.hypot(
            exitSample.position.x - targetEnd.point.x,
            exitSample.position.z - targetEnd.point.z,
        ) > EPSILON
    ) {
        return { success: false, reason: 'invalid-geometry' };
    }
    const exitHeading: number = exitSample.headingRadians;
    const entryTangent: RoadPoint = headingDirection(entryHeading);
    const exitTangent: RoadPoint = headingDirection(exitHeading);
    const controls: readonly [RoadPoint, RoadPoint, RoadPoint, RoadPoint] = [
        start.point,
        move(start.point, entryTangent, request.longitudinalDistance / 3),
        move(targetEnd.point, exitTangent, -request.longitudinalDistance / 3),
        targetEnd.point,
    ];
    const points: readonly RoadPoint[] = sampleCurve(
        controls,
        request.longitudinalDistance,
        entryTangent,
        exitTangent,
    );
    if (
        !hasForwardProgress(
            points,
            source.centerline,
            target.centerline,
            source.width,
        )
    ) {
        return { success: false, reason: 'invalid-geometry' };
    }
    if (
        !isVehiclePathWithinPavement(
            { junctions: [], sections: [section] },
            points,
            request.vehicleLength,
            request.vehicleWidth,
        )
    ) {
        return { success: false, reason: 'outside-pavement' };
    }
    return {
        success: true,
        points,
        controlPoints: controls,
        sourceStartDistance: start.distance,
        sourceEndDistance: end.distance,
        targetEndDistance: targetEnd.distance,
    };
}

function hasEndpointTangent(
    points: readonly RoadPoint[],
    distance: number,
): boolean {
    let prefix: number = 0;
    for (let index: number = 1; index < points.length - 1; index += 1) {
        const previous: RoadPoint = points[index - 1];
        const current: RoadPoint = points[index];
        const next: RoadPoint = points[index + 1];
        const firstLength: number = Math.hypot(
            current.x - previous.x,
            current.z - previous.z,
        );
        const secondLength: number = Math.hypot(
            next.x - current.x,
            next.z - current.z,
        );
        if (firstLength <= EPSILON || secondLength <= EPSILON) return false;
        prefix += firstLength;
        if (Math.abs(prefix - distance) <= EPSILON) {
            const cross: number =
                (current.x - previous.x) * (next.z - current.z) -
                (current.z - previous.z) * (next.x - current.x);
            const dot: number =
                (current.x - previous.x) * (next.x - current.x) +
                (current.z - previous.z) * (next.z - current.z);
            return (
                Math.abs(cross) <= EPSILON * firstLength * secondLength &&
                dot > 0
            );
        }
    }
    return true;
}

function isValidRequest(request: LaneChangeTrajectoryRequest): boolean {
    return (
        Number.isFinite(request.startDistance) &&
        request.startDistance >= 0 &&
        Number.isFinite(request.longitudinalDistance) &&
        request.longitudinalDistance > 0 &&
        Number.isFinite(request.vehicleLength) &&
        request.vehicleLength > 0 &&
        Number.isFinite(request.vehicleWidth) &&
        request.vehicleWidth > 0 &&
        request.longitudinalDistance >=
            request.vehicleLength * MINIMUM_LANE_CHANGE_DISTANCE_FACTOR
    );
}

function positionAtDistance(
    points: readonly RoadPoint[],
    distance: number,
): PathPosition | null {
    let remaining: number = distance;
    for (let index: number = 1; index < points.length; index += 1) {
        const start: RoadPoint = points[index - 1];
        const end: RoadPoint = points[index];
        const length: number = Math.hypot(end.x - start.x, end.z - start.z);
        if (!Number.isFinite(length) || length <= EPSILON) return null;
        if (remaining <= length) {
            const tangent: RoadPoint = {
                x: (end.x - start.x) / length,
                z: (end.z - start.z) / length,
            };
            return {
                distance,
                point: move(start, tangent, remaining),
                tangent,
            };
        }
        remaining -= length;
    }
    return null;
}

function projectPoint(
    points: readonly RoadPoint[],
    point: RoadPoint,
): PathPosition | null {
    let best: PathPosition | null = null;
    let bestSquaredDistance: number = Number.POSITIVE_INFINITY;
    let prefix: number = 0;
    for (let index: number = 1; index < points.length; index += 1) {
        const start: RoadPoint = points[index - 1];
        const end: RoadPoint = points[index];
        const length: number = Math.hypot(end.x - start.x, end.z - start.z);
        if (!Number.isFinite(length) || length <= EPSILON) return null;
        const tangent: RoadPoint = {
            x: (end.x - start.x) / length,
            z: (end.z - start.z) / length,
        };
        const along: number = Math.max(
            0,
            Math.min(
                length,
                (point.x - start.x) * tangent.x +
                    (point.z - start.z) * tangent.z,
            ),
        );
        const projected: RoadPoint = move(start, tangent, along);
        const squared: number =
            (point.x - projected.x) ** 2 + (point.z - projected.z) ** 2;
        if (squared < bestSquaredDistance) {
            bestSquaredDistance = squared;
            best = { distance: prefix + along, point: projected, tangent };
        }
        prefix += length;
    }
    return best;
}

function isCorrespondingPosition(
    source: PathPosition,
    target: PathPosition,
    width: number,
): boolean {
    const separation: number = Math.hypot(
        source.point.x - target.point.x,
        source.point.z - target.point.z,
    );
    return (
        Number.isFinite(width) &&
        width > 0 &&
        separation >= width * 0.75 &&
        separation <= width * 1.25 &&
        source.tangent.x * target.tangent.x +
            source.tangent.z * target.tangent.z >
            0.95
    );
}

function hasForwardProgress(
    points: readonly RoadPoint[],
    source: readonly RoadPoint[],
    target: readonly RoadPoint[],
    width: number,
): boolean {
    let previousSource: number = -1;
    let previousTarget: number = -1;
    for (const point of points) {
        const sourcePosition: PathPosition | null = projectPoint(source, point);
        const targetPosition: PathPosition | null = projectPoint(target, point);
        const correspondingTarget: PathPosition | null =
            sourcePosition === null
                ? null
                : projectPoint(target, sourcePosition.point);
        if (
            sourcePosition === null ||
            targetPosition === null ||
            correspondingTarget === null ||
            sourcePosition.distance + EPSILON < previousSource ||
            targetPosition.distance + EPSILON < previousTarget ||
            !isCorrespondingPosition(
                sourcePosition,
                correspondingTarget,
                width,
            ) ||
            Math.hypot(
                point.x - sourcePosition.point.x,
                point.z - sourcePosition.point.z,
            ) >
                width * 1.1 ||
            Math.hypot(
                point.x - targetPosition.point.x,
                point.z - targetPosition.point.z,
            ) >
                width * 1.1
        )
            return false;
        previousSource = sourcePosition.distance;
        previousTarget = targetPosition.distance;
    }
    return true;
}

function sampleCurve(
    controls: readonly [RoadPoint, RoadPoint, RoadPoint, RoadPoint],
    length: number,
    entryTangent: RoadPoint,
    exitTangent: RoadPoint,
): readonly RoadPoint[] {
    const count: number = Math.max(
        MINIMUM_SAMPLES,
        Math.ceil(length / SAMPLE_SPACING),
    );
    const points: RoadPoint[] = Array.from(
        { length: count + 1 },
        (_, index) => {
            const t: number = index / count;
            const u: number = 1 - t;
            return {
                x:
                    u ** 3 * controls[0].x +
                    3 * u ** 2 * t * controls[1].x +
                    3 * u * t ** 2 * controls[2].x +
                    t ** 3 * controls[3].x,
                z:
                    u ** 3 * controls[0].z +
                    3 * u ** 2 * t * controls[1].z +
                    3 * u * t ** 2 * controls[2].z +
                    t ** 3 * controls[3].z,
            };
        },
    );
    const entryLength: number = Math.hypot(
        points[1].x - points[0].x,
        points[1].z - points[0].z,
    );
    const exitLength: number = Math.hypot(
        points[count].x - points[count - 1].x,
        points[count].z - points[count - 1].z,
    );
    points[1] = move(points[0], entryTangent, entryLength);
    points[count - 1] = move(points[count], exitTangent, -exitLength);
    return points;
}

function headingDirection(heading: number): RoadPoint {
    return { x: Math.cos(heading), z: Math.sin(heading) };
}

function move(
    point: RoadPoint,
    tangent: RoadPoint,
    distance: number,
): RoadPoint {
    return {
        x: point.x + tangent.x * distance,
        z: point.z + tangent.z * distance,
    };
}
