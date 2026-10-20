import type { LaneConnection, LaneGraph } from './laneGraph';

/** Selects a lane route endpoint by a source node or explicit lane ID. */
export type LaneRouteEndpoint =
    { readonly nodeId: string } | { readonly laneId: string };

/** Input for the deterministic directed lane shortest-path query. */
export interface DirectedLaneRouteRequest {
    readonly graph: LaneGraph;
    readonly origin: LaneRouteEndpoint;
    readonly destination: LaneRouteEndpoint;
    readonly unavailableSegmentIds?: ReadonlySet<string>;
    readonly unavailableLaneIds?: ReadonlySet<string>;
}

/** A directed lane route with ordered lanes, transitions and source nodes. */
export interface FoundDirectedLaneRoute {
    readonly kind: 'found';
    readonly laneIds: readonly string[];
    readonly connectionIds: readonly string[];
    readonly nodeIds: readonly string[];
    readonly totalDistance: number;
}

/** A valid directed request with no available lane path. */
export interface UnreachableDirectedLaneRoute {
    readonly kind: 'unreachable';
    readonly origin: LaneRouteEndpoint;
    readonly destination: LaneRouteEndpoint;
}

/** A request containing an unknown node or lane endpoint. */
export interface InvalidLaneRouteEndpoint {
    readonly kind: 'invalid-endpoint';
    readonly endpoint: 'origin' | 'destination';
    readonly id: string;
}

/** A request containing a closure ID not present in the derived graph. */
export interface InvalidLaneRouteClosure {
    readonly kind: 'invalid-closure';
    readonly ids: readonly string[];
}

/** A route query attempted against a graph with derivation diagnostics. */
export interface InvalidLaneRouteGraph {
    readonly kind: 'invalid-graph';
    readonly diagnostics: readonly string[];
}

/** The typed outcome of a directed lane route query. */
export type DirectedLaneRouteResult =
    | FoundDirectedLaneRoute
    | UnreachableDirectedLaneRoute
    | InvalidLaneRouteEndpoint
    | InvalidLaneRouteClosure
    | InvalidLaneRouteGraph;

/** Finds a deterministic shortest path over directed lanes and transitions. */
export function findDirectedLaneRoute(
    request: DirectedLaneRouteRequest,
): DirectedLaneRouteResult {
    if (request.graph.diagnostics.length > 0) {
        return {
            kind: 'invalid-graph',
            diagnostics: request.graph.diagnostics.map(
                ({ code, message }) => `${code}:${message}`,
            ),
        };
    }
    const invalidClosureIds = validateClosures(request);
    if (invalidClosureIds.length > 0) {
        return { kind: 'invalid-closure', ids: invalidClosureIds };
    }
    const originLanes = resolveOriginLanes(request);
    if (originLanes.status === 'invalid') {
        return originLanes.result;
    }
    const destinationLanes = resolveDestinationLanes(request);
    if (destinationLanes.status === 'invalid') {
        return destinationLanes.result;
    }
    if (
        isSameNodeEndpoint(request.origin, request.destination) &&
        'nodeId' in request.origin
    ) {
        return {
            kind: 'found',
            laneIds: [],
            connectionIds: [],
            nodeIds: [request.origin.nodeId],
            totalDistance: 0,
        };
    }
    const excludedLaneIds = createExcludedLaneIds(request);
    const path = searchLanePath(
        request.graph,
        originLanes.laneIds.filter((id) => !excludedLaneIds.has(id)),
        new Set(destinationLanes.laneIds),
        excludedLaneIds,
    );
    return path === undefined
        ? {
              kind: 'unreachable',
              origin: request.origin,
              destination: request.destination,
          }
        : path;
}

interface LanePath {
    readonly laneIds: readonly string[];
    readonly connectionIds: readonly string[];
    readonly totalDistance: number;
}

interface PendingLanePath {
    readonly laneId: string;
    readonly path: LanePath;
}

function searchLanePath(
    graph: LaneGraph,
    originLaneIds: readonly string[],
    destinationLaneIds: ReadonlySet<string>,
    excludedLaneIds: ReadonlySet<string>,
): FoundDirectedLaneRoute | undefined {
    const pendingLaneIds = new Set(originLaneIds);
    const bestPaths = new Map<string, LanePath>();
    for (const laneId of originLaneIds) {
        const lane = graph.lanes[laneId]!;
        bestPaths.set(laneId, {
            laneIds: [laneId],
            connectionIds: [],
            totalDistance: lane.length,
        });
    }
    while (pendingLaneIds.size > 0) {
        const current = getNextLanePath(pendingLaneIds, bestPaths);
        if (current === undefined) {
            return undefined;
        }
        pendingLaneIds.delete(current.laneId);
        if (destinationLaneIds.has(current.laneId)) {
            return toFoundRoute(graph, current.path);
        }
        for (const connectionId of graph.outgoingConnectionIds[
            current.laneId
        ] ?? []) {
            const connection = findConnection(graph, connectionId);
            if (
                connection === undefined ||
                excludedLaneIds.has(connection.toLaneId)
            ) {
                continue;
            }
            const nextLane = graph.lanes[connection.toLaneId];
            if (nextLane === undefined) {
                continue;
            }
            const candidate: LanePath = {
                laneIds: [...current.path.laneIds, nextLane.id],
                connectionIds: [...current.path.connectionIds, connection.id],
                totalDistance:
                    current.path.totalDistance +
                    connection.transitionLength +
                    nextLane.length,
            };
            const currentBest = bestPaths.get(nextLane.id);
            if (
                currentBest === undefined ||
                compareLanePaths(candidate, currentBest) < 0
            ) {
                bestPaths.set(nextLane.id, candidate);
                pendingLaneIds.add(nextLane.id);
            }
        }
    }
    return undefined;
}

