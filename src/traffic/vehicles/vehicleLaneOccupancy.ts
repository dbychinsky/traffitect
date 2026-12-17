import type { RoadPoint } from '#/roads/model';
import type { Lane, LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    createFootprintPolygon,
    createVehicleFootprint,
    type VehicleFootprint,
} from '#/traffic/vehicles/vehicleFootprint';
import type { VehicleRuntime } from '#/traffic/vehicles/vehicleSimulationRuntime';

/**
 * Describes a conservative interval on one directed lane centerline.
 */
export interface VehicleLaneOccupancy {
    readonly laneId: string;
    readonly centerDistance: number;
    readonly startDistance: number;
    readonly endDistance: number;
}

/**
 * Contains a vehicle's lane occupancy or an explicit geometry failure.
 */
export type VehicleLaneOccupancyResult =
    | {
          readonly vehicleId: string;
          readonly success: true;
          readonly occupancies: readonly VehicleLaneOccupancy[];
      }
    | {
          readonly vehicleId: string;
          readonly success: false;
          readonly reason:
              | 'invalid-vehicle-footprint'
              | 'missing-lane'
              | 'invalid-lane-geometry'
              | 'ambiguous-lane-projection'
              | 'vehicle-outside-lane-corridor';
          readonly laneId: string | null;
      };

interface LaneProjection {
    readonly distance: number;
    readonly squaredOffset: number;
}

const GEOMETRY_EPSILON: number = 0.000001;
const PROJECTION_TIE_EPSILON: number = 0.000000000001;

/**
 * Resolves current physical occupancy without changing route ownership.
 *
 * A signaling vehicle occupies only its source lane.
 * During execution both lanes are included, even before the body reaches the
 * target lane, to provide a conservative basis for later traffic logic.
 * Connections do not have lane occupancy.
 */
export function resolveVehicleLaneOccupancy(
    graph: LaneGraph,
    runtime: VehicleRuntime,
): VehicleLaneOccupancyResult {
    const vehicle = runtime.currentVehicle;
    const laneIds: readonly string[] =
        runtime.laneChange?.phase === 'executing'
            ? [runtime.laneChange.sourceLaneId, runtime.laneChange.targetLaneId]
            : vehicle.path?.kind === 'lane'
              ? [vehicle.path.id]
              : [];
    if (laneIds.length === 0) {
        return Object.freeze({
            vehicleId: vehicle.id,
            success: true,
            occupancies: Object.freeze([]),
        });
    }

    const footprint: VehicleFootprint | null = createVehicleFootprint(vehicle);
    if (!isValidFootprint(footprint)) {
        return failure(vehicle.id, 'invalid-vehicle-footprint', null);
    }
    const occupancies: VehicleLaneOccupancy[] = [];
    for (const laneId of laneIds) {
        const lane: Lane | undefined = graph.lanes.find(
            (item) => item.id === laneId,
        );
        if (lane === undefined)
            return failure(vehicle.id, 'missing-lane', laneId);
        const resolved = resolveLaneInterval(lane, footprint);
        if (!resolved.success)
            return failure(vehicle.id, resolved.reason, laneId);
        occupancies.push(Object.freeze({ laneId, ...resolved.interval }));
    }
    return Object.freeze({
        vehicleId: vehicle.id,
        success: true,
        occupancies: Object.freeze(occupancies),
    });
}

type IntervalResult =
    | {
          readonly success: true;
          readonly interval: Omit<VehicleLaneOccupancy, 'laneId'>;
      }
    | {
          readonly success: false;
          readonly reason:
              | 'invalid-lane-geometry'
              | 'ambiguous-lane-projection'
              | 'vehicle-outside-lane-corridor';
      };

function resolveLaneInterval(
    lane: Lane,
    footprint: VehicleFootprint,
): IntervalResult {
    if (!isValidLane(lane)) {
        return { success: false, reason: 'invalid-lane-geometry' };
    }
    const projection = projectCenter(lane.centerline, footprint.position);
    if (projection === 'ambiguous') {
        return { success: false, reason: 'ambiguous-lane-projection' };
    }
    if (projection === null) {
        return { success: false, reason: 'invalid-lane-geometry' };
    }
    const radius: number = Math.hypot(footprint.length, footprint.width) / 2;
    const offset: number = Math.sqrt(projection.squaredOffset);
    if (!Number.isFinite(radius * 2 + offset)) {
        return { success: false, reason: 'invalid-lane-geometry' };
    }
    if (offset > lane.width * 2 + radius) {
        return { success: false, reason: 'vehicle-outside-lane-corridor' };
    }
    // Any nearest projection of the body must lie within this distance of its
    // center, by the triangle inequality and the body's circumscribed radius.
    return {
        success: true,
        interval: projectFootprintInterval(
            lane.centerline,
            footprint,
            projection,
            radius * 2 + offset,
        ),
    };
}

