import { calculateDistance } from '#/roads/roadNetworkPrimitives';
import type { RoadPoint } from '#/roads/model';
import type { Lane, LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    findClosestLanePosition,
    type LanePositionSelection,
} from '#/traffic/lanes/laneInspection';
import type {
    CalculatedRoute,
    RoutingLanePosition,
    RoutingResult,
} from '#/traffic/routing/model';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import type {
    RoadsideAccess,
    RoadsideTrip,
    RoadsideTripStatus,
} from '#/traffic/vehicles/roadsideAccess';
import {
    createBackingRoutePath,
    createRoadsideRoutePaths,
    getRoadsideSpeedLimit,
    getYieldLineDistance,
    hasMergeGap,
    hasReachedRouteEnd,
    isAtYieldLine,
    isHoldingAtRouteEnd,
    isOnRoadsidePlace,
} from '#/traffic/vehicles/roadsideTrip';
import {
    resolveVehicleRoutePaths,
    type VehicleRoutePath,
} from '#/traffic/vehicles/routePaths';
import { createDetourVehicleRoute } from '#/traffic/vehicles/vehicleDetour';
import { isTailInJunctionExit } from '#/traffic/vehicles/vehicleJunctionProgress';
import type { VehicleId, VehicleRoute } from '#/traffic/vehicles/vehicleModel';
import {
    createVehiclePathMetrics,
    sampleVehiclePath,
    type VehiclePathMetrics,
} from '#/traffic/vehicles/vehiclePath';
import {
    getAbsoluteLaneProgress,
    getLaneStartOffset,
} from '#/traffic/vehicles/vehicleRouteProgress';
import { STANDSTILL_SPEED } from '#/traffic/vehicles/vehicleSimulationConstants';
import {
    createVehicleOnPath,
    setVehicleDesiredSpeed,
    type VehicleRuntime,
} from '#/traffic/vehicles/vehicleSimulationRuntime';

/** Largest offset between the end of an exit and the lane that it joins. */
const JOIN_TOLERANCE: number = 0.05;
/** Smallest cosine between the directions of a vehicle and its lane. */
const MINIMUM_JOIN_ALIGNMENT: number = 0.95;

/**
 * Tells the simulation how a vehicle continues at the end of its paths.
 */
export type RoadsideStageResult = 'continues' | 'finished' | 'holds';

/**
 * Runs the trips of vehicles that start and end beside the road.
 *
 * It only chooses paths, speed limits, and the moment to merge. The simulation
 * moves these vehicles like all others.
 */
export class RoadsideTripController {
    private readonly graph: LaneGraph;
    private readonly vehicles: ReadonlyMap<VehicleId, VehicleRuntime>;
    private readonly vehiclesWaitingForRoute: Set<VehicleId>;
    private readonly onRouteReplaced: (runtime: VehicleRuntime) => void;

    constructor(
        graph: LaneGraph,
        vehicles: ReadonlyMap<VehicleId, VehicleRuntime>,
        vehiclesWaitingForRoute: Set<VehicleId>,
        onRouteReplaced: (runtime: VehicleRuntime) => void,
    ) {
        this.graph = graph;
        this.vehicles = vehicles;
        this.vehiclesWaitingForRoute = vehiclesWaitingForRoute;
        this.onRouteReplaced = onRouteReplaced;
    }

    /**
     * Creates the trip and the paths of a vehicle that leaves its place, or
     * returns null without a legal route.
     */
    createTrip(
        exit: RoadsideAccess,
        destination: RoutingLanePosition,
    ): {
        readonly routePaths: readonly VehicleRoutePath[];
        readonly trip: RoadsideTrip;
    } | null {
        const routePaths: readonly VehicleRoutePath[] =
            createRoadsideRoutePaths(exit);
        if (
            routePaths.length === 0 ||
            this.findRoute(exit.lane, destination) === null
        ) {
            return null;
        }

        return {
            routePaths,
            trip: {
                destination,
                entrance: null,
                exit,
                isExitOpen: true,
                routeState: 'planned',
                stage: 'leaving',
            },
        };
    }

    /**
     * Sends a vehicle to a road position, or changes nothing without a route.
     */
    send(vehicleId: VehicleId, destination: RoutingLanePosition): boolean {
        return this.assignDestination(vehicleId, destination, null);
    }

    /**
     * Sends a vehicle to its place through an entrance.
     *
     * A vehicle that has not joined the traffic yet backs up to its place.
     */
    sendHome(vehicleId: VehicleId, entrance: RoadsideAccess): boolean {
        const runtime: VehicleRuntime | undefined =
            this.vehicles.get(vehicleId);

        return (
            (runtime !== undefined && backUp(runtime)) ||
            this.assignDestination(vehicleId, entrance.lane, entrance)
        );
    }

