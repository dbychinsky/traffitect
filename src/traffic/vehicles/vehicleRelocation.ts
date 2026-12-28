import type { RoadPoint } from '#/roads/model';
import {
    calculateDistance,
    normalizeAngle,
    projectPointOntoSegment,
} from '#/roads/roadNetworkPrimitives';
import type {
    Lane,
    LaneConnection,
    LaneGraph,
} from '#/traffic/lanes/laneGraph';
import type { RoutingLanePosition } from '#/traffic/routing/model';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import type {
    Vehicle,
    VehicleRoute,
    VehicleRouteStep,
} from '#/traffic/vehicles/vehicleModel';
import {
    createVehiclePathMetrics,
    sampleVehiclePath,
    type VehiclePathMetrics,
} from '#/traffic/vehicles/vehiclePath';
import {
    areSameLaneGeometry,
    createVehicleRouteFromCalculatedRoute,
    type ReconciledVehicleRoute,
} from '#/traffic/vehicles/vehicleRouteReconciliation';

/** A path lies under a vehicle when it is not farther away than this. */
const PATH_TOLERANCE: number = 0.05;
/** Largest difference between the direction of a path and of a vehicle. */
const HEADING_TOLERANCE: number = Math.PI / 12;

interface PathLocation {
    readonly distance: number;
    readonly length: number;
}

/**
 * Finds the lane under a vehicle after a road edit, and its way from there.
 *
 * Building a side road splits a road, and removing it joins both parts again.
 * The lanes get other IDs and lengths, but the pavement under a vehicle on that
 * road does not move, so the vehicle can keep driving.
 *
 * It returns null when the road under the vehicle is gone, or when the
 * destination cannot be reached.
 */
export function relocateVehicleRoute(
    vehicle: Vehicle,
    destination: RoutingLanePosition | undefined,
    previousGraph: LaneGraph,
    nextGraph: LaneGraph,
): ReconciledVehicleRoute | null {
    if (vehicle.position === null || destination === undefined) {
        return null;
    }

    const nextDestination: RoutingLanePosition = relocateLanePosition(
        destination,
        previousGraph,
        nextGraph,
    );
    const start: RoutingLanePosition | null = findLaneAt(
        nextGraph,
        vehicle.position,
        vehicle.headingRadians,
    );
    if (start !== null) {
        const result = findShortestRoute(nextGraph, start, nextDestination);

        return result.success
            ? {
                  initialDistance: 0,
                  route: createVehicleRouteFromCalculatedRoute(result.route),
                  shouldPause: false,
              }
            : null;
    }

    return findRouteFromConnection(
        nextGraph,
        vehicle.position,
        vehicle.headingRadians,
        nextDestination,
    );
}

/**
 * Returns the same place on the edited network, or the unchanged position when
 * its lane did not change or no lane is there any more.
 */
function relocateLanePosition(
    position: RoutingLanePosition,
    previousGraph: LaneGraph,
    nextGraph: LaneGraph,
): RoutingLanePosition {
    const previousLane: Lane | undefined = previousGraph.lanes.find(
        ({ id }) => id === position.laneId,
    );
    const nextLane: Lane | undefined = nextGraph.lanes.find(
        ({ id }) => id === position.laneId,
    );
    const metrics: VehiclePathMetrics | null =
        previousLane === undefined
            ? null
            : createVehiclePathMetrics(previousLane.centerline);
    if (
        metrics === null ||
        areSameLaneGeometry(previousLane?.centerline, nextLane?.centerline)
    ) {
        return position;
    }

    const place = sampleVehiclePath(metrics, position.distance);

    return (
        findLaneAt(nextGraph, place.position, place.headingRadians) ?? position
    );
}

function findLaneAt(
    graph: LaneGraph,
    position: RoadPoint,
    headingRadians: number,
): RoutingLanePosition | null {
    for (const lane of graph.lanes) {
        const location: PathLocation | null = locateOnPath(
            lane.centerline,
            position,
            headingRadians,
        );

        if (location !== null) {
            return { distance: location.distance, laneId: lane.id };
        }
    }

    return null;
}

/**
 * Continues inside a new junction, on the shortest way that starts under the
 * vehicle.
 */
function findRouteFromConnection(
    graph: LaneGraph,
    position: RoadPoint,
    headingRadians: number,
    destination: RoutingLanePosition,
): ReconciledVehicleRoute | null {
    const connectionsById: ReadonlyMap<string, LaneConnection> = new Map(
        graph.connections.map((connection) => [connection.id, connection]),
    );
    let best: {
        readonly distance: number;
        readonly initialDistance: number;
        readonly route: VehicleRoute;
    } | null = null;

    for (const { connectionId, points } of graph.trajectories) {
        const connection: LaneConnection | undefined =
            connectionsById.get(connectionId);
        const location: PathLocation | null = locateOnPath(
            points,
            position,
            headingRadians,
        );
        const sourceLane: Lane | undefined = graph.lanes.find(
            ({ id }) => id === connection?.sourceLaneId,
        );
        if (
            connection === undefined ||
            location === null ||
            sourceLane === undefined
        ) {
            continue;
        }

        const result = findShortestRoute(
            graph,
            { distance: 0, laneId: connection.targetLaneId },
            destination,
        );
        if (!result.success) {
            continue;
        }

        const distance: number =
            location.length - location.distance + result.route.distance;
        if (best !== null && best.distance <= distance) {
            continue;
        }

        const steps: readonly VehicleRouteStep[] = [
            { id: sourceLane.id, kind: 'lane' },
            { id: connection.id, kind: 'connection' },
            ...createVehicleRouteFromCalculatedRoute(result.route).steps,
        ];
        best = {
            distance,
            initialDistance:
                (createVehiclePathMetrics(sourceLane.centerline)?.length ?? 0) +
                location.distance,
            route: { destination, steps: Object.freeze(steps) },
        };
    }

    return best === null
        ? null
        : {
              initialDistance: best.initialDistance,
              route: best.route,
              shouldPause: false,
          };
}

/**
 * Returns the place on a path under a point, if the path leads the same way.
 */
function locateOnPath(
    points: readonly RoadPoint[],
    position: RoadPoint,
    headingRadians: number,
): PathLocation | null {
    let length: number = 0;
    let nearestOffset: number = PATH_TOLERANCE;
    let nearestDistance: number | null = null;

    for (let index: number = 1; index < points.length; index += 1) {
        const start: RoadPoint = points[index - 1];
        const end: RoadPoint = points[index];
        const sectionLength: number = calculateDistance(start, end);
        if (sectionLength === 0) {
            continue;
        }

        const nearest: RoadPoint = projectPointOntoSegment(
            position,
            start,
            end,
        );
        const offset: number = calculateDistance(position, nearest);
        const turn: number = normalizeAngle(
            Math.atan2(end.z - start.z, end.x - start.x) - headingRadians,
        );
        if (offset <= nearestOffset && Math.abs(turn) <= HEADING_TOLERANCE) {
            nearestOffset = offset;
            nearestDistance = length + calculateDistance(start, nearest);
        }
        length += sectionLength;
    }

    return nearestDistance === null
        ? null
        : { distance: Math.min(nearestDistance, length), length };
}