function isValidFootprint(
    footprint: VehicleFootprint | null,
): footprint is VehicleFootprint {
    return (
        footprint !== null &&
        Number.isFinite(footprint.position.x) &&
        Number.isFinite(footprint.position.z) &&
        Number.isFinite(footprint.headingRadians) &&
        Number.isFinite(footprint.length) &&
        footprint.length > 0 &&
        Number.isFinite(footprint.width) &&
        footprint.width > 0 &&
        Number.isFinite(Math.hypot(footprint.length, footprint.width)) &&
        createFootprintPolygon(footprint).corners.every(
            (point) => Number.isFinite(point.x) && Number.isFinite(point.z),
        )
    );
}

function isValidLane(lane: Lane): boolean {
    if (
        !Number.isFinite(lane.width) ||
        lane.width <= 0 ||
        lane.centerline.length < 2
    )
        return false;
    return lane.centerline.every((point, index) => {
        if (!Number.isFinite(point.x) || !Number.isFinite(point.z))
            return false;
        if (index === 0) return true;
        const previous = lane.centerline[index - 1];
        const length: number = Math.hypot(
            point.x - previous.x,
            point.z - previous.z,
        );
        return Number.isFinite(length) && length > GEOMETRY_EPSILON;
    });
}

function projectCenter(
    points: readonly RoadPoint[],
    center: RoadPoint,
): LaneProjection | 'ambiguous' | null {
    let best: LaneProjection | null = null;
    let isAmbiguous: boolean = false;
    let prefix: number = 0;
    for (let index = 1; index < points.length; index += 1) {
        const start = points[index - 1];
        const end = points[index];
        const length: number = Math.hypot(end.x - start.x, end.z - start.z);
        const candidate = projectOnSegment(center, start, end, length, prefix);
        if (
            !Number.isFinite(candidate.distance) ||
            !Number.isFinite(candidate.squaredOffset)
        )
            return null;
        if (
            best === null ||
            candidate.squaredOffset <
                best.squaredOffset - PROJECTION_TIE_EPSILON
        ) {
            best = candidate;
            isAmbiguous = false;
        } else if (
            Math.abs(candidate.squaredOffset - best.squaredOffset) <=
                PROJECTION_TIE_EPSILON &&
            Math.abs(candidate.distance - best.distance) > GEOMETRY_EPSILON
        ) {
            isAmbiguous = true;
        }
        prefix += length;
    }
    return isAmbiguous ? 'ambiguous' : best;
}

function projectOnSegment(
    point: RoadPoint,
    start: RoadPoint,
    end: RoadPoint,
    length: number,
    prefix: number,
): LaneProjection {
    const dx: number = (end.x - start.x) / length;
    const dz: number = (end.z - start.z) / length;
    const along: number = Math.max(
        0,
        Math.min(length, (point.x - start.x) * dx + (point.z - start.z) * dz),
    );
    return {
        distance: prefix + along,
        squaredOffset:
            (point.x - start.x - along * dx) ** 2 +
            (point.z - start.z - along * dz) ** 2,
    };
}

function projectFootprintInterval(
    points: readonly RoadPoint[],
    footprint: VehicleFootprint,
    center: LaneProjection,
    searchRadius: number,
): Omit<VehicleLaneOccupancy, 'laneId'> {
    const corners = createFootprintPolygon(footprint).corners;
    let startDistance: number = center.distance;
    let endDistance: number = center.distance;
    let prefix: number = 0;
    for (let index = 1; index < points.length; index += 1) {
        const start = points[index - 1];
        const end = points[index];
        const length: number = Math.hypot(end.x - start.x, end.z - start.z);
        const closest = projectOnSegment(
            footprint.position,
            start,
            end,
            length,
            prefix,
        );
        if (closest.squaredOffset <= searchRadius ** 2) {
            for (const corner of corners) {
                const projection = projectOnSegment(
                    corner,
                    start,
                    end,
                    length,
                    prefix,
                );
                startDistance = Math.min(startDistance, projection.distance);
                endDistance = Math.max(endDistance, projection.distance);
            }
        }
        prefix += length;
    }
    return { centerDistance: center.distance, startDistance, endDistance };
}

function failure(
    vehicleId: string,
    reason: Extract<VehicleLaneOccupancyResult, { success: false }>['reason'],
    laneId: string | null,
): VehicleLaneOccupancyResult {
    return Object.freeze({ vehicleId, success: false, reason, laneId });
}
