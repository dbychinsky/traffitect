import {
    type LaneConnection,
    type LaneConnectionTrajectory,
    type Lane,
    type LaneGraph,
} from '#/traffic/lanes/laneGraph';
import type { RoadPoint } from '#/roads/model';
import { createLanesWithConnectivity } from '#/traffic/lanes/laneConnectivity';
import {
    type VehicleLaneChange,
    type VehicleRuntime,
} from '#/traffic/vehicles/vehicleSimulationRuntime';
import {
    type Vehicle,
    type VehicleId,
    type VehicleRoute,
} from '#/traffic/vehicles/vehicleModel';
import {
    resolveVehicleRoutePaths,
    type VehicleRoutePath,
} from '#/traffic/vehicles/routePaths';
import { getAbsoluteLaneProgress } from '#/traffic/vehicles/vehicleRouteProgress';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import type {
    CalculatedRoute,
    RoutingLanePosition,
} from '#/traffic/routing/model';
import { calculateRoadPathLength } from '#/roads/roadNetworkPrimitives';

/**
 * Finds the intended route step on the same road and direction as a lane.
 */
export function findMatchingIntendedLaneStep(
    intendedRoute: VehicleRoute,
    graph: LaneGraph,
    currentLaneId: string,
    physicalRouteStepIndex: number,
): number {
    const currentLane: Lane | undefined = graph.lanes.find(
        (lane) => lane.id === currentLaneId,
    );
    if (currentLane === undefined) return -1;
    return intendedRoute.steps.findIndex((step, index) => {
        if (index % 2 !== 0 || step.kind !== 'lane') return false;
        const intendedLane: Lane | undefined = graph.lanes.find(
            (lane) => lane.id === step.id,
        );
        return (
            intendedLane?.segmentId === currentLane.segmentId &&
            intendedLane.direction === currentLane.direction &&
            index >= Math.max(0, physicalRouteStepIndex - 2)
        );
    });
}

/**
 * Returns where the current road starts to appear in the intended route.
 *
 * An automatic intent starts at the lane where it was calculated, while an
 * assigned intent covers the complete trip.
 */
export function getIntendedRouteStepIndex(
    runtime: Pick<
        VehicleRuntime,
        | 'autonomousIntentRouteStepIndex'
        | 'isAutomaticMandatoryTurnIntent'
        | 'routeStepIndex'
    >,
): number {
    return runtime.isAutomaticMandatoryTurnIntent
        ? runtime.routeStepIndex - runtime.autonomousIntentRouteStepIndex
        : runtime.routeStepIndex;
}

/**
 * Describes how a vehicle continues after a network edit.
 */
export interface ReconciledVehicleRoute {
    readonly initialDistance: number;
    readonly route: VehicleRoute;
    readonly shouldPause: boolean;
}

/**
 * Describes how an executing lane change continues after a network edit.
 */
export interface ReconciledLaneChangeContinuation {
    readonly paths: readonly VehicleRoutePath[];
    readonly route: VehicleRoute;
    readonly shouldPause: boolean;
}

/**
 * Checks whether an edit left the path under a vehicle unchanged.
 */
export function hasSameRuntimeCurrentLaneGeometry(
    runtime: VehicleRuntime,
    previousGraph: LaneGraph,
    graph: LaneGraph,
): boolean {
    const currentPath: VehicleRoutePath | undefined =
        runtime.routePaths[runtime.routeStepIndex];
    if (runtime.currentVehicle.path === null) return true;
    if (
        currentPath === undefined ||
        currentPath.step.kind !== runtime.currentVehicle.path.kind ||
        currentPath.step.id !== runtime.currentVehicle.path.id
    ) {
        return false;
    }

    if (currentPath.step.kind === 'lane') {
        const previousLane: Lane | undefined = previousGraph.lanes.find(
            (candidate) => candidate.id === currentPath.step.id,
        );
        const lane: Lane | undefined = graph.lanes.find(
            (candidate) => candidate.id === currentPath.step.id,
        );
        const previousCenterline: readonly RoadPoint[] | undefined =
            runtime.waitingLaneGeometry ?? previousLane?.centerline;
        return (
            previousCenterline !== undefined &&
            lane !== undefined &&
            areSameLaneGeometry(previousCenterline, lane.centerline)
        );
    }

    const previousTrajectory = previousGraph.trajectories.find(
        (candidate) => candidate.connectionId === currentPath.step.id,
    );
    const trajectory = graph.trajectories.find(
        (candidate) => candidate.connectionId === currentPath.step.id,
    );
    return (
        previousTrajectory !== undefined &&
        trajectory !== undefined &&
        areSameRoadPathPoints(previousTrajectory.points, trajectory.points)
    );
}

