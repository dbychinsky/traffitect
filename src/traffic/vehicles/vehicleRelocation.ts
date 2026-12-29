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
import { findExitLaneEndpoints } from '#/traffic/routing/laneEndpoints';
import {
    findShortestRoute,
    findShortestRouteToAny,
} from '#/traffic/routing/routeFinder';
import { resolveVehicleRoutePaths } from '#/traffic/vehicles/routePaths';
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
    hasSameLaneChangeGeometry,
    type ReconciledVehicleRoute,
} from '#/traffic/vehicles/vehicleRouteReconciliation';
import type {
    VehicleLaneChange,
    VehicleRuntime,
} from '#/traffic/vehicles/vehicleSimulationRuntime';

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
 * The destination is a place on the edited network.
 * It returns null when the road under the vehicle is gone, or when the
 * destination cannot be reached.
 */
export function relocateVehicleRoute(
    vehicle: Vehicle,
    nextDestination: RoutingLanePosition | undefined,
    nextGraph: LaneGraph,
): ReconciledVehicleRoute | null {
    if (vehicle.position === null || nextDestination === undefined) {
        return null;
    }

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
 * Checks whether an edit changed the roads, and not only their use.
 */
export function hasRoadGeometryChanged(
    previousGraph: LaneGraph,
    nextGraph: LaneGraph,
): boolean {
    const previousLanesById: ReadonlyMap<string, Lane> = new Map(
        previousGraph.lanes.map((lane) => [lane.id, lane]),
    );

    return (
        previousGraph.lanes.length !== nextGraph.lanes.length ||
        nextGraph.lanes.some(
            ({ centerline, id }) =>
                !areSameLaneGeometry(
                    previousLanesById.get(id)?.centerline,
                    centerline,
                ),
        )
    );
}

/**
 * Describes where a vehicle drives after a road edit.
 */
export interface VehicleDestinationAfterRoadEdit {
    /** Place on the edited network, or null when the vehicle cannot leave it. */
    readonly destination: RoutingLanePosition | null;
    readonly isRedirected: boolean;
}

/**
 * Finds the destination of a vehicle on the edited network.
 *
 * When the previous destination cannot be reached any more, the vehicle drives
 * to the nearest place where it can leave the network.
 */
export function resolveDestinationAfterRoadEdit(
    runtime: VehicleRuntime,
    destination: RoutingLanePosition,
    previousGraph: LaneGraph,
    nextGraph: LaneGraph,
): VehicleDestinationAfterRoadEdit {
    const nextDestination: RoutingLanePosition = relocateLanePosition(
        destination,
        previousGraph,
        nextGraph,
    );
    const kept: VehicleDestinationAfterRoadEdit = {
        destination: nextDestination,
        isRedirected: false,
    };
    const steps: readonly VehicleRouteStep[] = getRemainingLaneSteps(runtime);
    if (
        nextDestination === destination &&
        steps.length > 0 &&
        resolveVehicleRoutePaths(nextGraph, { destination, steps }).length ===
            steps.length
    ) {
        return kept;
    }

    const start: RoutingLanePosition | null = findNextLaneStart(
        runtime,
        previousGraph,
        nextGraph,
    );
    if (start === null) {
        return kept;
    }

    const result = findShortestRoute(nextGraph, start, nextDestination);
    if (result.success || result.reason === 'invalid-start') {
        return kept;
    }

    const exitResult = findShortestRouteToAny(
        nextGraph,
        start,
        findExitLaneEndpoints(nextGraph).map(({ laneId, length }) => ({
            distance: length,
            laneId,
        })),
    );

    return {
        destination: exitResult.success ? exitResult.route.destination : null,
        isRedirected: true,
    };
}

/**
 * Gives a vehicle a new destination and drops decisions about the previous one.
 */
export function createRedirectedRuntime(
    runtime: VehicleRuntime,
    destination: RoutingLanePosition,
): VehicleRuntime {
    const redirectManeuver = (
        maneuver: VehicleLaneChange | null,
    ): VehicleLaneChange | null =>
        maneuver === null
            ? null
            : {
                  ...maneuver,
                  continuation: { ...maneuver.continuation, destination },
              };

    return {
        ...runtime,
        autonomousIntentRouteStepIndex: 0,
        isAutomaticMandatoryTurnIntent: false,
        laneChange: redirectManeuver(runtime.laneChange),
        mandatoryTurnIntent: null,
        overtaking: null,
        route:
            runtime.route === null ? null : { ...runtime.route, destination },
        suspendedLaneChange: redirectManeuver(runtime.suspendedLaneChange),
    };
}

/**
 * Returns the route from the first lane where a vehicle can choose its way.
 */
function getRemainingLaneSteps(
    runtime: VehicleRuntime,
): readonly VehicleRouteStep[] {
    const maneuver: VehicleLaneChange | null = getExecutingLaneChange(runtime);
    if (maneuver !== null) {
        return maneuver.continuation.steps;
    }

    const firstStepIndex: number =
        runtime.currentVehicle.path?.kind === 'connection'
            ? runtime.routeStepIndex + 1
            : runtime.routeStepIndex;

    return runtime.route?.steps.slice(firstStepIndex) ?? [];
}

/**
 * Finds the first place on the edited network where a vehicle can choose its
 * way: below it, behind its connection, or behind its lane change.
 */
function findNextLaneStart(
    runtime: VehicleRuntime,
    previousGraph: LaneGraph,
    nextGraph: LaneGraph,
): RoutingLanePosition | null {
    const { headingRadians, path, position } = runtime.currentVehicle;
    const maneuver: VehicleLaneChange | null = getExecutingLaneChange(runtime);
    if (maneuver !== null) {
        return hasSameLaneChangeGeometry(
            runtime,
            maneuver,
            previousGraph,
            nextGraph,
        )
            ? {
                  distance:
                      maneuver.sourceStartProgress + maneuver.sourceDistance,
                  laneId: maneuver.targetLaneId,
              }
            : null;
    }
    if (path?.kind === 'connection') {
        const targetLaneId: string | undefined = previousGraph.connections.find(
            ({ id }) => id === path.id,
        )?.targetLaneId;

        return targetLaneId === undefined
            ? null
            : relocateLanePosition(
                  { distance: 0, laneId: targetLaneId },
                  previousGraph,
                  nextGraph,
              );
    }

    return position === null
        ? null
        : findLaneAt(nextGraph, position, headingRadians);
}

function getExecutingLaneChange(
    runtime: VehicleRuntime,
): VehicleLaneChange | null {
    return runtime.laneChange?.phase === 'executing'
        ? runtime.laneChange
        : runtime.suspendedLaneChange;
}

/**
 * Checks whether an edit removed the road that a vehicle is driving on.
 *
 * A vehicle inside a junction also needs the roads at both ends of its
 * connection, because it cannot finish the movement without them.
 */
export function isVehicleRoadRemoved(
    vehicle: Vehicle,
    previousGraph: LaneGraph,
    nextGraph: LaneGraph,
): boolean {
    const { path, position } = vehicle;
    if (position === null) {
        return false;
    }

    const connectionPoints: readonly RoadPoint[] =
        path?.kind === 'connection'
            ? (previousGraph.trajectories.find(
                  ({ connectionId }) => connectionId === path.id,
              )?.points ?? [])
            : [];

    return [
        position,
        ...connectionPoints.slice(0, 1),
        ...connectionPoints.slice(-1),
    ].some((point) => !isOnRoad(nextGraph, point));
}

function isOnRoad(graph: LaneGraph, point: RoadPoint): boolean {
    const lanesById: ReadonlyMap<string, Lane> = new Map(
        graph.lanes.map((lane) => [lane.id, lane]),
    );
    const sourceLaneIds: ReadonlyMap<string, string> = new Map(
        graph.connections.map(({ id, sourceLaneId }) => [id, sourceLaneId]),
    );

    return (
        graph.lanes.some(({ centerline, width }) =>
            isNearPath(centerline, point, width / 2),
        ) ||
        graph.trajectories.some(({ connectionId, points }) => {
            const width: number =
                lanesById.get(sourceLaneIds.get(connectionId) ?? '')?.width ??
                0;

            return isNearPath(points, point, width / 2);
        })
    );
}

function isNearPath(
    points: readonly RoadPoint[],
    point: RoadPoint,
    maximumDistance: number,
): boolean {
    return points.some(
        (end, index) =>
            index > 0 &&
            calculateDistance(
                point,
                projectPointOntoSegment(point, points[index - 1], end),
            ) <=
                maximumDistance + PATH_TOLERANCE,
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