    /**
     * Returns a vehicle that is still beside the road to its place.
     */
    cancelDeparture(vehicleId: VehicleId): boolean {
        const runtime: VehicleRuntime | undefined =
            this.vehicles.get(vehicleId);

        return runtime !== undefined && backUp(runtime);
    }

    /**
     * Lets a returning vehicle stop on the road when its entrance is gone.
     */
    closeEntrance(vehicleId: VehicleId): void {
        const trip: RoadsideTrip | null = this.getTrip(vehicleId);
        if (trip?.stage === 'road') trip.entrance = null;
    }

    /**
     * Replaces the exit of a vehicle that has not joined the traffic yet.
     *
     * Without an exit the vehicle waits beside the road.
     */
    replaceExit(vehicleId: VehicleId, exit: RoadsideAccess | null): void {
        const runtime: VehicleRuntime | undefined =
            this.vehicles.get(vehicleId);
        const trip: RoadsideTrip | null = runtime?.trip ?? null;
        if (runtime === undefined || trip?.stage !== 'leaving') return;

        trip.isExitOpen = exit !== null;
        if (exit === null) return;
        trip.exit = exit;
        runtime.routePaths = createRoadsideRoutePaths(exit);
    }

    /**
     * Returns the visible state of a trip.
     */
    getStatus(vehicleId: VehicleId): RoadsideTripStatus | null {
        const runtime: VehicleRuntime | undefined =
            this.vehicles.get(vehicleId);
        const trip: RoadsideTrip | null = runtime?.trip ?? null;
        if (runtime === undefined || trip === null) return null;

        switch (trip.stage) {
            case 'backing':
            case 'entering':
                return isOnRoadsidePlace(runtime, trip) ? 'parked' : 'parking';
            case 'leaving':
                if (
                    runtime.currentVehicle.speed > STANDSTILL_SPEED ||
                    !isAtYieldLine(runtime, trip)
                ) {
                    return 'leaving';
                }
                return trip.isExitOpen && trip.routeState === 'planned'
                    ? 'waiting-for-gap'
                    : 'waiting-for-route';
            case 'merging':
                return trip.routeState === 'planned'
                    ? 'leaving'
                    : 'waiting-for-route';
            case 'road':
                if (
                    trip.routeState === 'unavailable' ||
                    this.vehiclesWaitingForRoute.has(vehicleId)
                ) {
                    return 'waiting-for-route';
                }
                if (trip.entrance !== null) return 'returning';
                return trip.routeState === 'planned' &&
                    hasReachedRouteEnd(runtime)
                    ? 'arrived'
                    : 'driving';
        }
    }

    /**
     * Applies new routes, merge decisions, and speed limits before a step.
     */
    prepareStep(ignoredVehicleId: VehicleId | null): void {
        for (const runtime of this.vehicles.values()) {
            const { trip } = runtime;
            if (trip === null) continue;

            if (trip.stage === 'road' && trip.routeState === 'pending') {
                this.applyPendingRoute(runtime, trip);
            }
            if (
                trip.stage === 'leaving' &&
                trip.isExitOpen &&
                isAtYieldLine(runtime, trip)
            ) {
                this.tryMerge(runtime, trip);
            }
            if (runtime.currentVehicle.id !== ignoredVehicleId) {
                setVehicleDesiredSpeed(
                    runtime,
                    getRoadsideSpeedLimit(runtime, trip),
                    false,
                );
            }
        }
    }

    /**
     * Adds the yield lines of vehicles that wait to join the traffic.
     */
    addStopDistances(stopDistances: Map<VehicleId, number>): void {
        for (const runtime of this.vehicles.values()) {
            if (runtime.trip?.stage === 'leaving') {
                stopDistances.set(
                    runtime.currentVehicle.id,
                    getYieldLineDistance(runtime, runtime.trip),
                );
            }
        }
    }

    /**
     * Continues a trip whose vehicle reached the end of its paths.
     */
    startNextStage(
        runtime: VehicleRuntime,
        trip: RoadsideTrip,
    ): RoadsideStageResult {
        if (trip.stage === 'entering' || trip.stage === 'backing') {
            return 'finished';
        }
        if (trip.stage === 'merging') return this.joinLane(runtime, trip);
        if (trip.entrance === null || isHoldingAtRouteEnd(trip)) {
            return 'holds';
        }

        const paths: readonly VehicleRoutePath[] = createRoadsideRoutePaths(
            trip.entrance,
        );
        // Another lane at the same road position cannot reach the entrance.
        if (
            runtime.currentVehicle.path?.id !== trip.entrance.lane.laneId ||
            paths.length === 0
        ) {
            trip.routeState = 'pending';
            return 'holds';
        }
        trip.stage = 'entering';
        runtime.route = null;
        runtime.routePaths = paths;
        runtime.routeStepIndex = 0;
        runtime.mandatoryTurnIntent = null;
        runtime.isAutomaticMandatoryTurnIntent = false;

        return 'continues';
    }