/**
 * Checks whether an edit changed a lane next to the current connection.
 *
 * A split or joined road can keep a lane ID for another part of the road. The
 * position of a vehicle on a connection counts from the start of the lane
 * before it, so that lane must not change at all.
 */
export function hasConnectionRoadChanged(
    runtime: VehicleRuntime,
    previousGraph: LaneGraph,
    graph: LaneGraph,
): boolean {
    const { path } = runtime.currentVehicle;
    const connection: LaneConnection | undefined =
        path?.kind === 'connection'
            ? previousGraph.connections.find(({ id }) => id === path.id)
            : undefined;
    if (connection === undefined) return false;

    const getCenterline = (
        { lanes }: LaneGraph,
        laneId: string,
    ): readonly RoadPoint[] | undefined =>
        lanes.find(({ id }) => id === laneId)?.centerline;

    return (
        !areSameLaneGeometry(
            getCenterline(previousGraph, connection.sourceLaneId),
            getCenterline(graph, connection.sourceLaneId),
        ) ||
        !areSameLaneGeometry(
            getCenterline(previousGraph, connection.targetLaneId)?.slice(0, 1),
            getCenterline(graph, connection.targetLaneId)?.slice(0, 1),
        )
    );
}

/**
 * Checks whether an edit left both lanes of a maneuver unchanged.
 */
export function hasSameLaneChangeGeometry(
    runtime: VehicleRuntime,
    maneuver: VehicleLaneChange,
    previousGraph: LaneGraph,
    graph: LaneGraph,
): boolean {
    const sourcePath: VehicleRoutePath | undefined =
        runtime.routePaths[runtime.routeStepIndex];
    const targetPath: VehicleRoutePath | undefined =
        maneuver.continuationPaths[0];
    const sourceLane: Lane | undefined = graph.lanes.find(
        (candidate) => candidate.id === maneuver.sourceLaneId,
    );
    const targetLane: Lane | undefined = graph.lanes.find(
        (candidate) => candidate.id === maneuver.targetLaneId,
    );
    const previousSourceLane: Lane | undefined = previousGraph.lanes.find(
        (candidate) => candidate.id === maneuver.sourceLaneId,
    );
    const previousTargetLane: Lane | undefined = previousGraph.lanes.find(
        (candidate) => candidate.id === maneuver.targetLaneId,
    );
    const sourceGeometry: readonly RoadPoint[] | undefined =
        maneuver.sourceLaneGeometry ?? previousSourceLane?.centerline;
    const targetGeometry: readonly RoadPoint[] | undefined =
        maneuver.targetLaneGeometry ?? previousTargetLane?.centerline;
    return (
        sourcePath?.step.kind === 'lane' &&
        sourcePath.step.id === maneuver.sourceLaneId &&
        targetPath?.step.kind === 'lane' &&
        targetPath?.step.id === maneuver.targetLaneId &&
        sourceGeometry !== undefined &&
        targetGeometry !== undefined &&
        sourceLane !== undefined &&
        targetLane !== undefined &&
        areSameLaneGeometry(sourceGeometry, sourceLane.centerline) &&
        areSameLaneGeometry(targetGeometry, targetLane.centerline)
    );
}

/**
 * Rebuilds the route after a maneuver toward its original destination.
 */
export function createReconciledLaneChangeContinuation(
    graph: LaneGraph,
    maneuver: VehicleLaneChange,
): ReconciledLaneChangeContinuation | null {
    const start: RoutingLanePosition =
        maneuver.continuation.start?.laneId === maneuver.targetLaneId
            ? maneuver.continuation.start
            : {
                  distance:
                      maneuver.sourceStartProgress + maneuver.sourceDistance,
                  laneId: maneuver.targetLaneId,
              };
    const destination: RoutingLanePosition | undefined =
        maneuver.continuation.destination;
    if (destination !== undefined) {
        const result = findShortestRoute(graph, start, destination);
        if (result.success) {
            const route: VehicleRoute = createVehicleRouteFromCalculatedRoute(
                result.route,
            );
            const paths: readonly VehicleRoutePath[] = resolveVehicleRoutePaths(
                graph,
                route,
            );
            if (
                paths.length === route.steps.length &&
                paths[0]?.step.kind === 'lane' &&
                paths[0].step.id === maneuver.targetLaneId
            ) {
                return { paths, route, shouldPause: false };
            }
        }
    }

    const route: VehicleRoute = {
        ...(destination === undefined ? {} : { destination }),
        start,
        steps: Object.freeze([{ id: maneuver.targetLaneId, kind: 'lane' }]),
    };
    const paths: readonly VehicleRoutePath[] = resolveVehicleRoutePaths(
        graph,
        route,
    );
    return paths.length === 1 &&
        paths[0]?.step.kind === 'lane' &&
        paths[0].step.id === maneuver.targetLaneId
        ? { paths, route, shouldPause: true }
        : null;
}

