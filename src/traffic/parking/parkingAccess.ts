import { findNearestRoadSegment, type RoadNetwork } from '#/roads/network';
import type { RoadPoint } from '#/roads/model';
import {
    calculateDistance,
    projectPointOntoSegment,
} from '#/roads/roadNetworkPrimitives';
import type { ParkingPlace, ParkingPose } from '#/scenery/parking';
import type { Lane, LaneGraph, LaneId } from '#/traffic/lanes/laneGraph';
import {
    createVehiclePathMetrics,
    sampleVehiclePath,
    type VehiclePathMetrics,
} from '#/traffic/vehicles/vehiclePath';

/**
 * Describes where a vehicle leaves or joins a lane beside a parking place.
 */
export interface ParkingLanePosition {
    readonly distance: number;
    /** The vehicle does not cross the opposite lane. */
    readonly isNearSide: boolean;
    readonly laneId: LaneId;
    readonly pose: ParkingPose;
}

/**
 * Lists the usable lane positions of one parking place.
 */
export interface ParkingAccess {
    readonly arrivals: readonly ParkingLanePosition[];
    readonly departures: readonly ParkingLanePosition[];
}

/** Distance along the lane that a vehicle needs to turn into a driveway. */
const TURN_DISTANCE: number = 0.75;
const LANE_END_MARGIN: number = 0.05;
/** An entrance ends at the pavement, so a road farther away is another one. */
const MAXIMUM_ROAD_DISTANCE: number = 1;

/**
 * Finds the lanes beside the entrance of a parking place.
 *
 * It uses the current roads, so an edited road keeps its homes connected. A
 * place without a road has no positions.
 */
export function resolveParkingAccess(
    network: RoadNetwork,
    graph: LaneGraph,
    place: ParkingPlace,
): ParkingAccess {
    const entrance: RoadPoint = place.entrance.position;
    const segmentId: string | undefined = findNearestRoadSegment(
        network,
        entrance,
        MAXIMUM_ROAD_DISTANCE,
    )?.segmentId;
    const closestByDirection: Map<string, LaneProjection> = new Map();

    for (const lane of graph.lanes) {
        if (lane.segmentId !== segmentId) continue;

        const projection: LaneProjection | null = projectOntoLane(
            lane,
            entrance,
        );
        const closest = closestByDirection.get(lane.startNodeId);
        if (
            projection !== null &&
            (closest === undefined || projection.offset < closest.offset)
        ) {
            closestByDirection.set(lane.startNodeId, projection);
        }
    }

    const lanes: readonly LaneProjection[] = [
        ...closestByDirection.values(),
    ].sort((first, second) => first.offset - second.offset);
    // A vehicle backs out of a driveway, but it drives forward out of a lot.
    const departureTurn: number =
        place.spaces[0]?.aisle === null ? -TURN_DISTANCE : TURN_DISTANCE;

    return {
        arrivals: lanes.map((lane, index) =>
            createLanePosition(lane, -TURN_DISTANCE, index === 0),
        ),
        departures: lanes.map((lane, index) =>
            createLanePosition(lane, departureTurn, index === 0),
        ),
    };
}

/** Contains the point of a lane that is closest to a position. */
export interface LaneProjection {
    readonly distance: number;
    readonly laneId: LaneId;
    readonly metrics: VehiclePathMetrics;
    readonly offset: number;
}

function createLanePosition(
    { distance, laneId, metrics }: LaneProjection,
    turnDistance: number,
    isNearSide: boolean,
): ParkingLanePosition {
    const position: number = Math.max(
        LANE_END_MARGIN,
        Math.min(metrics.length - LANE_END_MARGIN, distance + turnDistance),
    );

    return {
        distance: position,
        isNearSide,
        laneId,
        pose: sampleVehiclePath(metrics, position),
    };
}

/** Returns the closest point of a lane, or null for a lane without length. */
export function projectOntoLane(
    lane: Lane,
    point: RoadPoint,
): LaneProjection | null {
    const metrics: VehiclePathMetrics | null = createVehiclePathMetrics(
        lane.centerline,
    );
    if (metrics === null || metrics.length <= LANE_END_MARGIN * 2) return null;

    let distance: number = 0;
    let offset: number = Infinity;
    for (let index: number = 1; index < metrics.points.length; index += 1) {
        const start: RoadPoint = metrics.points[index - 1];
        const projected: RoadPoint = projectPointOntoSegment(
            point,
            start,
            metrics.points[index],
        );
        const candidate: number = calculateDistance(point, projected);
        if (candidate < offset) {
            offset = candidate;
            distance =
                metrics.segmentEndDistances[index - 1] +
                calculateDistance(start, projected);
        }
    }

    return { distance, laneId: lane.id, metrics, offset };
}