    private getTrip(vehicleId: VehicleId): RoadsideTrip | null {
        return this.vehicles.get(vehicleId)?.trip ?? null;
    }

    private findRoute(
        start: RoutingLanePosition,
        destination: RoutingLanePosition,
    ): CalculatedRoute | null {
        const result: RoutingResult = findShortestRoute(
            this.graph,
            start,
            destination,
        );

        return result.success ? result.route : null;
    }

    private assignDestination(
        vehicleId: VehicleId,
        destination: RoutingLanePosition,
        entrance: RoadsideAccess | null,
    ): boolean {
        const runtime: VehicleRuntime | undefined =
            this.vehicles.get(vehicleId);
        const trip: RoadsideTrip | null = runtime?.trip ?? null;
        if (runtime === undefined || trip === null) return false;

        const start: RoutingLanePosition | null = this.getRouteStart(
            runtime,
            trip,
        );
        if (start === null || this.findRoute(start, destination) === null) {
            return false;
        }
        trip.destination = destination;
        trip.entrance = entrance;
        trip.routeState = trip.stage === 'road' ? 'pending' : 'planned';

        return true;
    }

    /** Returns the lane position from which a new route can start. */
    private getRouteStart(
        runtime: VehicleRuntime,
        trip: RoadsideTrip,
    ): RoutingLanePosition | null {
        if (trip.stage === 'leaving' || trip.stage === 'merging') {
            return trip.exit.lane;
        }
        const { path } = runtime.currentVehicle;
        if (trip.stage !== 'road' || path === null) return null;
        if (runtime.waitingLaneGeometry !== null) {
            return this.findLaneUnderVehicle(runtime);
        }
        if (runtime.laneChange?.phase === 'executing') {
            return {
                distance:
                    runtime.laneChange.sourceStartProgress +
                    runtime.laneChange.sourceDistance +
                    getLaneStartOffset(runtime),
                laneId: runtime.laneChange.targetLaneId,
            };
        }
        if (path.kind === 'lane') {
            return {
                distance: getAbsoluteLaneProgress(runtime),
                laneId: path.id,
            };
        }
        const targetLaneId: string | undefined = this.graph.connections.find(
            (connection) => connection.id === path.id,
        )?.targetLaneId;

        return targetLaneId === undefined
            ? null
            : { distance: 0, laneId: targetLaneId };
    }

    private tryMerge(runtime: VehicleRuntime, trip: RoadsideTrip): void {
        if (!hasMergeGap(runtime, trip, this.vehicles.values())) return;

        // The road may have changed since the vehicle left its place.
        trip.routeState =
            this.findRoute(trip.exit.lane, trip.destination) === null
                ? 'unavailable'
                : 'planned';
        if (trip.routeState === 'planned') trip.stage = 'merging';
    }

    private joinLane(
        runtime: VehicleRuntime,
        trip: RoadsideTrip,
    ): RoadsideStageResult {
        const start: RoutingLanePosition | null = this.findJoinPosition(
            runtime,
            trip.exit.lane,
        );
        if (start === null) {
            trip.routeState = 'unavailable';
            return 'holds';
        }

        const route: CalculatedRoute | null = this.findRoute(
            start,
            trip.destination,
        );
        // Without a route the vehicle waits where it joined.
        const vehicleRoute: VehicleRoute =
            route === null
                ? {
                      destination: start,
                      start,
                      steps: [{ id: start.laneId, kind: 'lane' }],
                  }
                : createDetourVehicleRoute(route, start.distance);
        const paths: readonly VehicleRoutePath[] = resolveVehicleRoutePaths(
            this.graph,
            vehicleRoute,
        );
        if (paths.length === 0) {
            trip.routeState = 'unavailable';
            return 'holds';
        }
        trip.stage = 'road';
        trip.routeState = route === null ? 'unavailable' : 'planned';
        this.replaceRoute(runtime, vehicleRoute, paths);

        return 'continues';
    }

    /** Finds the lane at the end of an exit, also after a road edit. */
    private findJoinPosition(
        runtime: VehicleRuntime,
        planned: RoutingLanePosition,
    ): RoutingLanePosition | null {
        const point: RoadPoint | null = runtime.currentVehicle.position;
        if (point === null) return null;

        const lane: Lane | undefined = this.graph.lanes.find(
            ({ id }) => id === planned.laneId,
        );
        const metrics: VehiclePathMetrics | null =
            lane === undefined
                ? null
                : createVehiclePathMetrics(lane.centerline);
        if (
            metrics !== null &&
            calculateDistance(
                sampleVehiclePath(metrics, planned.distance).position,
                point,
            ) <= JOIN_TOLERANCE
        ) {
            return planned;
        }

        return this.findLaneUnderVehicle(runtime);
    }

