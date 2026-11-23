import type {
    Lane,
    LaneConnectionId,
    LaneConnectionTrajectory,
    LaneGraph,
    LaneId,
} from '#/traffic/lanes/laneGraph';
import type {
    CalculatedRoute,
    RoutingLanePosition,
    RoutingResult,
    RoutingStep,
} from '#/traffic/routing/model';

const COST_TIE_EPSILON: number = 0.000001;

/**
 * Restricts which lane connections a route search may use.
 */
export interface RouteSearchOptions {
    /**
     * Connections that the route must not traverse, for example a blocked turn.
     */
    readonly excludedConnectionIds?: ReadonlySet<LaneConnectionId>;
}

/**
 * Finds the deterministic shortest legal route between two directed lane
 * positions.
 */
export function findShortestRoute(
    graph: LaneGraph,
    start: RoutingLanePosition,
    destination: RoutingLanePosition,
    options: RouteSearchOptions = {},
): RoutingResult {
    const lanesById: ReadonlyMap<LaneId, Lane> = new Map(
        graph.lanes.map((lane) => [lane.id, lane]),
    );
    const startLane: Lane | undefined = lanesById.get(start.laneId);
    const destinationLane: Lane | undefined = lanesById.get(destination.laneId);

    if (startLane === undefined || !isValidLanePosition(startLane, start)) {
        return { reason: 'invalid-start', success: false };
    }

    if (
        destinationLane === undefined ||
        !isValidLanePosition(destinationLane, destination)
    ) {
        return { reason: 'invalid-destination', success: false };
    }

    return findRoute(
        normalizeLanePosition(start, startLane),
        [normalizeLanePosition(destination, destinationLane)],
        lanesById,
        createTraversableConnectionsBySourceLaneId(
            graph,
            options.excludedConnectionIds,
        ),
    );
}

/**
 * Finds the deterministic shortest legal route to the nearest of several
 * destinations with one graph search.
 *
 * Invalid destinations are ignored.
 * The result is `invalid-destination` only when none of them is valid.
 */
export function findShortestRouteToAny(
    graph: LaneGraph,
    start: RoutingLanePosition,
    destinations: readonly RoutingLanePosition[],
    options: RouteSearchOptions = {},
): RoutingResult {
    const lanesById: ReadonlyMap<LaneId, Lane> = new Map(
        graph.lanes.map((lane) => [lane.id, lane]),
    );

    const startLane: Lane | undefined = lanesById.get(start.laneId);

    if (startLane === undefined || !isValidLanePosition(startLane, start)) {
        return { reason: 'invalid-start', success: false };
    }

    const validDestinations: readonly RoutingLanePosition[] =
        destinations.flatMap((destination) => {
            const lane: Lane | undefined = lanesById.get(destination.laneId);

            return lane !== undefined && isValidLanePosition(lane, destination)
                ? [normalizeLanePosition(destination, lane)]
                : [];
        });

    if (validDestinations.length === 0) {
        return { reason: 'invalid-destination', success: false };
    }

    return findRoute(
        normalizeLanePosition(start, startLane),
        validDestinations,
        lanesById,
        createTraversableConnectionsBySourceLaneId(
            graph,
            options.excludedConnectionIds,
        ),
    );
}

interface RouteSearchState {
    readonly cost: number;
    readonly laneId: LaneId;
    readonly steps: readonly RoutingStep[];
}

function findRoute(
    start: RoutingLanePosition,
    destinations: readonly RoutingLanePosition[],
    lanesById: ReadonlyMap<LaneId, Lane>,
    connectionsBySourceLaneId: ReadonlyMap<
        LaneId,
        readonly TraversableConnection[]
    >,
): RoutingResult {
    const pendingStates: RouteSearchState[] = [
        createInitialState(start.laneId),
    ];
    const bestCostsByLaneId: Map<LaneId, number> = new Map([[start.laneId, 0]]);
    const destinationsByLaneId: ReadonlyMap<
        LaneId,
        readonly RoutingLanePosition[]
    > = groupDestinationsByLaneId(destinations);
    const requiresStartLaneReentry: boolean = (
        destinationsByLaneId.get(start.laneId) ?? []
    ).some((destination) => destination.distance < start.distance);
    let bestRoute: CalculatedRoute | null = null;

    while (pendingStates.length > 0) {
        const state: RouteSearchState = takeBestState(pendingStates);

        if (
            bestRoute !== null &&
            state.cost > bestRoute.distance + COST_TIE_EPSILON
        ) {
            break;
        }

        for (const destination of destinationsByLaneId.get(state.laneId) ??
            []) {
            bestRoute = selectShorterRoute(
                bestRoute,
                createDestinationRoute(state, start, destination, lanesById),
            );
        }
        if (state.laneId === start.laneId && state.steps.length > 1) {
            continue;
        }
        appendNextStates(
            pendingStates,
            bestCostsByLaneId,
            state,
            start,
            lanesById,
            connectionsBySourceLaneId,
            requiresStartLaneReentry,
        );
    }

    return bestRoute === null
        ? { reason: 'unreachable', success: false }
        : { route: bestRoute, success: true };
}

