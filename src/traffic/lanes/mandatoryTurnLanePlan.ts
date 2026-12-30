import {
    findAdjacentLane,
    type LaneChangeDirection,
} from '#/traffic/lanes/laneAdjacency';
import type {
    Lane,
    LaneGraph,
    LaneMovementType,
} from '#/traffic/lanes/laneGraph';
import type { RoutingLanePosition } from '#/traffic/routing/model';
import type { VehicleRoute } from '#/traffic/vehicles/vehicleModel';
import { resolveVehicleRoutePaths } from '#/traffic/vehicles/routePaths';

const routeValidityByGraph: WeakMap<
    LaneGraph,
    WeakMap<VehicleRoute, boolean>
> = new WeakMap();

/**
 * Describes a physical lane and a separate intended, legal vehicle route.
 */
export interface MandatoryTurnLanePlanRequest {
    readonly graph: LaneGraph;
    readonly currentLaneId: string;
    /** Lane step in the intended route for the current road segment. */
    readonly intendedLaneStepIndex: number;
    readonly intendedRoute: VehicleRoute;
}

/**
 * Describes the next adjacent lane needed for a planned movement.
 *
 * Going straight on also needs another lane when the current one only turns.
 */
export type MandatoryTurnLanePlan =
    | {
          readonly status: 'change-required';
          readonly direction: LaneChangeDirection;
          readonly nextLaneId: string;
          readonly intendedLaneId: string;
          readonly connectionId: string;
          readonly movement: LaneMovementType;
          readonly destination: RoutingLanePosition;
      }
    | {
          readonly status: 'ready';
          readonly connectionId: string;
          readonly movement: LaneMovementType;
          readonly destination: RoutingLanePosition;
      }
    | { readonly status: 'not-a-turn' }
    | {
          readonly status: 'unavailable';
          readonly reason: 'invalid-route' | 'invalid-lane';
      };

/**
 * Resolves the next adjacent lane toward an intended effective turn connection.
 *
 * This is a planning-only query. It does not check marking, available distance,
 * traffic gaps or request a maneuver. The intended route must remain separate
 * from the vehicle's current physical route until a valid handoff is possible.
 */
export function planMandatoryTurnLane(
    request: MandatoryTurnLanePlanRequest,
): MandatoryTurnLanePlan {
    const route = request.intendedRoute;
    const index = request.intendedLaneStepIndex;
    if (
        !isValidRoute(request.graph, route) ||
        !Number.isInteger(index) ||
        index < 0
    ) {
        return { status: 'unavailable', reason: 'invalid-route' };
    }
    const laneStep = route.steps[index];
    const connectionStep = route.steps[index + 1];
    const nextLaneStep = route.steps[index + 2];
    if (
        laneStep?.kind !== 'lane' ||
        connectionStep?.kind !== 'connection' ||
        nextLaneStep?.kind !== 'lane' ||
        route.destination === undefined
    ) {
        return { status: 'unavailable', reason: 'invalid-route' };
    }
    const connection = request.graph.connections.find(
        (candidate) => candidate.id === connectionStep.id,
    );
    if (
        connection === undefined ||
        connection.sourceLaneId !== laneStep.id ||
        connection.targetLaneId !== nextLaneStep.id
    ) {
        return { status: 'unavailable', reason: 'invalid-route' };
    }
    const source = request.graph.lanes.find(
        (lane) => lane.id === request.currentLaneId,
    );
    const intended = request.graph.lanes.find(
        (lane) => lane.id === laneStep.id,
    );
    if (
        source === undefined ||
        intended === undefined ||
        !areLanesCompatible(source, intended)
    ) {
        return { status: 'unavailable', reason: 'invalid-lane' };
    }
    if (
        connection.movement === 'straight' &&
        (source.id === intended.id ||
            canGoStraight(request.graph, source, connection.nodeId))
    ) {
        return { status: 'not-a-turn' };
    }
    if (source.id === intended.id) {
        return {
            status: 'ready',
            connectionId: connection.id,
            movement: connection.movement,
            destination: { ...route.destination },
        };
    }
    return findNextLane(
        request.graph,
        source,
        intended,
        connection.id,
        connection.movement,
        route.destination,
    );
}

/**
 * Checks a route once for each graph: vehicles ask for their plan every step,
 * while routes and graphs never change in place.
 */
function isValidRoute(graph: LaneGraph, route: VehicleRoute): boolean {
    let routes: WeakMap<VehicleRoute, boolean> | undefined =
        routeValidityByGraph.get(graph);
    if (routes === undefined) {
        routes = new WeakMap();
        routeValidityByGraph.set(graph, routes);
    }
    let isValid: boolean | undefined = routes.get(route);
    if (isValid === undefined) {
        isValid = checkRoute(graph, route);
        routes.set(route, isValid);
    }

    return isValid;
}

function checkRoute(graph: LaneGraph, route: VehicleRoute): boolean {
    if (
        route.start === undefined ||
        route.destination === undefined ||
        route.steps.length === 0 ||
        route.steps.length % 2 !== 1 ||
        route.steps[0]?.id !== route.start.laneId ||
        route.steps.at(-1)?.id !== route.destination.laneId ||
        !Number.isFinite(route.start.distance) ||
        !Number.isFinite(route.destination.distance) ||
        route.start.distance < 0 ||
        route.destination.distance < 0 ||
        route.steps.some(
            (step, index) =>
                step.kind !== (index % 2 === 0 ? 'lane' : 'connection'),
        )
    ) {
        return false;
    }
    return resolveVehicleRoutePaths(graph, route).length === route.steps.length;
}

function canGoStraight(graph: LaneGraph, lane: Lane, nodeId: string): boolean {
    return graph.connections.some(
        (connection) =>
            connection.sourceLaneId === lane.id &&
            connection.nodeId === nodeId &&
            connection.movement === 'straight',
    );
}

function areLanesCompatible(source: Lane, intended: Lane): boolean {
    return (
        source.segmentId === intended.segmentId &&
        source.direction === intended.direction &&
        source.roadProfile === intended.roadProfile
    );
}

function findNextLane(
    graph: LaneGraph,
    source: Lane,
    intended: Lane,
    connectionId: string,
    movement: LaneMovementType,
    destination: RoutingLanePosition,
): MandatoryTurnLanePlan {
    const direction: LaneChangeDirection =
        intended.index > source.index ? 'left' : 'right';
    const next = findAdjacentLane(graph, source.id, direction);
    if (
        next === null ||
        Math.abs(next.index - intended.index) >=
            Math.abs(source.index - intended.index)
    ) {
        return { status: 'unavailable', reason: 'invalid-lane' };
    }
    let remaining: Lane | null = next;
    while (remaining !== null && remaining.id !== intended.id) {
        remaining = findAdjacentLane(graph, remaining.id, direction);
    }
    if (remaining === null) {
        return { status: 'unavailable', reason: 'invalid-lane' };
    }
    return {
        status: 'change-required',
        direction,
        nextLaneId: next.id,
        intendedLaneId: intended.id,
        connectionId,
        movement,
        destination: { ...destination },
    };
}
