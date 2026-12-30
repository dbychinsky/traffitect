import type { RoadSegmentId } from '#/roads/model';
import { getConnectionSpeedLimit } from '#/traffic/lanes/connectionSpeed';
import type {
    Lane,
    LaneConnection,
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
import { compareById } from '#/shared/compareById';
import { calculateRoadPathLength } from '#/roads/roadNetworkPrimitives';

const COST_TIE_EPSILON: number = 0.000001;
/** Time to slow down, look, and speed up again for a turn at a junction. */
const RIGHT_TURN_SECONDS: number = 1.5;
/** A left turn also waits for oncoming vehicles. */
const LEFT_TURN_SECONDS: number = 3;
const DEFAULT_OTHER_ROAD_COST_FACTOR: number = 1;
/** Time that a change to the next lane costs a driver. */
export const LANE_CHANGE_SECONDS: number = 2;
/** Length that a driver needs to find a gap and change one lane. */
const LANE_CHANGE_DISTANCE: number = 5;

/**
 * Restricts and weights the lanes and connections of a route search.
 */
export interface RouteSearchOptions {
    /**
     * Connections that the route must not traverse, for example a blocked turn.
     */
    readonly excludedConnectionIds?: ReadonlySet<LaneConnectionId>;
    /**
     * Returns the time that traffic adds to a drive along a complete lane.
     */
    readonly getLaneDelaySeconds?: (laneId: LaneId) => number;
    /**
     * Roads that the driver already chose.
     *
     * Every other road costs `otherRoadCostFactor` times more, so a driver
     * leaves the chosen roads only for a clear advantage.
     */
    readonly plannedSegmentIds?: ReadonlySet<RoadSegmentId>;
    readonly otherRoadCostFactor?: number;
    /**
     * Lets the driver change lanes on roads with several lanes.
     *
     * The steps of the result stay connected: they follow the plan up to the
     * first lane change, and then lead to the destination without one. A driver
     * who misses the change can therefore still arrive.
     */
    readonly allowsLaneChanges?: boolean;
    /** Excludes a change from the first lane of the route. */
    readonly keepsStartLane?: boolean;
}

/**
 * Finds the deterministic legal route with the shortest travel time between two
 * directed lane positions.
 *
 * The time follows from the speed limits and the turns. The options can add the
 * delays of the current traffic.
 */
export function findShortestRoute(
    graph: LaneGraph,
    start: RoutingLanePosition,
    destination: RoutingLanePosition,
    options: RouteSearchOptions = {},
): RoutingResult {
    const { lanesById } = getRoutingGraph(graph);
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

    return findConnectedRoute(
        normalizeLanePosition(start, startLane),
        [normalizeLanePosition(destination, destinationLane)],
        graph,
        options,
    );
}

/**
 * Finds the deterministic legal route with the shortest travel time to any of
 * several destinations with one graph search.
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
    const { lanesById } = getRoutingGraph(graph);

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

    return findConnectedRoute(
        normalizeLanePosition(start, startLane),
        validDestinations,
        graph,
        options,
    );
}

/**
 * Finds a route and replaces everything after its first lane change with
 * connected steps.
 */
function findConnectedRoute(
    start: RoutingLanePosition,
    destinations: readonly RoutingLanePosition[],
    graph: LaneGraph,
    options: RouteSearchOptions,
): RoutingResult {
    const { lanesById } = getRoutingGraph(graph);
    const planned: PlannedRoute | null = findRoute(
        start,
        destinations,
        createRouteSearch(graph, options),
    );
    if (planned === null) return { reason: 'unreachable', success: false };

    const { connectedStepCount, route } = planned;
    if (connectedStepCount === null) return { route, success: true };

    const connectedSteps: readonly RoutingStep[] = route.steps.slice(
        0,
        connectedStepCount,
    );
    const laneId: LaneId = connectedSteps[connectedStepCount - 1].id;
    const rest: PlannedRoute | null = findRoute(
        {
            distance: connectedStepCount === 1 ? start.distance : 0,
            laneId,
        },
        [route.destination],
        createRouteSearch(graph, {
            excludedConnectionIds: options.excludedConnectionIds,
        }),
    );
    if (rest === null) {
        return findConnectedRoute(start, destinations, graph, {
            ...options,
            allowsLaneChanges: false,
        });
    }

    return {
        route: Object.freeze({
            ...route,
            plannedSegmentIds: Object.freeze([
                ...new Set(
                    route.steps.flatMap(
                        ({ id }) => lanesById.get(id)?.segmentId ?? [],
                    ),
                ),
            ]),
            steps: Object.freeze([
                ...connectedSteps,
                ...rest.route.steps.slice(1),
            ]),
        }),
        success: true,
    };
}

interface PlannedRoute {
    /** Number of steps up to the first lane change, or null without one. */
    readonly connectedStepCount: number | null;
    readonly route: CalculatedRoute;
}

/** Contains what every step of one route search reads. */
interface RouteSearch extends RoutingGraph {
    readonly allowsLaneChanges: boolean;
    readonly excludedConnectionIds: ReadonlySet<LaneConnectionId> | undefined;
    readonly getLaneSeconds: (lane: Lane, distance: number) => number;
    readonly keepsStartLane: boolean;
}

function createRouteSearch(
    graph: LaneGraph,
    {
        allowsLaneChanges = false,
        excludedConnectionIds,
        getLaneDelaySeconds,
        keepsStartLane = false,
        otherRoadCostFactor = DEFAULT_OTHER_ROAD_COST_FACTOR,
        plannedSegmentIds,
    }: RouteSearchOptions,
): RouteSearch {
    const routingGraph: RoutingGraph = getRoutingGraph(graph);

    return {
        ...routingGraph,
        allowsLaneChanges,
        excludedConnectionIds,
        getLaneSeconds: (lane, distance) => {
            const length: number = getLaneLength(routingGraph, lane);
            const delay: number =
                getLaneDelaySeconds === undefined || length <= COST_TIE_EPSILON
                    ? 0
                    : getLaneDelaySeconds(lane.id) * (distance / length);
            const factor: number =
                plannedSegmentIds === undefined ||
                plannedSegmentIds.has(lane.segmentId)
                    ? 1
                    : otherRoadCostFactor;

            return (distance / lane.speedLimit + delay) * factor;
        },
        keepsStartLane,
    };
}

interface RouteSearchState {
    readonly connectedStepCount: number | null;
    /** Travel time in seconds. */
    readonly cost: number;
    readonly distance: number;
    readonly laneId: LaneId;
    readonly steps: readonly RoutingStep[];
}

function findRoute(
    start: RoutingLanePosition,
    destinations: readonly RoutingLanePosition[],
    search: RouteSearch,
): PlannedRoute | null {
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
    let best: PlannedRoute | null = null;

    while (pendingStates.length > 0) {
        const state: RouteSearchState = takeBestState(pendingStates);

        if (
            best !== null &&
            state.cost > best.route.costSeconds + COST_TIE_EPSILON
        ) {
            break;
        }

        for (const destination of destinationsByLaneId.get(state.laneId) ??
            []) {
            const route: CalculatedRoute | null = createDestinationRoute(
                state,
                start,
                destination,
                search,
            );
            if (
                route !== null &&
                (best === null || compareRoutes(route, best.route) < 0)
            ) {
                best = { connectedStepCount: state.connectedStepCount, route };
            }
        }
        if (state.laneId === start.laneId && state.steps.length > 1) {
            continue;
        }
        appendNextStates(
            pendingStates,
            bestCostsByLaneId,
            state,
            start,
            search,
            requiresStartLaneReentry,
        );
    }

    return best;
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
        connectedStepCount: null,
        cost: 0,
        distance: 0,
        laneId,
        steps: Object.freeze([{ id: laneId, kind: 'lane' }]),
    };
}