function groupDestinationsByLaneId(
    destinations: readonly RoutingLanePosition[],
): ReadonlyMap<LaneId, readonly RoutingLanePosition[]> {
    const destinationsByLaneId: Map<LaneId, RoutingLanePosition[]> = new Map();

    for (const destination of destinations) {
        const laneDestinations: RoutingLanePosition[] =
            destinationsByLaneId.get(destination.laneId) ?? [];

        laneDestinations.push(destination);
        destinationsByLaneId.set(destination.laneId, laneDestinations);
    }

    return destinationsByLaneId;
}

function createInitialState(laneId: LaneId): RouteSearchState {
    return {
        cost: 0,
        laneId,
        steps: Object.freeze([{ id: laneId, kind: 'lane' }]),
    };
}

function createDestinationRoute(
    state: RouteSearchState,
    start: RoutingLanePosition,
    destination: RoutingLanePosition,
    lanesById: ReadonlyMap<LaneId, Lane>,
): CalculatedRoute | null {
    if (state.laneId !== destination.laneId) {
        return null;
    }

    const initialLaneTravelDistance: number =
        state.steps.length === 1
            ? destination.distance - start.distance
            : destination.distance;

    if (initialLaneTravelDistance < -COST_TIE_EPSILON) {
        return null;
    }

    const lane: Lane | undefined = lanesById.get(state.laneId);

    if (lane === undefined) {
        return null;
    }

    return Object.freeze({
        destination,
        distance: state.cost + Math.max(initialLaneTravelDistance, 0),
        start,
        steps: state.steps,
    });
}

function appendNextStates(
    pendingStates: RouteSearchState[],
    bestCostsByLaneId: Map<LaneId, number>,
    state: RouteSearchState,
    start: RoutingLanePosition,
    lanesById: ReadonlyMap<LaneId, Lane>,
    connectionsBySourceLaneId: ReadonlyMap<
        LaneId,
        readonly TraversableConnection[]
    >,
    requiresStartLaneReentry: boolean,
): void {
    const lane: Lane | undefined = lanesById.get(state.laneId);

    if (lane === undefined) {
        return;
    }

    const laneTravelDistance: number =
        calculateLaneLength(lane) -
        (state.steps.length === 1 ? start.distance : 0);

    for (const connection of connectionsBySourceLaneId.get(lane.id) ?? []) {
        const cost: number =
            state.cost + laneTravelDistance + connection.distance;
        if (
            requiresStartLaneReentry &&
            connection.targetLaneId === start.laneId &&
            state.laneId !== start.laneId
        ) {
            pendingStates.push({
                cost,
                laneId: connection.targetLaneId,
                steps: Object.freeze([
                    ...state.steps,
                    { id: connection.id, kind: 'connection' },
                    { id: connection.targetLaneId, kind: 'lane' },
                ]),
            });
            continue;
        }
        const bestCost: number | undefined = bestCostsByLaneId.get(
            connection.targetLaneId,
        );

        if (bestCost !== undefined && cost >= bestCost - COST_TIE_EPSILON) {
            continue;
        }

        bestCostsByLaneId.set(connection.targetLaneId, cost);
        pendingStates.push({
            cost,
            laneId: connection.targetLaneId,
            steps: Object.freeze([
                ...state.steps,
                { id: connection.id, kind: 'connection' },
                { id: connection.targetLaneId, kind: 'lane' },
            ]),
        });
    }
}

