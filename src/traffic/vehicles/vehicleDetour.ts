import type { LaneConnectionId, LaneGraph } from '#/traffic/lanes/laneGraph';
import type { LaneEndpoint } from '#/traffic/routing/laneEndpoints';
import type {
    CalculatedRoute,
    RoutingLanePosition,
    RoutingResult,
} from '#/traffic/routing/model';
import {
    findShortestRoute,
    findShortestRouteToAny,
    type RouteSearchOptions,
} from '#/traffic/routing/routeFinder';
import type { VehicleRoute } from '#/traffic/vehicles/vehicleModel';

/**
 * Describes the lane position and blocked turns of a vehicle that gave up
 * waiting.
 */
export interface VehicleDetourRequest {
    /**
     * Connections the vehicle must not use, such as the one it waited at.
     */
    readonly avoidedConnectionIds: ReadonlySet<LaneConnectionId>;
    /**
     * Lane and progress where the vehicle currently stands.
     */
    readonly current: RoutingLanePosition;
    /**
     * Destination of the vehicle's current route, when it has one.
     */
    readonly destination: RoutingLanePosition | undefined;
    /**
     * Network boundary exits used when no destination was assigned.
     */
    readonly exitLanes: readonly LaneEndpoint[];
    /**
     * Delays of the current traffic, when drivers look at it.
     */
    readonly searchOptions?: RouteSearchOptions;
}

/**
 * Finds a legal route from the current lane that avoids the given connections.
 *
 * An assigned destination is never replaced by another exit.
 * Without a destination, the shortest route to a network exit is used.
 */
export function findVehicleDetour(
    graph: LaneGraph,
    request: VehicleDetourRequest,
): CalculatedRoute | null {
    const options: RouteSearchOptions = {
        ...request.searchOptions,
        excludedConnectionIds: request.avoidedConnectionIds,
    };

    if (request.destination !== undefined) {
        const sameDestination: RoutingResult = findShortestRoute(
            graph,
            request.current,
            request.destination,
            options,
        );

        return sameDestination.success ? sameDestination.route : null;
    }

    // One search toward every other exit, instead of one search per exit.
    const otherExits: readonly RoutingLanePosition[] = request.exitLanes
        .filter((exit) => exit.laneId !== request.destination?.laneId)
        .map((exit) => ({ distance: exit.length, laneId: exit.laneId }));

    if (otherExits.length === 0) {
        return null;
    }

    const nearestExit: RoutingResult = findShortestRouteToAny(
        graph,
        request.current,
        otherExits,
        options,
    );

    return nearestExit.success ? nearestExit.route : null;
}

/**
 * Converts a detour into a vehicle route that keeps the vehicle's lane offset.
 *
 * The vehicle keeps its progress along the first lane path, so that path must
 * start at the same lane distance as the path the vehicle is already on, not at
 * the vehicle's current position.
 */
export function createDetourVehicleRoute(
    route: CalculatedRoute,
    laneStartOffset: number,
): VehicleRoute {
    return Object.freeze({
        destination: Object.freeze({ ...route.destination }),
        ...(route.plannedSegmentIds === undefined
            ? {}
            : { plannedSegmentIds: route.plannedSegmentIds }),
        start: Object.freeze({
            distance: laneStartOffset,
            laneId: route.start.laneId,
        }),
        steps: Object.freeze(
            route.steps.map((step) =>
                Object.freeze({ id: step.id, kind: step.kind }),
            ),
        ),
    });
}