function createDestinationRoute(
    state: RouteSearchState,
    start: RoutingLanePosition,
    destination: RoutingLanePosition,
    { getLaneSeconds, lanesById }: RouteSearch,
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

    const laneTravelDistance: number = Math.max(initialLaneTravelDistance, 0);

    return Object.freeze({
        costSeconds: state.cost + getLaneSeconds(lane, laneTravelDistance),
        destination,
        distance: state.distance + laneTravelDistance,
        start,
        steps: state.steps,
    });
}

/** Contains a lane that a driver can use to leave a road. */
interface RoadExit {
    readonly laneChangeCount: number;
    readonly laneId: LaneId;
}

function appendNextStates(
    pendingStates: RouteSearchState[],
    bestCostsByLaneId: Map<LaneId, number>,
    state: RouteSearchState,
    start: RoutingLanePosition,
    search: RouteSearch,
    requiresStartLaneReentry: boolean,
): void {
    const { connectionsBySourceLaneId, excludedConnectionIds, lanesById } =
        search;
    const lane: Lane | undefined = lanesById.get(state.laneId);

    if (lane === undefined) {
        return;
    }

    const isStartLane: boolean = state.steps.length === 1;
    const laneTravelDistance: number =
        getLaneLength(search, lane) - (isStartLane ? start.distance : 0);
    const laneEndCost: number =
        state.cost + search.getLaneSeconds(lane, laneTravelDistance);

    for (const { laneChangeCount, laneId } of getRoadExits(
        lane.id,
        laneTravelDistance,
        isStartLane,
        search,
    )) {
        for (const connection of connectionsBySourceLaneId.get(laneId) ?? []) {
            if (excludedConnectionIds?.has(connection.id) === true) {
                continue;
            }

            const { targetLaneId } = connection;
            const cost: number =
                laneEndCost +
                laneChangeCount * LANE_CHANGE_SECONDS +
                connection.seconds;
            const isReentry: boolean =
                requiresStartLaneReentry &&
                targetLaneId === start.laneId &&
                state.laneId !== start.laneId;
            if (!isReentry) {
                const bestCost: number | undefined =
                    bestCostsByLaneId.get(targetLaneId);

                if (
                    bestCost !== undefined &&
                    cost >= bestCost - COST_TIE_EPSILON
                ) {
                    continue;
                }
                bestCostsByLaneId.set(targetLaneId, cost);
            }

            pendingStates.push({
                connectedStepCount:
                    state.connectedStepCount ??
                    (laneChangeCount === 0 ? null : state.steps.length),
                cost,
                distance:
                    state.distance + laneTravelDistance + connection.distance,
                laneId: targetLaneId,
                steps: Object.freeze([
                    ...state.steps,
                    { id: connection.id, kind: 'connection' },
                    { id: targetLaneId, kind: 'lane' },
                ]),
            });
        }
    }
}