interface TraversableConnection {
    readonly distance: number;
    readonly id: LaneConnectionId;
    readonly targetLaneId: LaneId;
}

function createTraversableConnectionsBySourceLaneId(
    graph: LaneGraph,
    excludedConnectionIds: ReadonlySet<LaneConnectionId> | undefined,
): ReadonlyMap<LaneId, readonly TraversableConnection[]> {
    const invalidConnectionIds: ReadonlySet<LaneConnectionId> = new Set(
        graph.trajectoryIssues.map((issue) => issue.connectionId),
    );
    const trajectoriesByConnectionId: ReadonlyMap<
        LaneConnectionId,
        LaneConnectionTrajectory
    > = new Map(
        graph.trajectories.map((trajectory) => [
            trajectory.connectionId,
            trajectory,
        ]),
    );
    const connectionsBySourceLaneId: Map<LaneId, TraversableConnection[]> =
        new Map();

    for (const connection of graph.connections) {
        const trajectory: LaneConnectionTrajectory | undefined =
            trajectoriesByConnectionId.get(connection.id);

        if (
            invalidConnectionIds.has(connection.id) ||
            excludedConnectionIds?.has(connection.id) === true ||
            trajectory === undefined
        ) {
            continue;
        }

        const connections: TraversableConnection[] =
            connectionsBySourceLaneId.get(connection.sourceLaneId) ?? [];
        connections.push({
            distance: calculatePathLength(trajectory.points),
            id: connection.id,
            targetLaneId: connection.targetLaneId,
        });
        connectionsBySourceLaneId.set(connection.sourceLaneId, connections);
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

function takeBestState(states: RouteSearchState[]): RouteSearchState {
    states.sort(compareStates);
    const state: RouteSearchState | undefined = states.shift();

    if (state === undefined) {
        throw new Error('Expected a pending route search state.');
    }

    return state;
}

function selectShorterRoute(
    currentRoute: CalculatedRoute | null,
    candidateRoute: CalculatedRoute | null,
): CalculatedRoute | null {
    if (candidateRoute === null) {
        return currentRoute;
    }

    if (
        currentRoute === null ||
        compareRoutes(candidateRoute, currentRoute) < 0
    ) {
        return candidateRoute;
    }

    return currentRoute;
}

function isValidLanePosition(
    lane: Lane | undefined,
    position: RoutingLanePosition,
): boolean {
    return (
        lane !== undefined &&
        Number.isFinite(position.distance) &&
        position.distance >= -COST_TIE_EPSILON &&
        position.distance <= calculateLaneLength(lane) + COST_TIE_EPSILON
    );
}

function normalizeLanePosition(
    position: RoutingLanePosition,
    lane: Lane,
): RoutingLanePosition {
    return Object.freeze({
        distance: Math.max(
            0,
            Math.min(position.distance, calculateLaneLength(lane)),
        ),
        laneId: position.laneId,
    });
}

function compareStates(
    first: RouteSearchState,
    second: RouteSearchState,
): number {
    if (!isCostTie(first.cost, second.cost)) {
        return first.cost - second.cost;
    }

    return getRouteKey(first.steps).localeCompare(getRouteKey(second.steps));
}

function compareRoutes(
    first: CalculatedRoute,
    second: CalculatedRoute,
): number {
    if (!isCostTie(first.distance, second.distance)) {
        return first.distance - second.distance;
    }

    return getRouteKey(first.steps).localeCompare(getRouteKey(second.steps));
}

function compareConnections(
    first: TraversableConnection,
    second: TraversableConnection,
): number {
    return first.id.localeCompare(second.id);
}

function isCostTie(first: number, second: number): boolean {
    return Math.abs(first - second) <= COST_TIE_EPSILON;
}

function getRouteKey(steps: readonly RoutingStep[]): string {
    return steps.map((step) => `${step.kind}:${step.id}`).join('|');
}

function calculateLaneLength(lane: Lane): number {
    return calculatePathLength(lane.centerline);
}

function calculatePathLength(
    points: readonly { x: number; z: number }[],
): number {
    let length: number = 0;

    for (let index: number = 1; index < points.length; index += 1) {
        length += Math.hypot(
            points[index].x - points[index - 1].x,
            points[index].z - points[index - 1].z,
        );
    }

    return length;
}
