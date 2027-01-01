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
    /**
     * Way between the lane and the turn at the entrance. It is empty beside a
     * lane. An entrance beside a place where the road changes its width lies
     * between two lanes.
     */
    readonly approach: readonly ParkingPose[];
    readonly distance: number;
    /** The vehicle does not cross the opposite lane. */
    readonly isNearSide: boolean;
    readonly laneId: LaneId;
    /** Place on the road where the vehicle turns. */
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
    const closestByDirection: Map<string, RoadsideWay> = new Map();
    const addWay = (direction: string, way: RoadsideWay): void => {
        const closest = closestByDirection.get(direction);
        if (
            closest === undefined ||
            way.projection.offset < closest.projection.offset
        ) {
            closestByDirection.set(direction, way);
        }
    };

    for (const lane of graph.lanes) {
        if (lane.segmentId !== segmentId) continue;

        const projection: LaneProjection | null = projectOntoLane(
            lane,
            entrance,
        );
        if (projection !== null) {
            addWay(lane.startNodeId, { passage: null, projection });
        }
    }
    for (const passage of findPassages(network, graph, segmentId)) {
        const projection: LaneProjection | null = projectOntoLane(
            { centerline: passage.points, id: passage.source.id },
            entrance,
        );
        if (projection !== null) {
            addWay(passage.direction, { passage, projection });
        }
    }

    const ways: readonly RoadsideWay[] = [...closestByDirection.values()].sort(
        (first, second) => first.projection.offset - second.projection.offset,
    );
    // A vehicle backs out of a driveway, but it drives forward out of a lot.
    const departureTurn: number =
        place.spaces[0]?.aisle === null ? -TURN_DISTANCE : TURN_DISTANCE;

    return {
        arrivals: ways.map((way, index) =>
            createArrivalPosition(way, index === 0),
        ),
        departures: ways.map((way, index) =>
            createDeparturePosition(way, departureTurn, index === 0),
        ),
    };
}

/** Describes a way beside an entrance: a lane, or a passage between two lanes. */
interface RoadsideWay {
    readonly passage: LanePassage | null;
    readonly projection: LaneProjection;
}

/** Leads through a place where two roads of different widths meet. */
interface LanePassage {
    /** Node at which the traffic enters the road beside the entrance. */
    readonly direction: string;
    readonly points: readonly RoadPoint[];
    readonly source: Lane;
    readonly target: Lane;
}

/** Lists the ways between a road and the roads that continue it. */
function findPassages(
    network: RoadNetwork,
    graph: LaneGraph,
    segmentId: string | undefined,
): readonly LanePassage[] {
    const segment = network.segments.find(({ id }) => id === segmentId);
    if (segment === undefined) return [];
    const nodeIds: ReadonlySet<string> = new Set(
        [segment.startNodeId, segment.endNodeId].filter(
            (nodeId) =>
                network.segments.filter(
                    ({ endNodeId, startNodeId }) =>
                        startNodeId === nodeId || endNodeId === nodeId,
                ).length === 2,
        ),
    );
    if (nodeIds.size === 0) return [];
    const lanesById: ReadonlyMap<LaneId, Lane> = new Map(
        graph.lanes.map((lane) => [lane.id, lane]),
    );

    return graph.connections.flatMap((connection) => {
        if (!nodeIds.has(connection.nodeId)) return [];
        const source: Lane | undefined = lanesById.get(connection.sourceLaneId);
        const target: Lane | undefined = lanesById.get(connection.targetLaneId);
        const points = graph.trajectories.find(
            ({ connectionId }) => connectionId === connection.id,
        )?.points;
        if (
            source === undefined ||
            target === undefined ||
            points === undefined
        ) {
            return [];
        }
        const own: Lane = source.segmentId === segmentId ? source : target;

        return [{ direction: own.startNodeId, points, source, target }];
    });
}

function createArrivalPosition(
    { passage, projection }: RoadsideWay,
    isNearSide: boolean,
): ParkingLanePosition {
    const turn: number = projection.distance - TURN_DISTANCE;
    if (passage === null)
        return createLanePosition(projection, turn, isNearSide);

    const source: LaneProjection = createLaneEnd(passage.source, 'end');

    return turn <= 0
        ? createLanePosition(source, source.distance + turn, isNearSide)
        : {
              ...createLanePosition(source, source.distance, isNearSide),
              approach: samplePassage(projection.metrics, 0, turn),
              pose: sampleVehiclePath(projection.metrics, turn),
          };
}

function createDeparturePosition(
    { passage, projection }: RoadsideWay,
    turnDistance: number,
    isNearSide: boolean,
): ParkingLanePosition {
    const turn: number = projection.distance + turnDistance;
    if (passage === null)
        return createLanePosition(projection, turn, isNearSide);

    const { length } = projection.metrics;
    const target: LaneProjection = createLaneEnd(passage.target, 'start');
    const start: number = Math.max(0, turn);

    return turn >= length
        ? createLanePosition(target, turn - length, isNearSide)
        : {
              ...createLanePosition(target, 0, isNearSide),
              approach: samplePassage(projection.metrics, start, length),
              pose: sampleVehiclePath(projection.metrics, start),
          };
}

function createLaneEnd(lane: Lane, endpoint: 'end' | 'start'): LaneProjection {
    // A connection only joins lanes with a length.
    const metrics: VehiclePathMetrics = createVehiclePathMetrics(
        lane.centerline,
    )!;

    return {
        distance: endpoint === 'end' ? metrics.length : 0,
        laneId: lane.id,
        metrics,
        offset: 0,
    };
}

/** Distance between two poses of an approach. */
const APPROACH_STEP: number = 0.25;

function samplePassage(
    metrics: VehiclePathMetrics,
    start: number,
    end: number,
): readonly ParkingPose[] {
    const count: number = Math.max(1, Math.ceil((end - start) / APPROACH_STEP));

    return Array.from({ length: count + 1 }, (_, index) =>
        sampleVehiclePath(metrics, start + ((end - start) * index) / count),
    );
}

/**
 * Finds the arrival that belongs to the lane position of a waiting vehicle. The
 * vehicle turns directly from its lane when the roads have changed meanwhile.
 */
export function findArrival(
    { arrivals }: ParkingAccess,
    lanePose: ParkingPose,
): Pick<ParkingLanePosition, 'approach' | 'pose'> {
    return (
        arrivals.find(
            ({ approach, pose }) =>
                calculateDistance(
                    (approach[0] ?? pose).position,
                    lanePose.position,
                ) <=
                LANE_END_MARGIN * 2,
        ) ?? { approach: [], pose: lanePose }
    );
}

/** Contains the point of a lane that is closest to a position. */
export interface LaneProjection {
    readonly distance: number;
    readonly laneId: LaneId;
    readonly metrics: VehiclePathMetrics;
    readonly offset: number;
}

function createLanePosition(
    { laneId, metrics }: LaneProjection,
    distance: number,
    isNearSide: boolean,
): ParkingLanePosition {
    const position: number = Math.max(
        LANE_END_MARGIN,
        Math.min(metrics.length - LANE_END_MARGIN, distance),
    );

    return {
        approach: [],
        distance: position,
        isNearSide,
        laneId,
        pose: sampleVehiclePath(metrics, position),
    };
}

/** Returns the closest point of a lane, or null for a lane without length. */
export function projectOntoLane(
    lane: Pick<Lane, 'centerline' | 'id'>,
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