/** Returns the current lane and the lanes that a driver can still reach. */
function getRoadExits(
    laneId: LaneId,
    distance: number,
    isStartLane: boolean,
    { allowsLaneChanges, keepsStartLane, parallelLanesById }: RouteSearch,
): readonly RoadExit[] {
    const current: RoadExit = { laneChangeCount: 0, laneId };
    if (!allowsLaneChanges || (isStartLane && keepsStartLane)) return [current];

    return [
        current,
        ...(parallelLanesById.get(laneId) ?? []).filter(
            ({ laneChangeCount }) =>
                laneChangeCount * LANE_CHANGE_DISTANCE <= distance,
        ),
    ];
}

interface TraversableConnection {
    readonly distance: number;
    readonly id: LaneConnectionId;
    readonly seconds: number;
    readonly targetLaneId: LaneId;
}

type TraversableConnectionsBySourceLaneId = ReadonlyMap<
    LaneId,
    readonly TraversableConnection[]
>;

/** Contains what every search of one lane graph needs. */
interface RoutingGraph {
    readonly connectionsBySourceLaneId: TraversableConnectionsBySourceLaneId;
    readonly laneLengthsById: ReadonlyMap<LaneId, number>;
    readonly lanesById: ReadonlyMap<LaneId, Lane>;
    /** Other lanes of the same road and direction. */
    readonly parallelLanesById: ReadonlyMap<LaneId, readonly RoadExit[]>;
}

/** Lane graphs never change, so every search of a graph shares this result. */
const routingGraphs: WeakMap<LaneGraph, RoutingGraph> = new WeakMap();

