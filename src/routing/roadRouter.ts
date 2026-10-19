import {
    calculateCenterlineLength,
    resolveCenterlineGeometry,
} from '#/geometry/roadCenterlineGeometry';
import type { RoadNetwork, RoadSegment } from '#/geometry/roadGeometryTypes';

/** Input required to calculate a route over the accepted source graph. */
export interface RouteRequest {
    readonly network: RoadNetwork;
    readonly originNodeId: string;
    readonly destinationNodeId: string;
    readonly waypointNodeIds?: readonly string[];
    readonly unavailableSegmentIds?: ReadonlySet<string>;
}

/** A successful route with ordered source traversal and physical length. */
export interface FoundRoute {
    readonly kind: 'found';
    readonly nodeIds: readonly string[];
    readonly segmentIds: readonly string[];
    readonly totalDistance: number;
}

/** A valid source request for which one route leg has no available path. */
export interface UnreachableRoute {
    readonly kind: 'unreachable';
    readonly originNodeId: string;
    readonly destinationNodeId: string;
    readonly failedLeg?: RouteLegFailure;
}

/** A route request whose origin source node is missing. */
export interface UnknownOriginRoute {
    readonly kind: 'unknown-origin';
    readonly originNodeId: string;
    readonly destinationNodeId: string;
}

/** A route request whose destination source node is missing. */
export interface UnknownDestinationRoute {
    readonly kind: 'unknown-destination';
    readonly originNodeId: string;
    readonly destinationNodeId: string;
}

/** A route request whose ordered waypoint source node is missing. */
export interface UnknownWaypointRoute {
    readonly kind: 'unknown-waypoint';
    readonly originNodeId: string;
    readonly destinationNodeId: string;
    readonly waypointNodeId: string;
    readonly waypointIndex: number;
}

/** A route request containing unavailable IDs not present in the source graph. */
export interface InvalidClosureRoute {
    readonly kind: 'invalid-closure';
    readonly invalidSegmentIds: readonly string[];
}

/** A route request containing malformed accepted source graph data. */
export interface InvalidNetworkRoute {
    readonly kind: 'invalid-network';
    readonly diagnostics: readonly string[];
}

/** Identifies the ordered leg that prevented a waypoint route from resolving. */
export interface RouteLegFailure {
    readonly legIndex: number;
    readonly originNodeId: string;
    readonly destinationNodeId: string;
}

/** The typed outcome of a source-graph route calculation. */
export type RouteResult =
    | FoundRoute
    | UnreachableRoute
    | UnknownOriginRoute
    | UnknownDestinationRoute
    | UnknownWaypointRoute
    | InvalidClosureRoute
    | InvalidNetworkRoute;

interface Traversal {
    readonly nodeId: string;
    readonly segmentId: string;
    readonly distance: number;
}

interface SearchPath {
    readonly nodeIds: readonly string[];
    readonly segmentIds: readonly string[];
    readonly totalDistance: number;
}

/** Finds a deterministic bidirectional shortest path over source segments. */
export function findShortestRoute(request: RouteRequest): RouteResult {
    const invalidResult = validateRequest(request);
    if (invalidResult !== undefined) {
        return invalidResult;
    }
    const endpointResult = validateEndpoints(request);
    if (endpointResult !== undefined) {
        return endpointResult;
    }
    const adjacency = buildAdjacency(
        request.network,
        request.unavailableSegmentIds ?? new Set<string>(),
    );
    return findLegRoute(
        adjacency,
        request.network,
        request.originNodeId,
        request.destinationNodeId,
    );
}

/** Finds a deterministic shortest route through each ordered waypoint. */
export function findRouteViaWaypoints(request: RouteRequest): RouteResult {
    const invalidResult = validateRequest(request);
    if (invalidResult !== undefined) {
        return invalidResult;
    }
    const endpointResult = validateEndpoints(request);
    if (endpointResult !== undefined) {
        return endpointResult;
    }
    const waypointResult = validateWaypoints(request);
    if (waypointResult !== undefined) {
        return waypointResult;
    }

    const stopNodeIds = coalesceAdjacentNodeIds([
        request.originNodeId,
        ...(request.waypointNodeIds ?? []),
        request.destinationNodeId,
    ]);
    const adjacency = buildAdjacency(
        request.network,
        request.unavailableSegmentIds ?? new Set<string>(),
    );
    let nodeIds: readonly string[] = [stopNodeIds[0] ?? request.originNodeId];
    const segmentIds: string[] = [];
    let totalDistance = 0;

    for (let index = 0; index < stopNodeIds.length - 1; index += 1) {
        const originNodeId = stopNodeIds[index]!;
        const destinationNodeId = stopNodeIds[index + 1]!;
        const legResult = findLegRoute(
            adjacency,
            request.network,
            originNodeId,
            destinationNodeId,
        );
        if (legResult.kind !== 'found') {
            return addLegFailure(legResult, {
                legIndex: index,
                originNodeId,
                destinationNodeId,
            });
        }
        nodeIds = [...nodeIds, ...legResult.nodeIds.slice(1)];
        segmentIds.push(...legResult.segmentIds);
        totalDistance += legResult.totalDistance;
    }

    return { kind: 'found', nodeIds, segmentIds, totalDistance };
}