/**
 * Keeps removed connections that vehicles are still driving on.
 */
export function createAdmittedConnectionGraph(
    nextGraph: LaneGraph,
    previousGraph: LaneGraph,
    vehicles: ReadonlyMap<VehicleId, VehicleRuntime>,
): LaneGraph {
    const admittedConnectionIds: ReadonlySet<string> = new Set(
        [...vehicles.values()]
            .filter(
                (runtime) => runtime.currentVehicle.path?.kind === 'connection',
            )
            .map((runtime) => runtime.currentVehicle.path?.id)
            .filter(
                (connectionId): connectionId is string =>
                    connectionId !== undefined,
            ),
    );
    const previousConnectionsById: ReadonlyMap<string, LaneConnection> =
        new Map(
            previousGraph.connections.map((connection) => [
                connection.id,
                connection,
            ]),
        );
    const previousTrajectoriesByConnectionId: ReadonlyMap<
        string,
        LaneConnectionTrajectory
    > = new Map(
        previousGraph.trajectories.map((trajectory) => [
            trajectory.connectionId,
            trajectory,
        ]),
    );
    const connectionIds: Set<string> = new Set(
        nextGraph.connections.map((connection) => connection.id),
    );
    const trajectoryIds: Set<string> = new Set(
        nextGraph.trajectories.map((trajectory) => trajectory.connectionId),
    );
    const admittedConnections: LaneConnection[] = [];
    const admittedTrajectories: LaneConnectionTrajectory[] = [];

    for (const connectionId of admittedConnectionIds) {
        const connection: LaneConnection | undefined =
            previousConnectionsById.get(connectionId);
        const trajectory: LaneConnectionTrajectory | undefined =
            previousTrajectoriesByConnectionId.get(connectionId);

        if (
            connection !== undefined &&
            trajectory !== undefined &&
            !connectionIds.has(connection.id)
        ) {
            admittedConnections.push(connection);
        }
        if (
            trajectory !== undefined &&
            !trajectoryIds.has(trajectory.connectionId)
        ) {
            admittedTrajectories.push(trajectory);
        }
    }

    const connections: readonly LaneConnection[] = [
        ...nextGraph.connections,
        ...admittedConnections,
    ];

    return {
        ...nextGraph,
        connections,
        lanes: createLanesWithConnectivity(nextGraph.lanes, connections),
        trajectories: [...nextGraph.trajectories, ...admittedTrajectories],
    };
}

/**
 * Lists connections kept only for vehicles that already entered them.
 */
export function getTransientConnectionIds(
    nextGraph: LaneGraph,
    admittedGraph: LaneGraph,
): ReadonlySet<string> {
    const effectiveConnectionIds: ReadonlySet<string> = new Set(
        nextGraph.connections.map((connection) => connection.id),
    );

    return new Set(
        admittedGraph.connections
            .filter((connection) => !effectiveConnectionIds.has(connection.id))
            .map((connection) => connection.id),
    );
}

/**
 * Rebuilds a vehicle route from its exact position on an edited network.
 */
export function createReconciledVehicleRoute(
    runtime: VehicleRuntime,
    nextGraph: LaneGraph,
    previousGraph: LaneGraph,
    wasWaitingForRoute: boolean,
): ReconciledVehicleRoute | null {
    const vehicle: Vehicle = runtime.currentVehicle;
    const currentPath = vehicle.path;

    if (currentPath === null) {
        return null;
    }
    if (currentPath.kind === 'connection') {
        return createAdmittedConnectionRoute(runtime, nextGraph, previousGraph);
    }

    return createLaneReconciliationRoute(
        runtime,
        nextGraph,
        wasWaitingForRoute,
    );
}