function getRoutingGraph(graph: LaneGraph): RoutingGraph {
    let routingGraph: RoutingGraph | undefined = routingGraphs.get(graph);
    if (routingGraph === undefined) {
        const lanesById: ReadonlyMap<LaneId, Lane> = new Map(
            graph.lanes.map((lane) => [lane.id, lane]),
        );
        routingGraph = {
            connectionsBySourceLaneId:
                createTraversableConnectionsBySourceLaneId(graph, lanesById),
            laneLengthsById: new Map(
                graph.lanes.map((lane) => [lane.id, calculateLaneLength(lane)]),
            ),
            lanesById,
            parallelLanesById: createParallelLanes(graph.lanes),
        };
        routingGraphs.set(graph, routingGraph);
    }

    return routingGraph;
}

function getLaneLength({ laneLengthsById }: RoutingGraph, lane: Lane): number {
    return laneLengthsById.get(lane.id) ?? calculateLaneLength(lane);
}

function createParallelLanes(
    lanes: readonly Lane[],
): ReadonlyMap<LaneId, readonly RoadExit[]> {
    return new Map(
        lanes.map((lane) => [
            lane.id,
            lanes
                .filter(
                    ({ direction, id, segmentId }) =>
                        id !== lane.id &&
                        segmentId === lane.segmentId &&
                        direction === lane.direction,
                )
                .map(({ id, index }) => ({
                    laneChangeCount: Math.abs(index - lane.index),
                    laneId: id,
                }))
                .sort(
                    (first, second) =>
                        first.laneChangeCount - second.laneChangeCount ||
                        first.laneId.localeCompare(second.laneId),
                ),
        ]),
    );
}

function createTraversableConnectionsBySourceLaneId(
    graph: LaneGraph,
    lanesById: ReadonlyMap<LaneId, Lane>,
): TraversableConnectionsBySourceLaneId {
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
            trajectory === undefined
        ) {
            continue;
        }

        const connections: TraversableConnection[] =
            connectionsBySourceLaneId.get(connection.sourceLaneId) ?? [];
        const distance: number = calculateRoadPathLength(trajectory.points);
        connections.push({
            distance,
            id: connection.id,
            seconds:
                distance /
                    getConnectionSpeedLimit(
                        lanesById.get(connection.sourceLaneId),
                        lanesById.get(connection.targetLaneId),
                        connection.movement,
                    ) +
                getTurnSeconds(connection),
            targetLaneId: connection.targetLaneId,
        });
        connectionsBySourceLaneId.set(connection.sourceLaneId, connections);
    }

    return new Map(
        [...connectionsBySourceLaneId.entries()].map(
            ([laneId, connections]) => [
                laneId,
                Object.freeze([...connections].sort(compareById)),
            ],
        ),
    );
}

function getTurnSeconds({ movement }: LaneConnection): number {
    switch (movement) {
        case 'left':
            return LEFT_TURN_SECONDS;
        case 'right':
            return RIGHT_TURN_SECONDS;
        case 'straight':
            return 0;
    }
}

function takeBestState(states: RouteSearchState[]): RouteSearchState {
    let bestIndex: number = 0;
    for (let index: number = 1; index < states.length; index += 1) {
        if (compareStates(states[index], states[bestIndex]) < 0) {
            bestIndex = index;
        }
    }

    const [state] = states.splice(bestIndex, 1);
    if (state === undefined) {
        throw new Error('Expected a pending route search state.');
    }

    return state;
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
    if (!isCostTie(first.costSeconds, second.costSeconds)) {
        return first.costSeconds - second.costSeconds;
    }

    return getRouteKey(first.steps).localeCompare(getRouteKey(second.steps));
}

function isCostTie(first: number, second: number): boolean {
    return Math.abs(first - second) <= COST_TIE_EPSILON;
}

function getRouteKey(steps: readonly RoutingStep[]): string {
    return steps.map((step) => `${step.kind}:${step.id}`).join('|');
}

function calculateLaneLength(lane: Lane): number {
    return calculateRoadPathLength(lane.centerline);
}