/** Routes one leg over an adjacency that was validated and built for the whole request. */
function findLegRoute(
    adjacency: ReadonlyMap<string, readonly Traversal[]>,
    network: RoadNetwork,
    originNodeId: string,
    destinationNodeId: string,
): FoundRoute | UnreachableRoute {
    if (originNodeId === destinationNodeId) {
        return createZeroDistanceRoute(originNodeId);
    }
    const path = searchPath(
        adjacency,
        network,
        originNodeId,
        destinationNodeId,
    );
    return path === undefined
        ? { kind: 'unreachable', originNodeId, destinationNodeId }
        : toFoundRoute(path);
}

/** Removes unavailable IDs that no longer exist in an accepted source graph. */
export function pruneUnavailableSegmentIds(
    network: RoadNetwork,
    unavailableSegmentIds: ReadonlySet<string>,
): ReadonlySet<string> {
    return new Set(
        [...unavailableSegmentIds]
            .filter((segmentId) => network.segments[segmentId] !== undefined)
            .sort((first, second) => first.localeCompare(second)),
    );
}

function validateRequest(
    request: RouteRequest,
): InvalidNetworkRoute | InvalidClosureRoute | undefined {
    const networkDiagnostics = validateNetwork(request.network);
    if (networkDiagnostics.length > 0) {
        return { kind: 'invalid-network', diagnostics: networkDiagnostics };
    }
    const invalidSegmentIds = [...(request.unavailableSegmentIds ?? [])]
        .filter(
            (segmentId) => request.network.segments[segmentId] === undefined,
        )
        .sort((first, second) => first.localeCompare(second));
    return invalidSegmentIds.length === 0
        ? undefined
        : { kind: 'invalid-closure', invalidSegmentIds };
}

function validateEndpoints(
    request: RouteRequest,
): UnknownOriginRoute | UnknownDestinationRoute | undefined {
    if (request.network.nodes[request.originNodeId] === undefined) {
        return {
            kind: 'unknown-origin',
            originNodeId: request.originNodeId,
            destinationNodeId: request.destinationNodeId,
        };
    }
    if (request.network.nodes[request.destinationNodeId] === undefined) {
        return {
            kind: 'unknown-destination',
            originNodeId: request.originNodeId,
            destinationNodeId: request.destinationNodeId,
        };
    }
    return undefined;
}

function validateWaypoints(
    request: RouteRequest,
): UnknownWaypointRoute | undefined {
    for (const [waypointIndex, waypointNodeId] of (
        request.waypointNodeIds ?? []
    ).entries()) {
        if (request.network.nodes[waypointNodeId] === undefined) {
            return {
                kind: 'unknown-waypoint',
                originNodeId: request.originNodeId,
                destinationNodeId: request.destinationNodeId,
                waypointNodeId,
                waypointIndex,
            };
        }
    }
    return undefined;
}

function validateNetwork(network: RoadNetwork): string[] {
    const diagnostics: string[] = [];
    for (const [nodeKey, node] of Object.entries(network.nodes)) {
        if (nodeKey !== node.id) {
            diagnostics.push(`node-key-mismatch:${nodeKey}`);
        }
        if (!isFinitePoint(node.position)) {
            diagnostics.push(`invalid-node-position:${node.id}`);
        }
    }
    for (const [segmentKey, segment] of Object.entries(network.segments)) {
        if (segmentKey !== segment.id) {
            diagnostics.push(`segment-key-mismatch:${segmentKey}`);
        }
        const start = network.nodes[segment.startNodeId];
        const end = network.nodes[segment.endNodeId];
        if (start === undefined || end === undefined) {
            diagnostics.push(`missing-segment-endpoint:${segment.id}`);
            continue;
        }
        if (segment.geometry?.kind === 'cubic-bezier') {
            if (
                !isFinitePoint(segment.geometry.startControl) ||
                !isFinitePoint(segment.geometry.endControl)
            ) {
                diagnostics.push(`invalid-curve-control:${segment.id}`);
                continue;
            }
        }
        const length = calculateCenterlineLength(
            resolveCenterlineGeometry(segment, start.position, end.position),
        );
        if (!Number.isFinite(length) || length <= 0) {
            diagnostics.push(`invalid-segment-length:${segment.id}`);
        }
    }
    return diagnostics.sort((first, second) => first.localeCompare(second));
}