    /** Finds a lane that runs through a vehicle in its direction. */
    private findLaneUnderVehicle({
        currentVehicle: { headingRadians, position },
    }: VehicleRuntime): RoutingLanePosition | null {
        const closest: LanePositionSelection | null =
            position === null
                ? null
                : findClosestLanePosition(this.graph.lanes, position);
        const lane: Lane | undefined = this.graph.lanes.find(
            ({ id }) => id === closest?.laneId,
        );
        const metrics: VehiclePathMetrics | null =
            lane === undefined
                ? null
                : createVehiclePathMetrics(lane.centerline);
        if (closest === null || position === null || metrics === null) {
            return null;
        }
        const laneHeading: number = sampleVehiclePath(
            metrics,
            closest.distance,
        ).headingRadians;

        return calculateDistance(closest.point, position) <= JOIN_TOLERANCE &&
            Math.cos(laneHeading - headingRadians) >= MINIMUM_JOIN_ALIGNMENT
            ? { distance: closest.distance, laneId: closest.laneId }
            : null;
    }

    /** Replaces the route once the vehicle is on one lane. */
    private applyPendingRoute(
        runtime: VehicleRuntime,
        trip: RoadsideTrip,
    ): void {
        const { currentVehicle, routePaths, routeStepIndex } = runtime;
        const isOffLane: boolean = runtime.waitingLaneGeometry !== null;
        if (
            currentVehicle.path?.kind !== 'lane' ||
            runtime.laneChange !== null ||
            runtime.suspendedLaneChange !== null ||
            // The junction must still see the tail of the vehicle.
            (routePaths[routeStepIndex - 1]?.step.kind === 'connection' &&
                isTailInJunctionExit(currentVehicle))
        ) {
            return;
        }

        const start: RoutingLanePosition | null = this.getRouteStart(
            runtime,
            trip,
        );
        const route: CalculatedRoute | null =
            start === null ? null : this.findRoute(start, trip.destination);
        if (start === null || route === null) {
            trip.routeState = 'unavailable';
            return;
        }
        // The vehicle keeps its progress on a lane that did not change.
        const vehicleRoute: VehicleRoute = createDetourVehicleRoute(
            route,
            isOffLane ? start.distance : getLaneStartOffset(runtime),
        );
        const paths: readonly VehicleRoutePath[] = resolveVehicleRoutePaths(
            this.graph,
            vehicleRoute,
        );
        if (paths.length !== vehicleRoute.steps.length) {
            trip.routeState = 'unavailable';
            return;
        }

        trip.routeState = 'planned';
        this.replaceRoute(runtime, vehicleRoute, paths);
        if (isOffLane) {
            runtime.waitingLaneGeometry = null;
            runtime.currentVehicle = createVehicleOnPath(
                currentVehicle.id,
                paths[0],
                0,
                'paused',
                0,
                runtime.dynamics,
                currentVehicle.vehicleTypeId,
            );
        }
        if (this.vehiclesWaitingForRoute.delete(currentVehicle.id)) {
            runtime.currentVehicle = Object.freeze({
                ...runtime.currentVehicle,
                movementState: 'running',
            });
            runtime.previousVehicle = runtime.currentVehicle;
        }
    }

    private replaceRoute(
        runtime: VehicleRuntime,
        route: VehicleRoute,
        paths: readonly VehicleRoutePath[],
    ): void {
        runtime.route = route;
        runtime.routePaths = paths;
        runtime.routeStepIndex = 0;
        runtime.avoidedConnectionIds.clear();
        runtime.completedStopConnectionId = null;
        runtime.mandatoryTurnIntent = null;
        runtime.isAutomaticMandatoryTurnIntent = false;
        runtime.overtaking = null;
        this.onRouteReplaced(runtime);
    }
}

/** Turns a leaving vehicle back along its own exit. */
function backUp(runtime: VehicleRuntime): boolean {
    const { currentVehicle, trip } = runtime;
    if (trip?.stage !== 'leaving') return false;

    const path: VehicleRoutePath | null = createBackingRoutePath(
        trip.exit,
        currentVehicle.progress,
    );
    if (path === null) return false;

    trip.stage = 'backing';
    runtime.routePaths = [path];
    runtime.routeStepIndex = 0;
    runtime.currentVehicle = createVehicleOnPath(
        currentVehicle.id,
        path,
        0,
        currentVehicle.movementState,
        0,
        runtime.dynamics,
        currentVehicle.vehicleTypeId,
    );
    runtime.previousVehicle = runtime.currentVehicle;

    return true;
}