function createLaneReconciliationRoute(
    runtime: VehicleRuntime,
    nextGraph: LaneGraph,
    wasWaitingForRoute: boolean,
): ReconciledVehicleRoute | null {
    const vehicle: Vehicle = runtime.currentVehicle;
    const currentPath = vehicle.path;
    if (currentPath?.kind !== 'lane') {
        return null;
    }
    const start: RoutingLanePosition = {
        distance: getAbsoluteLaneProgress(runtime),
        laneId: currentPath.id,
    };
    const suffixRoute: VehicleRoute | null = createCurrentRouteSuffix(
        runtime,
        start,
    );
    if (
        !wasWaitingForRoute &&
        suffixRoute !== null &&
        resolveVehicleRoutePaths(nextGraph, suffixRoute).length ===
            suffixRoute.steps.length
    ) {
        return { initialDistance: 0, route: suffixRoute, shouldPause: false };
    }
    if (runtime.route?.destination !== undefined) {
        const routeResult = findShortestRoute(
            nextGraph,
            start,
            runtime.route.destination,
        );
        if (routeResult.success) {
            return {
                initialDistance: 0,
                route: createVehicleRouteFromCalculatedRoute(routeResult.route),
                shouldPause: false,
            };
        }
    }

    return {
        initialDistance: 0,
        route: {
            ...(runtime.route?.destination === undefined
                ? {}
                : { destination: runtime.route.destination }),
            start,
            steps: Object.freeze([{ id: start.laneId, kind: 'lane' }]),
        },
        shouldPause: true,
    };
}

function createAdmittedConnectionRoute(
    runtime: VehicleRuntime,
    nextGraph: LaneGraph,
    previousGraph: LaneGraph,
): ReconciledVehicleRoute | null {
    const connectionId: string | undefined = runtime.currentVehicle.path?.id;
    const connection: LaneConnection | undefined =
        previousGraph.connections.find(
            (candidate) => candidate.id === connectionId,
        );

    if (connection === undefined) {
        return null;
    }

    const destination: RoutingLanePosition | undefined =
        runtime.route?.destination;
    const continuation =
        destination === undefined
            ? null
            : findShortestRoute(
                  nextGraph,
                  { distance: 0, laneId: connection.targetLaneId },
                  destination,
              );
    const continuationSteps =
        continuation !== null && continuation.success
            ? continuation.route.steps
            : [{ id: connection.targetLaneId, kind: 'lane' } as const];

    return {
        initialDistance:
            calculateRoadPathLength(
                previousGraph.lanes.find(
                    (lane) => lane.id === connection.sourceLaneId,
                )?.centerline ?? [],
            ) + runtime.currentVehicle.progress,
        route: {
            ...(destination === undefined ? {} : { destination }),
            steps: Object.freeze([
                { id: connection.sourceLaneId, kind: 'lane' },
                { id: connection.id, kind: 'connection' },
                ...continuationSteps,
            ]),
        },
        shouldPause: false,
    };
}

function createCurrentRouteSuffix(
    runtime: VehicleRuntime,
    start: RoutingLanePosition,
): VehicleRoute | null {
    const steps = runtime.route?.steps.slice(runtime.routeStepIndex);

    if (steps === undefined || steps.length === 0) {
        return null;
    }

    return {
        ...(runtime.route?.destination === undefined
            ? {}
            : { destination: runtime.route.destination }),
        start,
        steps,
    };
}

/**
 * Converts a routing result to a vehicle route.
 */
export function createVehicleRouteFromCalculatedRoute(
    route: CalculatedRoute,
): VehicleRoute {
    return {
        destination: route.destination,
        start: route.start,
        steps: Object.freeze(
            route.steps.map((step) => ({ id: step.id, kind: step.kind })),
        ),
    };
}

/**
 * Compares two lane centerlines point by point.
 */
export function areSameLaneGeometry(
    previousCenterline: readonly RoadPoint[] | undefined,
    nextCenterline: readonly RoadPoint[] | undefined,
): boolean {
    return areSameRoadPathPoints(previousCenterline, nextCenterline);
}

/**
 * Compares one connection trajectory in two lane graphs.
 */
export function areSameConnectionGeometry(
    previousGraph: LaneGraph,
    nextGraph: LaneGraph,
    connectionId: string,
): boolean {
    const previousTrajectory = previousGraph.trajectories.find(
        (trajectory) => trajectory.connectionId === connectionId,
    );
    const nextTrajectory = nextGraph.trajectories.find(
        (trajectory) => trajectory.connectionId === connectionId,
    );
    return areSameRoadPathPoints(
        previousTrajectory?.points,
        nextTrajectory?.points,
    );
}

function areSameRoadPathPoints(
    previousPoints: readonly RoadPoint[] | undefined,
    nextPoints: readonly RoadPoint[] | undefined,
): boolean {
    return (
        previousPoints !== undefined &&
        nextPoints !== undefined &&
        previousPoints.length === nextPoints.length &&
        previousPoints.every(
            (point, index) =>
                point.x === nextPoints[index]?.x &&
                point.z === nextPoints[index]?.z,
        )
    );
}