function buildAdjacency(
    network: RoadNetwork,
    unavailableSegmentIds: ReadonlySet<string>,
): ReadonlyMap<string, readonly Traversal[]> {
    const adjacency = new Map<string, Traversal[]>(
        Object.keys(network.nodes).map((nodeId) => [nodeId, []]),
    );
    const segments = Object.values(network.segments).sort(compareSegments);
    for (const segment of segments) {
        if (unavailableSegmentIds.has(segment.id)) {
            continue;
        }
        const startNode = network.nodes[segment.startNodeId]!;
        const endNode = network.nodes[segment.endNodeId]!;
        const distance = calculateCenterlineLength(
            resolveCenterlineGeometry(
                segment,
                startNode.position,
                endNode.position,
            ),
        );
        adjacency.get(segment.startNodeId)!.push({
            nodeId: segment.endNodeId,
            segmentId: segment.id,
            distance,
        });
        adjacency.get(segment.endNodeId)!.push({
            nodeId: segment.startNodeId,
            segmentId: segment.id,
            distance,
        });
    }
    for (const traversals of adjacency.values()) {
        traversals.sort(compareTraversals);
    }
    return adjacency;
}

function searchPath(
    adjacency: ReadonlyMap<string, readonly Traversal[]>,
    network: RoadNetwork,
    originNodeId: string,
    destinationNodeId: string,
): SearchPath | undefined {
    const pendingNodeIds = new Set(Object.keys(network.nodes));
    const bestPaths = new Map<string, SearchPath>([
        [
            originNodeId,
            { nodeIds: [originNodeId], segmentIds: [], totalDistance: 0 },
        ],
    ]);

    while (pendingNodeIds.size > 0) {
        const next = getNextPendingPath(pendingNodeIds, bestPaths);
        if (next === undefined) {
            return undefined;
        }
        pendingNodeIds.delete(next.nodeId);
        if (next.nodeId === destinationNodeId) {
            return next.path;
        }
        for (const traversal of adjacency.get(next.nodeId) ?? []) {
            if (!pendingNodeIds.has(traversal.nodeId)) {
                continue;
            }
            const candidatePath: SearchPath = {
                nodeIds: [...next.path.nodeIds, traversal.nodeId],
                segmentIds: [...next.path.segmentIds, traversal.segmentId],
                totalDistance: next.path.totalDistance + traversal.distance,
            };
            const currentPath = bestPaths.get(traversal.nodeId);
            if (
                currentPath === undefined ||
                compareSearchPaths(candidatePath, currentPath) < 0
            ) {
                bestPaths.set(traversal.nodeId, candidatePath);
            }
        }
    }
    return undefined;
}

function getNextPendingPath(
    pendingNodeIds: ReadonlySet<string>,
    bestPaths: ReadonlyMap<string, SearchPath>,
): { readonly nodeId: string; readonly path: SearchPath } | undefined {
    let next:
        { readonly nodeId: string; readonly path: SearchPath } | undefined;
    for (const nodeId of pendingNodeIds) {
        const path = bestPaths.get(nodeId);
        if (
            path !== undefined &&
            (next === undefined || compareSearchPaths(path, next.path) < 0)
        ) {
            next = { nodeId, path };
        }
    }
    return next;
}

function compareSearchPaths(first: SearchPath, second: SearchPath): number {
    return (
        first.totalDistance - second.totalDistance ||
        compareStringArrays(first.nodeIds, second.nodeIds) ||
        compareStringArrays(first.segmentIds, second.segmentIds)
    );
}

function compareSegments(first: RoadSegment, second: RoadSegment): number {
    return first.id.localeCompare(second.id);
}

function compareTraversals(first: Traversal, second: Traversal): number {
    return (
        first.segmentId.localeCompare(second.segmentId) ||
        first.nodeId.localeCompare(second.nodeId)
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

function toFoundRoute(path: SearchPath): FoundRoute {
    return {
        kind: 'found',
        nodeIds: [...path.nodeIds],
        segmentIds: [...path.segmentIds],
        totalDistance: path.totalDistance,
    };
}

function createZeroDistanceRoute(nodeId: string): FoundRoute {
    return {
        kind: 'found',
        nodeIds: [nodeId],
        segmentIds: [],
        totalDistance: 0,
    };
}

function coalesceAdjacentNodeIds(nodeIds: readonly string[]): string[] {
    return nodeIds.reduce<string[]>((coalescedNodeIds, nodeId) => {
        if (coalescedNodeIds.at(-1) !== nodeId) {
            coalescedNodeIds.push(nodeId);
        }
        return coalescedNodeIds;
    }, []);
}

function addLegFailure(
    result: Exclude<RouteResult, FoundRoute>,
    failedLeg: RouteLegFailure,
): Exclude<RouteResult, FoundRoute> {
    if (result.kind === 'unreachable') {
        return { ...result, failedLeg };
    }
    return result;
}

function isFinitePoint(point: {
    readonly x: number;
    readonly z: number;
}): boolean {
    return Number.isFinite(point.x) && Number.isFinite(point.z);
}