function toFoundRoute(
    graph: LaneGraph,
    path: LanePath,
): FoundDirectedLaneRoute {
    const firstLane = graph.lanes[path.laneIds[0]!];
    const nodeIds =
        firstLane === undefined
            ? []
            : [
                  firstLane.entryNodeId,
                  ...path.laneIds.map(
                      (laneId) => graph.lanes[laneId]!.exitNodeId,
                  ),
              ];
    return { kind: 'found', ...path, nodeIds };
}

function getNextLanePath(
    pendingLaneIds: ReadonlySet<string>,
    bestPaths: ReadonlyMap<string, LanePath>,
): PendingLanePath | undefined {
    let next: PendingLanePath | undefined;
    for (const laneId of pendingLaneIds) {
        const path = bestPaths.get(laneId);
        if (
            path !== undefined &&
            (next === undefined || compareLanePaths(path, next.path) < 0)
        ) {
            next = { laneId, path };
        }
    }
    return next;
}

function compareLanePaths(first: LanePath, second: LanePath): number {
    return (
        first.totalDistance - second.totalDistance ||
        compareStringArrays(first.laneIds, second.laneIds) ||
        compareStringArrays(first.connectionIds, second.connectionIds)
    );
}

function resolveOriginLanes(request: DirectedLaneRouteRequest):
    | { readonly status: 'valid'; readonly laneIds: readonly string[] }
    | {
          readonly status: 'invalid';
          readonly result: InvalidLaneRouteEndpoint;
      } {
    if ('laneId' in request.origin) {
        return resolveExplicitLane(
            request.origin.laneId,
            'origin',
            request.graph,
        );
    }
    const laneIds = request.graph.lanesByEntryNodeId[request.origin.nodeId];
    return laneIds === undefined
        ? {
              status: 'invalid',
              result: {
                  kind: 'invalid-endpoint',
                  endpoint: 'origin',
                  id: request.origin.nodeId,
              },
          }
        : { status: 'valid', laneIds };
}

function resolveDestinationLanes(request: DirectedLaneRouteRequest):
    | { readonly status: 'valid'; readonly laneIds: readonly string[] }
    | {
          readonly status: 'invalid';
          readonly result: InvalidLaneRouteEndpoint;
      } {
    if ('laneId' in request.destination) {
        return resolveExplicitLane(
            request.destination.laneId,
            'destination',
            request.graph,
        );
    }
    const laneIds = request.graph.lanesByExitNodeId[request.destination.nodeId];
    return laneIds === undefined
        ? {
              status: 'invalid',
              result: {
                  kind: 'invalid-endpoint',
                  endpoint: 'destination',
                  id: request.destination.nodeId,
              },
          }
        : { status: 'valid', laneIds };
}

function resolveExplicitLane(
    laneId: string,
    endpoint: 'origin' | 'destination',
    graph: LaneGraph,
):
    | { readonly status: 'valid'; readonly laneIds: readonly string[] }
    | {
          readonly status: 'invalid';
          readonly result: InvalidLaneRouteEndpoint;
      } {
    return graph.lanes[laneId] === undefined
        ? {
              status: 'invalid',
              result: { kind: 'invalid-endpoint', endpoint, id: laneId },
          }
        : { status: 'valid', laneIds: [laneId] };
}

function validateClosures(
    request: DirectedLaneRouteRequest,
): readonly string[] {
    const ids = [
        ...(request.unavailableSegmentIds ?? []),
        ...(request.unavailableLaneIds ?? []),
    ];
    return ids
        .filter(
            (id) =>
                request.graph.lanes[id] === undefined &&
                !Object.values(request.graph.lanes).some(
                    (lane) => lane.segmentId === id,
                ),
        )
        .sort((first, second) => first.localeCompare(second));
}

function createExcludedLaneIds(
    request: DirectedLaneRouteRequest,
): ReadonlySet<string> {
    const excluded = new Set(request.unavailableLaneIds ?? []);
    for (const lane of Object.values(request.graph.lanes)) {
        if (request.unavailableSegmentIds?.has(lane.segmentId)) {
            excluded.add(lane.id);
        }
    }
    return excluded;
}

function findConnection(
    graph: LaneGraph,
    connectionId: string,
): LaneConnection | undefined {
    return graph.connections.find(
        (connection) => connection.id === connectionId,
    );
}

function isSameNodeEndpoint(
    origin: LaneRouteEndpoint,
    destination: LaneRouteEndpoint,
): boolean {
    return (
        'nodeId' in origin &&
        'nodeId' in destination &&
        origin.nodeId === destination.nodeId
    );
}

function compareStringArrays(
    first: readonly string[],
    second: readonly string[],
): number {
    const sharedLength = Math.min(first.length, second.length);
    for (let index = 0; index < sharedLength; index += 1) {
        const comparison = first[index]!.localeCompare(second[index]!);
        if (comparison !== 0) {
            return comparison;
        }
    }
    return first.length - second.length;
}
