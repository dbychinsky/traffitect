import type {
    Lane,
    LaneConnection,
    LaneConnectionId,
    LaneGraph,
    LaneId,
} from '#/traffic/lanes/laneGraph';
import type {
    VehicleRoute,
    VehicleRouteStep,
} from '#/traffic/vehicles/vehicleModel';

/**
 * Builds a deterministic route from the longest available chain of lane links.
 */
export function createDemoVehicleRoute(graph: LaneGraph): VehicleRoute | null {
    const traversableConnectionIds: ReadonlySet<LaneConnectionId> =
        createTraversableConnectionIds(graph);
    const lanesById: ReadonlyMap<LaneId, Lane> = new Map(
        graph.lanes.map((lane) => [lane.id, lane]),
    );
    const connectionsBySourceLaneId: ReadonlyMap<
        LaneId,
        readonly LaneConnection[]
    > = createConnectionsBySourceLaneId(graph, traversableConnectionIds);
    const routes: readonly VehicleRoute[] = graph.lanes
        .map((lane) =>
            createRouteFromLane(
                lane.id,
                connectionsBySourceLaneId,
                new Set<LaneId>(),
                lanesById,
            ),
        )
        .filter((route): route is VehicleRoute => route !== null);

    return selectPreferredRoute(routes, lanesById);
}

function createTraversableConnectionIds(
    graph: LaneGraph,
): ReadonlySet<LaneConnectionId> {
    const issueIds: ReadonlySet<LaneConnectionId> = new Set(
        graph.trajectoryIssues.map((issue) => issue.connectionId),
    );
    const trajectoryIds: ReadonlySet<LaneConnectionId> = new Set(
        graph.trajectories.map((trajectory) => trajectory.connectionId),
    );

    return new Set(
        graph.connections
            .filter(
                (connection) =>
                    !issueIds.has(connection.id) &&
                    trajectoryIds.has(connection.id),
            )
            .map((connection) => connection.id),
    );
}

function createConnectionsBySourceLaneId(
    graph: LaneGraph,
    traversableConnectionIds: ReadonlySet<LaneConnectionId>,
): ReadonlyMap<LaneId, readonly LaneConnection[]> {
    const connectionsBySourceLaneId: Map<LaneId, LaneConnection[]> = new Map();

    for (const connection of graph.connections) {
        if (!traversableConnectionIds.has(connection.id)) {
            continue;
        }

        const sourceConnections: LaneConnection[] =
            connectionsBySourceLaneId.get(connection.sourceLaneId) ?? [];
        sourceConnections.push(connection);
        connectionsBySourceLaneId.set(
            connection.sourceLaneId,
            sourceConnections,
        );
    }

    return new Map(
        [...connectionsBySourceLaneId.entries()].map(
            ([laneId, connections]) => [
                laneId,
                Object.freeze([...connections].sort(compareConnections)),
            ],
        ),
    );
}

function createRouteFromLane(
    laneId: LaneId,
    connectionsBySourceLaneId: ReadonlyMap<LaneId, readonly LaneConnection[]>,
    visitedLaneIds: ReadonlySet<LaneId>,
    lanesById: ReadonlyMap<LaneId, Lane>,
): VehicleRoute | null {
    if (visitedLaneIds.has(laneId)) {
        return null;
    }

    const nextVisitedLaneIds: Set<LaneId> = new Set(visitedLaneIds);
    nextVisitedLaneIds.add(laneId);
    const initialStep: VehicleRouteStep = { id: laneId, kind: 'lane' };
    const outgoingConnections: readonly LaneConnection[] =
        connectionsBySourceLaneId.get(laneId) ?? [];
    const continuationRoutes: VehicleRoute[] = [];

    for (const connection of outgoingConnections) {
        const route: VehicleRoute | null = createRouteFromLane(
            connection.targetLaneId,
            connectionsBySourceLaneId,
            nextVisitedLaneIds,
            lanesById,
        );

        if (route !== null) {
            continuationRoutes.push(
                prependConnection(connection, route, initialStep),
            );
        }
    }

    return selectPreferredRoute(
        [createVehicleRoute([initialStep]), ...continuationRoutes],
        lanesById,
    );
}

function prependConnection(
    connection: LaneConnection,
    route: VehicleRoute,
    initialStep: VehicleRouteStep,
): VehicleRoute {
    return createVehicleRoute([
        initialStep,
        { id: connection.id, kind: 'connection' },
        ...route.steps,
    ]);
}

function selectPreferredRoute(
    routes: readonly VehicleRoute[],
    lanesById: ReadonlyMap<LaneId, Lane>,
): VehicleRoute | null {
    if (routes.length === 0) {
        return null;
    }

    return [...routes].sort((first, second) =>
        compareRoutes(first, second, lanesById),
    )[0];
}

function createVehicleRoute(steps: readonly VehicleRouteStep[]): VehicleRoute {
    return Object.freeze({ steps: Object.freeze([...steps]) });
}

function compareConnections(
    first: LaneConnection,
    second: LaneConnection,
): number {
    return first.id.localeCompare(second.id);
}

function compareRoutes(
    first: VehicleRoute,
    second: VehicleRoute,
    lanesById: ReadonlyMap<LaneId, Lane>,
): number {
    const firstConnectionCount: number = countRouteConnections(first);
    const secondConnectionCount: number = countRouteConnections(second);

    if (firstConnectionCount !== secondConnectionCount) {
        return secondConnectionCount - firstConnectionCount;
    }

    const isFirstStartForward: boolean = isForwardLaneStart(first, lanesById);
    const isSecondStartForward: boolean = isForwardLaneStart(second, lanesById);

    if (isFirstStartForward !== isSecondStartForward) {
        return isFirstStartForward ? -1 : 1;
    }

    return getRouteKey(first).localeCompare(getRouteKey(second));
}

function isForwardLaneStart(
    route: VehicleRoute,
    lanesById: ReadonlyMap<LaneId, Lane>,
): boolean {
    const firstStep: VehicleRouteStep | undefined = route.steps[0];

    return (
        firstStep?.kind === 'lane' &&
        lanesById.get(firstStep.id)?.direction === 'forward'
    );
}

function countRouteConnections(route: VehicleRoute): number {
    return route.steps.filter((step) => step.kind === 'connection').length;
}

function getRouteKey(route: VehicleRoute): string {
    return route.steps.map((step) => `${step.kind}:${step.id}`).join('|');
}
