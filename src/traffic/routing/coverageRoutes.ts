import { calculateRoadPathLength } from '#/roads/roadGeometry';
import type {
    Lane,
    LaneConnection,
    LaneConnectionId,
    LaneGraph,
} from '#/traffic/lanes/laneGraph';
import type { CalculatedRoute, RoutingResult } from '#/traffic/routing/model';
import { findShortestRoute } from '#/traffic/routing/routeFinder';

/**
 * Builds deterministic routes that together traverse every effective lane
 * connection and every lane of a graph.
 *
 * Each connection gets one route from the start of its source lane to the end
 * of its target lane. The route is calculated by `findShortestRoute`, so it
 * uses only effective connections that have a validated trajectory. A
 * connection without a trajectory, or a route that does not traverse the
 * connection, gets no route. Lanes that no connection route covers get a route
 * over the whole lane.
 *
 * Routes are ordered by connection ID, then by lane ID.
 */
export function createConnectionCoverageRoutes(
    graph: LaneGraph,
): readonly CalculatedRoute[] {
    const lanesById: ReadonlyMap<string, Lane> = new Map(
        graph.lanes.map((lane) => [lane.id, lane]),
    );
    const trajectoryConnectionIds: ReadonlySet<LaneConnectionId> = new Set(
        graph.trajectories.map((trajectory) => trajectory.connectionId),
    );
    const routes: CalculatedRoute[] = [];
    const coveredLaneIds: Set<string> = new Set();

    for (const connection of [...graph.connections].sort(compareConnections)) {
        const route: CalculatedRoute | null = trajectoryConnectionIds.has(
            connection.id,
        )
            ? findConnectionRoute(graph, lanesById, connection)
            : null;

        if (route === null) {
            continue;
        }

        routes.push(route);

        for (const step of route.steps) {
            if (step.kind === 'lane') {
                coveredLaneIds.add(step.id);
            }
        }
    }

    for (const lane of [...graph.lanes].sort(compareLanes)) {
        if (coveredLaneIds.has(lane.id)) {
            continue;
        }

        const route: CalculatedRoute | null = findLaneRoute(graph, lane);

        if (route !== null) {
            routes.push(route);
        }
    }

    return Object.freeze(routes);
}

function findConnectionRoute(
    graph: LaneGraph,
    lanesById: ReadonlyMap<string, Lane>,
    connection: LaneConnection,
): CalculatedRoute | null {
    const sourceLane: Lane | undefined = lanesById.get(connection.sourceLaneId);
    const targetLane: Lane | undefined = lanesById.get(connection.targetLaneId);

    if (sourceLane === undefined || targetLane === undefined) {
        return null;
    }

    const result: RoutingResult = findShortestRoute(
        graph,
        { distance: 0, laneId: sourceLane.id },
        {
            distance: calculateRoadPathLength(targetLane.centerline),
            laneId: targetLane.id,
        },
    );

    return result.success &&
        result.route.steps.some(
            (step) => step.kind === 'connection' && step.id === connection.id,
        )
        ? result.route
        : null;
}

function findLaneRoute(graph: LaneGraph, lane: Lane): CalculatedRoute | null {
    const result: RoutingResult = findShortestRoute(
        graph,
        { distance: 0, laneId: lane.id },
        {
            distance: calculateRoadPathLength(lane.centerline),
            laneId: lane.id,
        },
    );

    return result.success ? result.route : null;
}

function compareConnections(
    first: LaneConnection,
    second: LaneConnection,
): number {
    return first.id.localeCompare(second.id);
}

function compareLanes(first: Lane, second: Lane): number {
    return first.id.localeCompare(second.id);
}
