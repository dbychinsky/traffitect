import {
    createEmergencyDrive,
    hasActiveBeacons,
    isDrivingWithPriority,
} from '#/traffic/emergency/emergencyDrive';
import {
    EmergencyTraffic,
    type JunctionApproach,
    type CrossingBody,
    type PriorityExit,
} from '#/traffic/emergency/emergencyTraffic';
import { TrafficAnalytics } from '#/traffic/analytics/trafficAnalytics';
import type {
    TrafficHistorySample,
    TrafficStatistics,
} from '#/traffic/analytics/trafficMetrics';
import type { LaneChangeStatistics } from '#/traffic/vehicles/laneChangeHistory';
import {
    type Lane,
    type LaneGraph,
    type LaneMovementType,
} from '#/traffic/lanes/laneGraph';
import type { RoadPoint } from '#/roads/model';
import type {
    HeldArrival,
    JunctionCrossingStop,
    JunctionSimulationMetrics,
    TrafficDeadlockGroup,
    TrafficSimulationDiagnostics,
    ExperimentalLaneChangeGeometry,
    VehicleSimulationOptions,
    VehicleTripOptions,
} from '#/traffic/vehicles/vehicleSimulationTypes';
export type {
    ExperimentalLaneChangeGeometry,
    JunctionCrossingStop,
    JunctionSimulationMetrics,
    TrafficDeadlockGroup,
    TrafficSimulationDiagnostics,
    VehicleBlockingState,
    VehicleSimulationOptions,
} from '#/traffic/vehicles/vehicleSimulationTypes';
import {
    createLegacyVehicleDimensions,
    createVehicleOnPath,
    createVehicleRuntime,
    getVehicleRouteDistance,
    getVehicleTypeDimensions,
    isActiveVehicle,
    isVehicleRouteShared,
    resolveLaneChangeAdvance,
    setVehicleDesiredSpeed,
    type LaneChangeAdvance,
    type PhysicalStepPlanResolution,
    type VehicleDimensions,
    type VehicleDynamics,
    type VehicleLeader,
    type VehicleLaneChange,
    type VehicleOvertaking,
    type VehicleRuntime,
    type VehicleStepPlan,
} from '#/traffic/vehicles/vehicleSimulationRuntime';
import {
    type Vehicle,
    type VehicleId,
    type VehicleMovementState,
    type VehicleRoute,
} from '#/traffic/vehicles/vehicleModel';
import {
    DEFAULT_VEHICLE_TYPE_ID,
    isHeavyVehicle,
    type VehicleTypeId,
} from '#/traffic/vehicles/vehicleTypes';
import {
    resolveVehicleRoutePaths,
    type VehicleRoutePath,
} from '#/traffic/vehicles/routePaths';
import {
    calculateLaneLength,
    findExitLaneEndpoints,
    type LaneEndpoint,
} from '#/traffic/routing/laneEndpoints';
import {
    checkReceivingLane,
    type GetWaitingDistance,
    createJunctionVehicleState,
    getApproachingTargetLaneId,
    isTailInJunctionExit,
    type ReceivingLaneCheck,
} from '#/traffic/vehicles/vehicleJunctionProgress';
import {
    previewVehicleAfterDistance,
    compareVehicleRuntimes,
    completeVehicle,
    findSafePhysicalStepPlan,
    updateVehicleSpeed,
} from '#/traffic/vehicles/vehicleCollisionPlanning';
import {
    getRequiredVehicleCenterDistance,
    getRequiredVehicleStopClearance,
    limitVehicleStepToDistance,
} from '#/traffic/vehicles/vehicleMotionPlanning';
import {
    getAbsoluteLaneProgress,
    getDistanceToVehicleAhead,
    getLaneStartOffset,
} from '#/traffic/vehicles/vehicleRouteProgress';
import type { CalculatedRoute } from '#/traffic/routing/model';
import type { RouteSearchOptions } from '#/traffic/routing/routeFinder';
import { RoadCongestion } from '#/traffic/vehicles/roadCongestion';
import {
    findReachableLaneIds,
    LaneQueueForecast,
} from '#/traffic/vehicles/laneQueueForecast';
import {
    findLaneLeaders,
    findLaneRingLeaders,
} from '#/traffic/vehicles/vehicleLaneRing';
import {
    createDetourVehicleRoute,
    findVehicleDetour,
} from '#/traffic/vehicles/vehicleDetour';
import {
    JunctionCoordinator,
    ONCOMING_MINIMUM_SPEED,
    type JunctionAdmissionDecision,
    type JunctionVehicleState,
} from '#/traffic/vehicles/junctionCoordinator';
import { getFrontmostApproachingVehicles } from '#/traffic/vehicles/junctionCoordinatorGraph';
import { planTurnSignal } from '#/traffic/vehicles/signals/turnSignalPlanner';
import {
    COURTESY_FLASH_SEQUENCE_SECONDS,
    type TurnSignalSide,
    type VehicleSignalState,
} from '#/traffic/vehicles/signals/vehicleSignals';
import { createCourtesyConfiguration } from '#/traffic/vehicles/junctionCourtesy';
import {
    TrafficSignalRuntime,
    type TrafficSignalIndication,
    type TrafficSignalRuntimeState,
    type TrafficSignalSnapshot,
} from '#/traffic/signals/trafficSignalRuntime';
import {
    validateTrafficSignalController,
    type JunctionTrafficSignalController,
} from '#/traffic/signals/trafficSignalProgram';
import {
    isRightOnRedAllowed,
    resolveTrafficSignalAdmission,
    type TrafficSignalAdmission,
} from '#/traffic/signals/trafficSignalAdmission';
import {
    DEFAULT_FIXED_STEP_SECONDS,
    getNonNegativeFiniteSeconds,
} from '#/traffic/vehicles/fixedStep';
import {
    findGridlockGroups,
    type VehicleBlockingDependency,
    compareBlockingDependencies,
} from '#/traffic/vehicles/vehicleGridlock';
import {
    calculateReactionDelay,
    calculateVehicleStepPlan,
    findLeader,
    getRemainingRouteDistance,
    interpolateVehicle,
    isWaitingForArrival,
} from '#/traffic/vehicles/vehicleStepPlanning';
import {
    isVehicleFootprintOverlapping,
    createVehicleFootprint,
    type VehicleFootprint,
} from '#/traffic/vehicles/vehicleFootprint';
import {
    BRAKE_LIGHT_SPEED_DROP,
    DEFAULT_COMFORTABLE_BRAKING_DECELERATION,
    DEFAULT_MAXIMUM_ACCELERATION,
    DEFAULT_MAXIMUM_REACTION_DELAY_SECONDS,
    DEFAULT_MINIMUM_FOLLOWING_GAP,
    DEFAULT_MINIMUM_REACTION_DELAY_SECONDS,
    DEFAULT_GRIDLOCK_STANDSTILL_SECONDS,
    DEFAULT_REROUTE_WAIT_SECONDS,
    GRIDLOCK_CHECK_INTERVAL_SECONDS,
    GRIDLOCK_PERSISTENCE_SECONDS,
    DEFAULT_VEHICLE_SPEED,
    DISTANCE_EPSILON,
    JUNCTION_CROSSING_STOP_GAP,
    JUNCTION_STOP_LINE_DISTANCE,
    REROUTE_RECHECK_SECONDS,
    STANDSTILL_SPEED,
} from '#/traffic/vehicles/vehicleSimulationConstants';
import type { TrafficSignType } from '#/roads/trafficSigns';
import { type LaneChangeDirection } from '#/traffic/lanes/laneAdjacency';
import { createLaneChangeFollowingContext } from '#/traffic/vehicles/laneChangeFollowing';
import {
    collectLaneChangeReservations,
    type LaneChangeReservation,
} from '#/traffic/vehicles/laneChangeReservations';
import {
    resolveVehicleLaneOccupancy,
    type VehicleLaneOccupancyResult,
} from '#/traffic/vehicles/vehicleLaneOccupancy';
import { sampleVehiclePath } from '#/traffic/vehicles/vehiclePath';
import {
    createVehiclePathIndex,
    type VehiclePathIndex,
} from '#/traffic/vehicles/vehiclePathIndex';
import type { RoutingLanePosition } from '#/traffic/routing/model';
import {
    createRedirectedRuntime,
    createRuntimeWithMovedDestination,
    hasRoadGeometryChanged,
    isVehicleRoadRemoved,
    relocateLaneChange,
    relocateVehicleRoute,
    resolveDestinationAfterRoadEdit,
    type VehicleDestinationAfterRoadEdit,
} from '#/traffic/vehicles/vehicleRelocation';
import {
    findMatchingIntendedLaneStep,
    getIntendedRouteStepIndex,
    type ReconciledVehicleRoute,
    hasConnectionRoadChanged,
    hasSameRuntimeCurrentLaneGeometry,
    createAdmittedConnectionGraph,
    getTransientConnectionIds,
    createReconciledVehicleRoute,
    areSameLaneGeometry,
    areSameConnectionGeometry,
} from '#/traffic/vehicles/vehicleRouteReconciliation';
import {
    createEmptyTrafficDiagnostics,
    createTrafficDiagnostics,
    getDeadlockGroupKey,
    addBlockingDependency,
} from '#/traffic/vehicles/trafficDiagnostics';
import {
    createLaneChangeConfiguration,
    LaneChangeController,
    type LaneChangeConfiguration,
} from '#/traffic/vehicles/laneChangeController';

const STOP_SIGN_COMPLETION_TOLERANCE: number = 0.08;

/**
 * Runs multiple vehicles over immutable routes using shared fixed steps.
 */
export class VehicleSimulation {
    private readonly emergencyTraffic: EmergencyTraffic;
    /** Emergency vehicles that wait at a junction for another one. */
    private priorityWaits: Map<VehicleId, VehicleId> = new Map();
    private readonly laneChanges: LaneChangeController;
    private simulationOptions: VehicleSimulationOptions;
    private isPausedByUser: boolean = false;
    private accumulatedSeconds: number = 0;
    private readonly comfortableBrakingDeceleration: number;
    private readonly fixedStepSeconds: number;
    private readonly maximumAcceleration: number;
    private readonly minimumFollowingGap: number;
    private readonly minimumReactionDelaySeconds: number;
    private readonly maximumReactionDelaySeconds: number;
    private readonly speed: number;
    private readonly rerouteWaitSeconds: number;
    private exitLanes: readonly LaneEndpoint[] | null = null;
    private laneLengths: ReadonlyMap<string, number> | null = null;
    private readonly reachableLaneIds: Map<string, ReadonlySet<string>> =
        new Map();
    private connectionMovements: ReadonlyMap<string, LaneMovementType> | null =
        null;
    private rerouteCount: number = 0;
    private gridlockCheckSeconds: number = 0;
    /** Vehicles that own a place on their receiving lane. */
    private admittedVehicleIds: ReadonlySet<VehicleId> = new Set();
    /**
     * Connections that vehicles of a full lane ring may enter without room
     * ahead, by vehicle.
     */
    private readonly ringReleaseConnectionIds: Map<VehicleId, string> =
        new Map();
    private readonly defaultVehicleTypeId: VehicleTypeId;
    private readonly legacyVehicleDimensions: VehicleDimensions | null;
    private readonly defaultRoute: VehicleRoute | null;
    private readonly completedVehicles: Map<VehicleId, Vehicle> = new Map();
    /** Vehicles that left their route and still block a part of the lane. */
    private readonly turningOff: Map<VehicleId, VehicleRuntime> = new Map();
    private readonly vehicles: Map<VehicleId, VehicleRuntime> = new Map();
    private readonly vehiclesWaitingForRoute: Set<VehicleId> = new Set();
    private readonly graph: LaneGraph;
    private readonly junctionCoordinator: JunctionCoordinator;
    private readonly trafficSignalRuntimes: ReadonlyMap<
        string,
        TrafficSignalRuntime
    >;
    private readonly trafficSignalNodeByConnectionId: ReadonlyMap<
        string,
        string
    >;
    private readonly trafficSignalNodeIds: readonly string[];
    private readonly trafficSignalControllersByNode: ReadonlyMap<
        string,
        JunctionTrafficSignalController
    >;
    private transientConnectionIds: ReadonlySet<string> = new Set();
    private crossingStopDistancesByConnection: ReadonlyMap<string, number> =
        new Map();
    private controlLineConnectionIds: ReadonlySet<string> = new Set();
    private blockedExitAdmissionDenials: number = 0;
    private deadlockBreakResolutions: number = 0;
    private deadlockRecoveryAttempts: number = 0;
    private priorityCycleResolutions: number = 0;
    private resolvedDeadlocks: number = 0;
    private successfulJunctionExits: number = 0;
    private totalJunctionAdmissions: number = 0;
    private readonly physicalCollisionBlockerIdsByVehicle: Map<
        VehicleId,
        ReadonlySet<VehicleId>
    > = new Map();
    private readonly deadlockFirstObservedSecondsByKey: Map<string, number> =
        new Map();
    private readonly deadlockGroupKeys: Set<string> = new Set();
    private stoppedLeaderId: VehicleId | null = null;
    private simulationSeconds: number = 0;
    private trafficDiagnostics: TrafficSimulationDiagnostics =
        createEmptyTrafficDiagnostics();
    private readonly analytics: TrafficAnalytics;
    /** Null when drivers do not look at the traffic. */
    private readonly congestion: RoadCongestion | null;

    constructor(
        graph: LaneGraph,
        route: VehicleRoute | null = null,
        options: VehicleSimulationOptions = {},
        signalValidationGraph: LaneGraph = graph,
    ) {
        const laneChangeConfiguration: LaneChangeConfiguration =
            createLaneChangeConfiguration(options, graph);
        if (laneChangeConfiguration.layout !== null) {
            graph = structuredClone(graph);
            signalValidationGraph = graph;
        }
        this.simulationOptions = { ...options };
        this.fixedStepSeconds = resolveFixedStepSeconds(
            options.fixedStepSeconds,
        );
        this.speed = options.speed ?? DEFAULT_VEHICLE_SPEED;
        this.rerouteWaitSeconds = Math.max(
            options.rerouteWaitSeconds ?? DEFAULT_REROUTE_WAIT_SECONDS,
            this.fixedStepSeconds,
        );
        this.maximumAcceleration =
            options.maximumAcceleration ?? DEFAULT_MAXIMUM_ACCELERATION;
        this.comfortableBrakingDeceleration =
            options.comfortableBrakingDeceleration ??
            DEFAULT_COMFORTABLE_BRAKING_DECELERATION;
        this.minimumFollowingGap =
            options.minimumFollowingGap ?? DEFAULT_MINIMUM_FOLLOWING_GAP;
        this.minimumReactionDelaySeconds = Math.max(
            options.minimumReactionDelaySeconds ??
                DEFAULT_MINIMUM_REACTION_DELAY_SECONDS,
            0,
        );
        this.maximumReactionDelaySeconds = Math.max(
            options.maximumReactionDelaySeconds ??
                DEFAULT_MAXIMUM_REACTION_DELAY_SECONDS,
            this.minimumReactionDelaySeconds,
        );
        this.defaultVehicleTypeId =
            options.defaultVehicleTypeId ?? DEFAULT_VEHICLE_TYPE_ID;
        this.legacyVehicleDimensions =
            options.defaultVehicleTypeId === undefined
                ? createLegacyVehicleDimensions(options)
                : null;
        this.defaultRoute = route;
        this.graph = graph;
        this.analytics = new TrafficAnalytics(graph);
        this.congestion =
            options.avoidsCongestion === true
                ? new RoadCongestion(graph)
                : null;
        this.laneChanges = new LaneChangeController(
            graph,
            this.vehicles,
            this.fixedStepSeconds,
            laneChangeConfiguration,
            () => this.simulationSeconds,
            this.congestion,
        );
        this.emergencyTraffic = new EmergencyTraffic({
            fixedStepSeconds: this.fixedStepSeconds,
            getJunctionApproach: (runtime) => this.getJunctionApproach(runtime),
            graph,
            onRouteChanged: (runtime) => {
                if (this.laneChanges.isAutonomousEnabled()) {
                    this.laneChanges.updateAutonomousTurnRouteIntent(runtime);
                }
            },
            vehicles: this.vehicles,
        });
        this.junctionCoordinator = new JunctionCoordinator(
            graph,
            this.fixedStepSeconds,
            options.trafficSigns ?? [],
            createCourtesyConfiguration(options.courtesy),
            options.approachControls,
        );
        const signalRuntimes: Map<string, TrafficSignalRuntime> = new Map();
        const signalControllers: Map<string, JunctionTrafficSignalController> =
            new Map();
        for (const controller of options.trafficSignalControllers ?? []) {
            if (
                controller.enabled &&
                validateTrafficSignalController(
                    signalValidationGraph,
                    controller,
                ) === null
            ) {
                signalControllers.set(controller.nodeId, controller);
                signalRuntimes.set(
                    controller.nodeId,
                    new TrafficSignalRuntime(controller),
                );
            }
        }
        this.trafficSignalRuntimes = signalRuntimes;
        this.trafficSignalNodeIds = Object.freeze([...signalRuntimes.keys()]);
        this.trafficSignalControllersByNode = signalControllers;
        this.trafficSignalNodeByConnectionId = new Map(
            graph.connections.map((connection) => [
                connection.id,
                connection.nodeId,
            ]),
        );
        this.updateCrossingStops(options.crossingStops ?? []);
    }

    /**
     * Replaces the junction stop positions of crossings and STOP or YIELD
     * lines without touching vehicles. It also refreshes experimental lane-change
     * markings when supplied, without admitting or moving a maneuver.
     *
     * Marking edits use it, so moving or removing paint never resets,
     * teleports, or removes a running vehicle.
     */
    updateCrossingStops(
        crossingStops: readonly JunctionCrossingStop[],
        laneChangeGeometry?: ExperimentalLaneChangeGeometry,
    ): void {
        const previousStopDistances: ReadonlyMap<string, number> =
            this.crossingStopDistancesByConnection;
        this.simulationOptions = { ...this.simulationOptions, crossingStops };
        if (laneChangeGeometry !== undefined && this.laneChanges.hasLayout()) {
            this.updateLaneChangeGeometry(laneChangeGeometry);
        }
        this.crossingStopDistancesByConnection = createCrossingStopDistances(
            this.graph,
            crossingStops,
        );
        this.controlLineConnectionIds = new Set(
            createCrossingStopDistances(
                this.graph,
                crossingStops.filter((stop) => stop.isControlLine === true),
            ).keys(),
        );
        this.invalidateStopsAtMovedLines(previousStopDistances);
    }

    private updateLaneChangeGeometry(
        geometry: ExperimentalLaneChangeGeometry,
        graph: LaneGraph = this.graph,
    ): void {
        this.laneChanges.updateGeometry(geometry, graph);
        this.simulationOptions = {
            ...this.simulationOptions,
            ...this.laneChanges.getGeometryOptions(),
        };
    }

    /**
     * Toggles autonomous lane changes without replacing the simulation.
     *
     * Accepted signaling and executing maneuvers continue to completion when
     * disabled. Enabling requires a matching road and marking snapshot.
     */
    setAutonomousLaneChangesEnabled(
        enabled: boolean,
        geometry?: ExperimentalLaneChangeGeometry,
    ): boolean {
        if (enabled && geometry !== undefined) {
            this.updateLaneChangeGeometry(geometry);
        }
        if (enabled && !this.laneChanges.hasGeometry()) {
            return false;
        }

        this.laneChanges.setAutonomousEnabled(enabled);
        this.simulationOptions = {
            ...this.simulationOptions,
            autonomousLaneChangesEnabled: enabled,
            experimentalMultiVehicleLaneChanges: enabled,
            experimentalOvertaking: enabled,
            experimentalTrafficDistribution: enabled,
            ...this.laneChanges.getGeometryOptions(),
        };
        return true;
    }

    private invalidateStopsAtMovedLines(
        previousStopDistances: ReadonlyMap<string, number>,
    ): void {
        for (const runtime of this.vehicles.values()) {
            const connectionId: string | null =
                runtime.completedStopConnectionId;
            if (connectionId === null) {
                continue;
            }

            const previousDistance: number =
                previousStopDistances.get(connectionId) ??
                JUNCTION_STOP_LINE_DISTANCE;
            const nextDistance: number =
                this.crossingStopDistancesByConnection.get(connectionId) ??
                JUNCTION_STOP_LINE_DISTANCE;
            if (Math.abs(previousDistance - nextDistance) > DISTANCE_EPSILON) {
                runtime.completedStopConnectionId = null;
            }
        }
    }

    /**
     * Rebuilds the simulation graph after road geometry or lane-use changes.
     *
     * Vehicles on unchanged lanes are rerouted from their exact current lane
     * position. Signaling maneuvers are cancelled before lateral movement.
     * Executing maneuvers keep their captured trajectory while it still leads
     * from one lane of a road to another. Otherwise the vehicle joins the nearest
     * lane or junction path.
     * Vehicles that have already entered a removed connection keep that
     * connection until they exit it, so an admitted movement is never stopped
     * or teleported inside a junction.
     * A vehicle whose road was removed leaves the simulation without completing
     * its trip. A vehicle that cannot reach its destination after a road edit
     * drives to the nearest exit, and leaves the simulation when there is none.
     */
    reconcileLaneGraph(
        nextGraph: LaneGraph,
        options: VehicleSimulationOptions,
        laneChangeGeometry?: ExperimentalLaneChangeGeometry,
    ): VehicleSimulation {
        if (laneChangeGeometry !== undefined && this.laneChanges.hasLayout()) {
            this.updateLaneChangeGeometry(laneChangeGeometry, nextGraph);
        }
        const admittedConnectionGraph: LaneGraph =
            createAdmittedConnectionGraph(nextGraph, this.graph, this.vehicles);
        const nextSimulation: VehicleSimulation = new VehicleSimulation(
            admittedConnectionGraph,
            null,
            { ...this.simulationOptions, ...options },
            nextGraph,
        );
        nextSimulation.junctionCoordinator.restoreCourtesySnapshot(
            this.junctionCoordinator.createCourtesySnapshot(),
        );
        for (const [nodeId, runtime] of nextSimulation.trafficSignalRuntimes) {
            const previousController:
                JunctionTrafficSignalController | undefined =
                this.trafficSignalControllersByNode.get(nodeId);
            const nextController: JunctionTrafficSignalController | undefined =
                nextSimulation.trafficSignalControllersByNode.get(nodeId);
            const previousRuntime: TrafficSignalRuntime | undefined =
                this.trafficSignalRuntimes.get(nodeId);
            if (
                previousController !== undefined &&
                previousController === nextController &&
                previousRuntime !== undefined
            ) {
                const snapshot: TrafficSignalRuntimeState =
                    previousRuntime.createStateSnapshot();
                runtime.restoreState(snapshot);
            } else {
                runtime.replaceController(runtime.getController());
            }
        }
        nextSimulation.accumulatedSeconds = this.accumulatedSeconds;
        nextSimulation.simulationSeconds = this.simulationSeconds;
        nextSimulation.isPausedByUser = this.isPausedByUser;
        nextSimulation.gridlockCheckSeconds = this.gridlockCheckSeconds;
        nextSimulation.trafficDiagnostics = this.trafficDiagnostics;
        nextSimulation.rerouteCount = this.rerouteCount;
        nextSimulation.blockedExitAdmissionDenials =
            this.blockedExitAdmissionDenials;
        nextSimulation.deadlockBreakResolutions = this.deadlockBreakResolutions;
        nextSimulation.deadlockRecoveryAttempts = this.deadlockRecoveryAttempts;
        nextSimulation.priorityCycleResolutions = this.priorityCycleResolutions;
        nextSimulation.resolvedDeadlocks = this.resolvedDeadlocks;
        nextSimulation.successfulJunctionExits = this.successfulJunctionExits;
        nextSimulation.totalJunctionAdmissions = this.totalJunctionAdmissions;
        nextSimulation.stoppedLeaderId = this.stoppedLeaderId;
        for (const [id, vehicle] of this.completedVehicles) {
            nextSimulation.completedVehicles.set(id, vehicle);
        }
        for (const [key, time] of this.deadlockFirstObservedSecondsByKey) {
            nextSimulation.deadlockFirstObservedSecondsByKey.set(key, time);
        }
        for (const key of this.deadlockGroupKeys) {
            nextSimulation.deadlockGroupKeys.add(key);
        }
        nextSimulation.laneChanges.restoreHistory(this.laneChanges);
        nextSimulation.transientConnectionIds = getTransientConnectionIds(
            nextGraph,
            admittedConnectionGraph,
        );

        const isRoadEdit: boolean = hasRoadGeometryChanged(
            this.graph,
            nextGraph,
        );
        for (const previousRuntime of this.vehicles.values()) {
            const previousDestination: RoutingLanePosition | undefined =
                previousRuntime.route?.destination;
            const destination: VehicleDestinationAfterRoadEdit | null =
                isRoadEdit && previousDestination !== undefined
                    ? resolveDestinationAfterRoadEdit(
                          previousRuntime,
                          previousDestination,
                          this.graph,
                          nextGraph,
                      )
                    : null;
            if (destination?.destination === null) {
                nextSimulation.forgetRemovedVehicle(
                    previousRuntime.currentVehicle.id,
                );
                continue;
            }
            const isRedirected: boolean = destination?.isRedirected === true;
            const nextDestination: RoutingLanePosition | undefined =
                destination?.destination ?? previousDestination;
            const isDestinationMoved: boolean =
                nextDestination !== previousDestination;
            const runtime: VehicleRuntime =
                nextDestination === undefined || !isDestinationMoved
                    ? previousRuntime
                    : isRedirected
                      ? createRedirectedRuntime(
                            previousRuntime,
                            nextDestination,
                        )
                      : createRuntimeWithMovedDestination(
                            previousRuntime,
                            nextDestination,
                        );
            const laneChange: VehicleLaneChange | null = runtime.laneChange;
            if (laneChange?.phase === 'signaling') {
                nextSimulation.laneChanges.recordEditCancellation(
                    runtime.currentVehicle.id,
                );
                const cancelledRuntime: VehicleRuntime = {
                    ...runtime,
                    laneChange: null,
                };
                if (
                    !hasSameRuntimeCurrentLaneGeometry(
                        cancelledRuntime,
                        this.graph,
                        admittedConnectionGraph,
                    )
                ) {
                    if (
                        !nextSimulation.relocateVehicle(
                            cancelledRuntime,
                            nextDestination,
                            false,
                            this.graph,
                            nextGraph,
                        )
                    ) {
                        nextSimulation.retainOrRemoveVehicle(
                            cancelledRuntime,
                            this.graph,
                            nextGraph,
                        );
                    }
                    continue;
                }
            }

            if (laneChange?.phase === 'executing') {
                nextSimulation.restoreExecutingLaneChange(
                    runtime,
                    laneChange,
                    nextDestination,
                    this.graph,
                    nextGraph,
                );
                continue;
            }

            const restoredRoute: ReconciledVehicleRoute | null =
                createReconciledVehicleRoute(
                    laneChange?.phase === 'signaling'
                        ? { ...runtime, laneChange: null }
                        : runtime,
                    nextGraph,
                    this.graph,
                    isDestinationMoved ||
                        this.vehiclesWaitingForRoute.has(
                            runtime.currentVehicle.id,
                        ),
                );

            const isRoadUnchanged: boolean =
                hasSameRuntimeCurrentLaneGeometry(
                    runtime,
                    this.graph,
                    admittedConnectionGraph,
                ) &&
                !hasConnectionRoadChanged(
                    runtime,
                    this.graph,
                    admittedConnectionGraph,
                );
            if (
                (restoredRoute === null ||
                    restoredRoute.shouldPause ||
                    !isRoadUnchanged) &&
                nextSimulation.relocateVehicle(
                    runtime,
                    nextDestination,
                    this.vehiclesWaitingForRoute.has(runtime.currentVehicle.id),
                    this.graph,
                    nextGraph,
                )
            ) {
                continue;
            }

            if (
                restoredRoute === null ||
                !isRoadUnchanged ||
                !nextSimulation.restoreVehicleRuntime(
                    runtime,
                    restoredRoute,
                    this.vehiclesWaitingForRoute.has(runtime.currentVehicle.id),
                    this.graph,
                    runtime.completedStopConnectionId === null
                        ? null
                        : this.getCompletedStopDistance(
                              runtime.completedStopConnectionId,
                          ),
                )
            ) {
                nextSimulation.retainOrRemoveVehicle(
                    runtime,
                    this.graph,
                    nextGraph,
                );
            }
        }
        for (const [vehicleId, runtime] of nextSimulation.vehicles) {
            runtime.emergency ??= this.vehicles.get(vehicleId)?.emergency;
        }
        if (this.congestion !== null) {
            nextSimulation.congestion?.restoreFrom(this.congestion);
        }
        nextSimulation.analytics.restoreFrom(
            this.analytics,
            nextSimulation.vehicles,
        );

        return nextSimulation;
    }

    /**
     * Returns where a vehicle stops for a STOP sign.
     *
     * A vehicle stops behind the effective STOP line.
     * Without a line, it stops at the farther of the sign and the crossing, so
     * removing the paint never lets it skip the stop or enter the crossing.
     */
    private getMandatoryStopDistance(connectionId: string): number {
        const signDistance: number | null =
            this.junctionCoordinator.getApproachStopDistance(connectionId);

        if (this.controlLineConnectionIds.has(connectionId)) {
            return this.getYieldStopDistance(connectionId);
        }

        return signDistance === null
            ? this.getYieldStopDistance(connectionId)
            : Math.max(
                  signDistance,
                  this.crossingStopDistancesByConnection.get(connectionId) ?? 0,
              );
    }

    private getCompletedStopDistance(connectionId: string): number {
        return this.junctionCoordinator.getApproachControl(connectionId) ===
            'stop'
            ? this.getMandatoryStopDistance(connectionId)
            : this.getYieldStopDistance(connectionId);
    }

    /**
     * Returns where a vehicle waits before a connection without a stop sign.
     */
    private getYieldStopDistance(connectionId: string | undefined): number {
        return connectionId === undefined
            ? JUNCTION_STOP_LINE_DISTANCE
            : (this.crossingStopDistancesByConnection.get(connectionId) ??
                  JUNCTION_STOP_LINE_DISTANCE);
    }

    private readonly getReceivingLaneWaitingDistance: GetWaitingDistance = (
        connectionId,
    ) =>
        this.junctionCoordinator.hasConflicts(connectionId)
            ? this.getYieldStopDistance(connectionId)
            : null;

    /**
     * Creates or replaces one vehicle on a validated route.
     */
    spawn(
        vehicleId: VehicleId,
        route: VehicleRoute | undefined = this.defaultRoute ?? undefined,
        initialDistance: number = 0,
        initialSpeed: number = this.speed,
        desiredSpeed: number = this.speed,
        vehicleTypeId?: VehicleTypeId,
        trip: VehicleTripOptions = {},
    ): Vehicle | null {
        const routePaths: readonly VehicleRoutePath[] =
            route === undefined
                ? []
                : resolveVehicleRoutePaths(this.graph, route);
        if (!this.canSpawnOnUnreservedLanes(routePaths)) return null;
        const runtime: VehicleRuntime = createVehicleRuntime(
            vehicleId,
            route,
            routePaths,
            {
                ...this.createVehicleDynamics(
                    vehicleId,
                    trip.driver?.desiredSpeed ?? desiredSpeed,
                    vehicleTypeId,
                ),
                ...(trip.driver === undefined
                    ? {}
                    : {
                          aggression: trip.driver.aggression,
                          headwaySeconds: trip.driver.headwaySeconds,
                          maximumAcceleration: trip.driver.maximumAcceleration,
                      }),
                ...(trip.arrivalSpeed === undefined
                    ? {}
                    : { arrivalSpeed: trip.arrivalSpeed }),
            },
            initialDistance,
            initialSpeed,
            vehicleTypeId ?? this.defaultVehicleTypeId,
        );
        runtime.isArrivalHeld = trip.waitsForArrival === true;
        runtime.departureHoldSeconds = trip.departureHoldSeconds ?? 0;
        runtime.departureSpeed = trip.departureSpeed;
        if (trip.emergency !== undefined) {
            runtime.emergency = createEmergencyDrive(trip.emergency);
        }
        if (runtime.currentVehicle.movementState === 'unavailable') {
            this.vehicles.set(vehicleId, runtime);
            this.analytics.forgetVehicle(vehicleId);
            return null;
        }

        if (!this.canSpawnVehicle(runtime, vehicleId)) {
            return null;
        }

        this.completedVehicles.delete(vehicleId);
        this.laneChanges.clearRejection(vehicleId);
        this.vehiclesWaitingForRoute.delete(vehicleId);
        this.vehicles.set(vehicleId, runtime);
        this.analytics.startTrip(runtime, this.simulationSeconds);
        if (this.laneChanges.isAutonomousEnabled()) {
            this.laneChanges.updateAutonomousTurnRouteIntent(runtime);
        }
        return runtime.currentVehicle;
    }

    /**
     * Assigns a separate intended route to an experimental vehicle.
     */
    setExperimentalMandatoryTurnRoute(
        vehicleId: VehicleId,
        intendedRoute: VehicleRoute,
    ): boolean {
        const runtime: VehicleRuntime | undefined =
            this.vehicles.get(vehicleId);
        if (
            runtime === undefined ||
            !this.laneChanges.hasGeometry() ||
            resolveVehicleRoutePaths(this.graph, intendedRoute).length !==
                intendedRoute.steps.length
        ) {
            return false;
        }
        runtime.mandatoryTurnIntent = intendedRoute;
        runtime.isAutomaticMandatoryTurnIntent = false;
        runtime.mandatoryTurnRetrySeconds = 0;
        return true;
    }

    /**
     * Requests a lane change in an explicitly enabled single-vehicle simulation.
     */
    requestLaneChange(
        vehicleId: VehicleId,
        direction: LaneChangeDirection,
        longitudinalDistance: number,
    ):
        | { readonly success: true }
        | { readonly success: false; readonly reason: string } {
        return this.laneChanges.requestLaneChange(
            vehicleId,
            direction,
            longitudinalDistance,
        );
    }

    /**
     * Returns the lanes held by active lane changes, ordered by vehicle ID.
     *
     * A reservation lasts from an accepted request until the maneuver is
     * cancelled, rejected, completed, or invalidated, or its vehicle is removed.
     * It restricts only competing lane-change requests.
     */
    getLaneChangeReservations(): readonly LaneChangeReservation[] {
        return Object.freeze(
            collectLaneChangeReservations(this.vehicles.values()),
        );
    }

    /**
     * Cancels a lane change before lateral movement begins.
     */
    cancelLaneChange(vehicleId: VehicleId): boolean {
        return this.laneChanges.cancelLaneChange(vehicleId);
    }

    /**
     * Returns the current experimental maneuver progress.
     */
    getLaneChange(vehicleId: VehicleId): Readonly<VehicleLaneChange> | null {
        const maneuver: VehicleLaneChange | null =
            this.vehicles.get(vehicleId)?.laneChange ?? null;
        return maneuver === null ? null : structuredClone(maneuver);
    }

    /**
     * Returns the current experimental passing phase for one vehicle.
     */
    getOvertakingPhase(
        vehicleId: VehicleId,
    ): VehicleOvertaking['phase'] | null {
        return this.vehicles.get(vehicleId)?.overtaking?.phase ?? null;
    }

    /**
     * Returns the current mandatory-turn route intent without exposing runtime state.
     */
    getMandatoryTurnIntent(vehicleId: VehicleId): VehicleRoute | null {
        const intent: VehicleRoute | null =
            this.vehicles.get(vehicleId)?.mandatoryTurnIntent ?? null;
        return intent === null ? null : structuredClone(intent);
    }

    /**
     * Returns the reason the last signaling-stage maneuver was rejected.
     *
     * A new request, vehicle replacement, or reset clears the result.
     */
    getLaneChangeRejection(vehicleId: VehicleId): string | null {
        return this.laneChanges.getRejection(vehicleId);
    }

    /**
     * Returns the latest traffic-distribution decision for development inspection.
     */
    getTrafficDistributionDecision(vehicleId: VehicleId): string | null {
        return this.laneChanges.getDistributionDecision(vehicleId);
    }

    /**
     * Returns cumulative lane-change counts and recent records by cause.
     */
    getLaneChangeStatistics(): LaneChangeStatistics {
        return this.laneChanges.getStatistics();
    }

    /**
     * Returns current traffic metrics for the network and its elements.
     */
    getTrafficStatistics(): TrafficStatistics {
        return this.analytics.getStatistics(this.simulationSeconds);
    }

    /**
     * Returns how a driver who starts now chooses the roads of a trip.
     */
    getTripRouteOptions(): RouteSearchOptions {
        const congestion: RoadCongestion | null = this.congestion;

        return congestion === null
            ? {}
            : {
                  allowsLaneChanges: this.laneChanges.canPlanLaneChanges(),
                  getLaneDelaySeconds: (laneId) =>
                      congestion.getLaneDelaySeconds(laneId),
              };
    }

    /**
     * Returns the bounded history of traffic totals for charts.
     */
    getTrafficHistory(): readonly TrafficHistorySample[] {
        return this.analytics.getHistory();
    }

    /**
     * Returns vehicles that finished their routes since the last reset.
     */
    getCompletedVehicles(): readonly Vehicle[] {
        return Object.freeze([...this.completedVehicles.values()]);
    }

    /**
     * Returns a deterministic, read-only snapshot of current lane occupancy.
     *
     * Vehicles on junction connections have no lane occupancy.
     * Invalid or ambiguous geometry is reported for the affected vehicle.
     */
    getLaneOccupancySnapshot(): readonly VehicleLaneOccupancyResult[] {
        return Object.freeze(
            [...this.vehicles.values()]
                .sort((first, second) =>
                    first.currentVehicle.id.localeCompare(
                        second.currentVehicle.id,
                    ),
                )
                .map((runtime) =>
                    resolveVehicleLaneOccupancy(this.graph, runtime),
                ),
        );
    }

    /**
     * Advances every running vehicle by elapsed real time using fixed steps.
     */
    advance(elapsedSeconds: number): void {
        if (
            this.isPausedByUser ||
            (this.vehicles.size === 0 && this.trafficSignalRuntimes.size === 0)
        ) {
            return;
        }

        this.accumulatedSeconds += getNonNegativeFiniteSeconds(elapsedSeconds);

        while (
            this.accumulatedSeconds + DISTANCE_EPSILON >=
            this.fixedStepSeconds
        ) {
            this.advanceFixedStepForVehicles();
            this.accumulatedSeconds = Math.max(
                0,
                this.accumulatedSeconds - this.fixedStepSeconds,
            );

            if (
                !this.hasRunningVehicle() &&
                this.trafficSignalRuntimes.size === 0
            ) {
                this.accumulatedSeconds = 0;
                break;
            }
        }
    }

    /**
     * Pauses every running vehicle without changing route positions.
     */
    pause(): void {
        this.isPausedByUser = true;
        this.setMovementState('paused', 0);
    }

    /**
     * Resumes every paused vehicle on its current lane or connection.
     */
    resume(): void {
        this.isPausedByUser = false;
        this.setMovementState('running');
    }

    /**
     * Changes one active vehicle's desired speed without changing its position.
     */
    setVehicleDesiredSpeed(vehicleId: VehicleId, desiredSpeed: number): void {
        const runtime: VehicleRuntime | undefined =
            this.vehicles.get(vehicleId);

        if (runtime === undefined) {
            return;
        }

        const nextDesiredSpeed: number = Math.max(desiredSpeed, 0);
        setVehicleDesiredSpeed(runtime, nextDesiredSpeed, true);
    }

    /**
     * Returns the way to the end of the route while a vehicle needs permission
     * to turn off the road there, or null for all other vehicles.
     */
    getHeldArrival(vehicleId: VehicleId): HeldArrival | null {
        const runtime: VehicleRuntime | undefined =
            this.vehicles.get(vehicleId);
        const metrics = runtime?.routePaths.at(-1)?.metrics;
        if (
            runtime === undefined ||
            metrics === undefined ||
            !isWaitingForArrival(runtime)
        ) {
            return null;
        }

        return {
            distance: getRemainingRouteDistance(runtime),
            pose: sampleVehiclePath(metrics, metrics.length),
            speed: runtime.currentVehicle.speed,
        };
    }

    /** Returns the distance to the end of the route, or null without one. */
    getRemainingDistance(vehicleId: VehicleId): number | null {
        const runtime: VehicleRuntime | undefined =
            this.vehicles.get(vehicleId);

        return runtime === undefined
            ? null
            : getRemainingRouteDistance(runtime);
    }

    /** Returns the part of the road that a turning ambulance needs. */
    getEmergencyTurnArea(vehicleId: VehicleId): VehicleFootprint | null {
        const runtime: VehicleRuntime | undefined =
            this.vehicles.get(vehicleId);
        const turn = runtime?.emergency?.turn ?? null;
        if (turn === null) return null;

        return {
            headingRadians: turn.headingRadians,
            length: turn.halfLength * 2,
            position: turn.center,
            width: turn.halfWidth * 2,
        };
    }

    /** Sets the exits at which emergency vehicles want to join the road. */
    setPriorityExits(exits: readonly PriorityExit[]): void {
        this.emergencyTraffic.setPriorityExits(exits);
    }

    /** Shows emergency vehicles who is turning off the road or onto it. */
    setCrossingBodies(bodies: readonly CrossingBody[]): void {
        this.emergencyTraffic.setCrossingBodies(bodies);
    }

    /** Returns whether a driver stops before an exit with priority. */
    isHeldForExit(vehicleId: VehicleId): boolean {
        return this.vehicles.get(vehicleId)?.isHeldForExit === true;
    }

    /** Returns whether a driver stands because of an emergency vehicle. */
    isWaitingForEmergency(vehicleId: VehicleId): boolean {
        return this.vehicles.get(vehicleId)?.emergencySpeedLimit !== undefined;
    }

    /**
     * Returns where a vehicle will be on its route after a distance, or null
     * for a vehicle that is not on the road.
     */
    previewVehicle(vehicleId: VehicleId, distance: number): Vehicle | null {
        const runtime: VehicleRuntime | undefined =
            this.vehicles.get(vehicleId);

        return runtime === undefined
            ? null
            : previewVehicleAfterDistance(
                  runtime,
                  distance,
                  runtime.currentVehicle.speed,
              );
    }

    /**
     * Lets a vehicle complete its route and turn off the road. Its body still
     * blocks the lane for some time afterwards.
     */
    releaseArrival(vehicleId: VehicleId, turnOffSeconds: number): void {
        const runtime: VehicleRuntime | undefined =
            this.vehicles.get(vehicleId);
        if (runtime === undefined) return;

        runtime.isArrivalHeld = false;
        runtime.turnOffSeconds = turnOffSeconds;
    }

    /** Returns all vehicles that others on the same lane have to follow. */
    private getLaneRuntimes(): ReadonlyMap<VehicleId, VehicleRuntime> {
        return this.turningOff.size === 0
            ? this.vehicles
            : new Map([...this.vehicles, ...this.turningOff]);
    }

    /** Keeps the body of a completed vehicle on the lane for its turn. */
    private startTurningOff(runtime: VehicleRuntime): void {
        const { currentVehicle, turnOffSeconds = 0 } = runtime;
        if (turnOffSeconds <= 0) return;

        const standing: Vehicle = Object.freeze({
            ...currentVehicle,
            movementState: 'paused',
            speed: 0,
        });
        this.turningOff.set(currentVehicle.id, {
            ...runtime,
            currentVehicle: standing,
            departureHoldSeconds: turnOffSeconds,
            previousVehicle: standing,
            // A completed route has no current step any more.
            routeStepIndex: Math.min(
                runtime.routeStepIndex,
                runtime.routePaths.length - 1,
            ),
        });
    }

    private updateTurningOff(): void {
        for (const [vehicleId, runtime] of this.turningOff) {
            runtime.departureHoldSeconds -= this.fixedStepSeconds;
            if (runtime.departureHoldSeconds <= 0) {
                this.turningOff.delete(vehicleId);
            }
        }
    }

    /**
     * Smoothly stops the leading active vehicle without pausing other vehicles.
     */
    stopLeadingVehicle(): VehicleId | null {
        const leadingVehicle: VehicleRuntime | null = this.findLeadingVehicle();

        if (leadingVehicle === null) {
            return null;
        }

        this.stoppedLeaderId = leadingVehicle.currentVehicle.id;
        setVehicleDesiredSpeed(leadingVehicle, 0, false);
        return this.stoppedLeaderId;
    }

    /**
     * Restores the normal desired speed of the vehicle stopped by the dev
     * control.
     */
    resumeLeadingVehicle(): VehicleId | null {
        if (this.stoppedLeaderId === null) {
            return null;
        }

        const stoppedVehicle: VehicleRuntime | undefined = this.vehicles.get(
            this.stoppedLeaderId,
        );

        if (stoppedVehicle === undefined) {
            this.stoppedLeaderId = null;
            return null;
        }

        setVehicleDesiredSpeed(
            stoppedVehicle,
            stoppedVehicle.dynamics.normalDesiredSpeed,
            false,
        );
        const resumedVehicleId: VehicleId = this.stoppedLeaderId;
        this.stoppedLeaderId = null;
        return resumedVehicleId;
    }

    /**
     * Removes one vehicle or the complete fleet and clears interpolation state.
     */
    reset(vehicleId?: VehicleId): void {
        this.accumulatedSeconds = 0;

        if (vehicleId === undefined) {
            this.isPausedByUser = false;
            this.vehicles.clear();
            this.analytics.clear();
            this.congestion?.reset();
            this.laneChanges.forgetVehicle();
            this.vehiclesWaitingForRoute.clear();
            this.completedVehicles.clear();
            this.junctionCoordinator.reset();
            this.priorityWaits.clear();
            this.blockedExitAdmissionDenials = 0;
            this.deadlockBreakResolutions = 0;
            this.deadlockRecoveryAttempts = 0;
            this.priorityCycleResolutions = 0;
            this.resolvedDeadlocks = 0;
            this.successfulJunctionExits = 0;
            this.totalJunctionAdmissions = 0;
            this.rerouteCount = 0;
            this.gridlockCheckSeconds = 0;
            this.ringReleaseConnectionIds.clear();
            this.admittedVehicleIds = new Set();
            this.deadlockFirstObservedSecondsByKey.clear();
            this.deadlockGroupKeys.clear();
            this.physicalCollisionBlockerIdsByVehicle.clear();
            this.stoppedLeaderId = null;
            this.simulationSeconds = 0;
            this.trafficDiagnostics = createEmptyTrafficDiagnostics();
            return;
        }

        this.vehicles.delete(vehicleId);
        this.analytics.forgetVehicle(vehicleId);
        this.laneChanges.forgetVehicle(vehicleId);
        this.vehiclesWaitingForRoute.delete(vehicleId);
        this.completedVehicles.delete(vehicleId);
        this.physicalCollisionBlockerIdsByVehicle.delete(vehicleId);
        if (this.stoppedLeaderId === vehicleId) {
            this.stoppedLeaderId = null;
        }
    }

    /**
     * Returns junction throughput counters since the last complete reset.
     */
    getJunctionMetrics(): JunctionSimulationMetrics {
        return Object.freeze({
            blockedExitAdmissionDenials: this.blockedExitAdmissionDenials,
            courtesyAcceptedOffers:
                this.junctionCoordinator.getCourtesyDiagnostics()
                    .acceptedOffers,
            courtesyCompletedAgreements:
                this.junctionCoordinator.getCourtesyDiagnostics()
                    .completedAgreements,
            courtesyExpiredOrCancelledAgreements:
                this.junctionCoordinator.getCourtesyDiagnostics()
                    .expiredOrCancelledAgreements,
            courtesyOpportunities:
                this.junctionCoordinator.getCourtesyDiagnostics().opportunities,
            courtesyRejectedOffers:
                this.junctionCoordinator.getCourtesyDiagnostics()
                    .rejectedOffers,
            deadlockBreakResolutions: this.deadlockBreakResolutions,
            deadlockRecoveryAttempts: this.deadlockRecoveryAttempts,
            priorityCycleResolutions: this.priorityCycleResolutions,
            resolvedDeadlocks: this.resolvedDeadlocks,
            successfulJunctionExits: this.successfulJunctionExits,
            totalJunctionAdmissions: this.totalJunctionAdmissions,
            activeCourtesyAgreements:
                this.junctionCoordinator.getCourtesyDiagnostics()
                    .activeAgreements,
            eligibleCourtesyJunctionCount:
                this.junctionCoordinator.getCourtesyDiagnostics()
                    .eligibleJunctionCount,
        });
    }

    /**
     * Returns the lights and signals of every active vehicle by vehicle ID.
     *
     * The turn signal starts ahead of a left or right turn and runs until the
     * vehicle has left the junction.
     * Rendering reads this state and decides how each signal looks.
     */
    getVehicleSignals(): ReadonlyMap<VehicleId, VehicleSignalState> {
        const signals: Map<VehicleId, VehicleSignalState> = new Map();

        for (const runtime of this.vehicles.values()) {
            const vehicle: Vehicle = runtime.currentVehicle;

            if (
                vehicle.movementState === 'unavailable' ||
                vehicle.movementState === 'completed'
            ) {
                continue;
            }

            const turnSignal: TurnSignalSide | null =
                this.planVehicleTurnSignal(runtime);
            const isGratitudeFlashActive: boolean =
                runtime.gratitudeHazardFlashElapsedSeconds !== null &&
                turnSignal === null;

            signals.set(vehicle.id, {
                beacons: hasActiveBeacons(runtime.emergency),
                brakeLights:
                    vehicle.speed <= STANDSTILL_SPEED ||
                    runtime.previousVehicle.speed - vehicle.speed >
                        BRAKE_LIGHT_SPEED_DROP,
                hazardFlashElapsedSeconds: isGratitudeFlashActive
                    ? (runtime.gratitudeHazardFlashElapsedSeconds ?? undefined)
                    : undefined,
                headlightFlash: runtime.headlightFlashElapsedSeconds !== null,
                headlightFlashElapsedSeconds:
                    runtime.headlightFlashElapsedSeconds ?? undefined,
                headlights: true,
                hazardLights: isGratitudeFlashActive,
                tailLights: true,
                turnSignal,
            });
        }

        return signals;
    }

    private planVehicleTurnSignal(
        runtime: VehicleRuntime,
    ): TurnSignalSide | null {
        if (runtime.laneChange !== null) {
            return runtime.laneChange.direction;
        }
        if (runtime.isMakingRoom === true) return 'right';
        if (
            runtime.passedEmergencyId !== undefined ||
            runtime.emergency?.phase === 'turning'
        ) {
            return 'left';
        }

        const vehicle: Vehicle = runtime.currentVehicle;
        const currentPath: VehicleRoutePath | undefined =
            runtime.routePaths[runtime.routeStepIndex];
        const previousPath: VehicleRoutePath | undefined =
            runtime.routePaths[runtime.routeStepIndex - 1];
        const nextPath: VehicleRoutePath | undefined =
            runtime.routePaths[runtime.routeStepIndex + 1];

        if (currentPath === undefined) {
            return null;
        }

        if (currentPath.step.kind === 'connection') {
            return this.planConnectionTurnSignal(
                vehicle,
                currentPath.step.id,
                'inside',
                0,
            );
        }

        if (
            previousPath?.step.kind === 'connection' &&
            isTailInJunctionExit(vehicle)
        ) {
            return this.planConnectionTurnSignal(
                vehicle,
                previousPath.step.id,
                'exiting',
                0,
            );
        }

        return nextPath?.step.kind === 'connection'
            ? this.planConnectionTurnSignal(
                  vehicle,
                  nextPath.step.id,
                  'approaching',
                  Math.max(currentPath.metrics.length - vehicle.progress, 0),
              )
            : null;
    }

    private planConnectionTurnSignal(
        vehicle: Vehicle,
        connectionId: string,
        phase: 'approaching' | 'exiting' | 'inside',
        distanceToConnection: number,
    ): TurnSignalSide | null {
        const movement: LaneMovementType | undefined =
            this.getConnectionMovements().get(connectionId);

        return movement === undefined
            ? null
            : planTurnSignal({
                  distanceToConnection,
                  movement,
                  phase,
                  speed: vehicle.speed,
              });
    }

    private getConnectionMovements(): ReadonlyMap<string, LaneMovementType> {
        this.connectionMovements ??= new Map(
            this.graph.connections.map((connection) => [
                connection.id,
                connection.movement,
            ]),
        );
        return this.connectionMovements;
    }

    /**
     * Returns how many vehicles switched to a detour since the last complete
     * reset.
     */
    getRerouteCount(): number {
        return this.rerouteCount;
    }

    /**
     * Returns the latest periodic snapshot of vehicle blocking and deadlocks.
     */
    getTrafficDiagnostics(): TrafficSimulationDiagnostics {
        return Object.freeze({
            ...this.trafficDiagnostics,
            courtesy: this.junctionCoordinator.getCourtesyDiagnostics(),
        });
    }

    getTrafficSignalSnapshot(nodeId: string): TrafficSignalSnapshot | null {
        return this.trafficSignalRuntimes.get(nodeId)?.getSnapshot() ?? null;
    }

    getTrafficSignalNodeIds(): readonly string[] {
        return this.trafficSignalNodeIds;
    }

    /**
     * Returns the connections a vehicle gave up on while waiting on its current
     * lane.
     * Detours from that lane avoid them.
     */
    getAvoidedConnectionIds(vehicleId: VehicleId): ReadonlySet<string> {
        return new Set(this.vehicles.get(vehicleId)?.avoidedConnectionIds);
    }

    /**
     * Returns the latest deterministic state for one vehicle or the first
     * vehicle.
     */
    getVehicle(vehicleId?: VehicleId): Vehicle | null {
        if (vehicleId !== undefined) {
            return (
                this.vehicles.get(vehicleId)?.currentVehicle ??
                this.completedVehicles.get(vehicleId) ??
                null
            );
        }

        return (
            this.vehicles.values().next().value?.currentVehicle ??
            this.completedVehicles.values().next().value ??
            null
        );
    }

    /**
     * Returns a detached route snapshot, including its original destination.
     */
    getVehicleRoute(vehicleId: VehicleId): VehicleRoute | null {
        const route: VehicleRoute | null | undefined =
            this.vehicles.get(vehicleId)?.route;
        return route === null || route === undefined
            ? null
            : structuredClone(route);
    }

    /**
     * Returns the latest deterministic state for every vehicle.
     */
    getVehicles(): readonly Vehicle[] {
        return Object.freeze(
            [...this.vehicles.values()]
                .map((runtime) => runtime.currentVehicle)
                .filter((vehicle) => vehicle.movementState !== 'unavailable'),
        );
    }

    /**
     * Returns how many vehicles have completed and left the active simulation.
     */
    getCompletedVehicleCount(): number {
        return this.completedVehicles.size;
    }

    /**
     * Returns elapsed simulation time, excluding wall-clock time while paused.
     */
    getSimulationTimeSeconds(): number {
        return this.simulationSeconds;
    }

    /**
     * Returns the net longitudinal gap from one active vehicle to its leader.
     */
    getFollowingGap(followerId: VehicleId, leaderId: VehicleId): number | null {
        const follower: VehicleRuntime | undefined =
            this.vehicles.get(followerId);
        const leader: VehicleRuntime | undefined = this.vehicles.get(leaderId);

        if (follower === undefined || leader === undefined) {
            return null;
        }

        const distance: number | null = getDistanceToVehicleAhead(
            follower,
            leader,
        );

        return distance === null
            ? null
            : distance -
                  (follower.currentVehicle.length +
                      leader.currentVehicle.length) /
                      2;
    }

    /**
     * Returns render states interpolated between the two latest fixed steps.
     */
    getInterpolatedVehicles(): readonly Vehicle[] {
        return this.getInterpolatedVehiclesAt(
            this.accumulatedSeconds / this.fixedStepSeconds,
        );
    }

    /**
     * Returns render states at a selected fraction between the latest fixed
     * steps.
     */
    getInterpolatedVehiclesAt(progress: number): readonly Vehicle[] {
        const normalizedProgress: number = Math.min(1, Math.max(0, progress));

        return Object.freeze(
            [...this.vehicles.values()]
                .map((runtime) =>
                    interpolateVehicle(runtime, normalizedProgress),
                )
                .filter((vehicle) => vehicle.movementState !== 'unavailable'),
        );
    }

    /**
     * Returns the current fixed-step progress used by rendering interpolation.
     */
    getInterpolationProgress(): number {
        return this.accumulatedSeconds / this.fixedStepSeconds;
    }

    /**
     * Reports whether one route or the complete fleet remains valid.
     */
    isRouteValid(graph: LaneGraph, vehicleId?: VehicleId): boolean {
        const runtimes: readonly VehicleRuntime[] =
            vehicleId === undefined
                ? [...this.vehicles.values()]
                : [this.vehicles.get(vehicleId)].filter(
                      (runtime): runtime is VehicleRuntime =>
                          runtime !== undefined,
                  );

        return (
            runtimes.length > 0 &&
            runtimes.every(
                (runtime) =>
                    runtime.route !== null &&
                    resolveVehicleRoutePaths(graph, runtime.route).length ===
                        runtime.route.steps.length,
            )
        );
    }

    private createVehicleDynamics(
        vehicleId: VehicleId,
        desiredSpeed: number,
        vehicleTypeId?: VehicleTypeId,
    ): VehicleDynamics {
        const normalDesiredSpeed: number = Math.max(desiredSpeed, 0);
        const dimensions: VehicleDimensions =
            vehicleTypeId === undefined
                ? (this.legacyVehicleDimensions ??
                  getVehicleTypeDimensions(this.defaultVehicleTypeId))
                : getVehicleTypeDimensions(vehicleTypeId);

        return {
            comfortableBrakingDeceleration: this.comfortableBrakingDeceleration,
            desiredSpeed: normalDesiredSpeed,
            length: dimensions.length,
            maximumAcceleration: this.maximumAcceleration,
            minimumFollowingGap: this.minimumFollowingGap,
            normalDesiredSpeed,
            reactionDelaySeconds: calculateReactionDelay(
                vehicleId,
                this.minimumReactionDelaySeconds,
                this.maximumReactionDelaySeconds,
            ),
            width: dimensions.width,
        };
    }

    /**
     * Moves a vehicle to the lane that lies under it after a road edit.
     *
     * Decisions that refer to the previous lanes are made again.
     */
    private relocateVehicle(
        runtime: VehicleRuntime,
        nextDestination: RoutingLanePosition | undefined,
        wasWaitingForRoute: boolean,
        previousGraph: LaneGraph,
        nextGraph: LaneGraph,
        match: 'exact' | 'nearest' = 'exact',
    ): boolean {
        const relocatedRoute: ReconciledVehicleRoute | null =
            relocateVehicleRoute(
                runtime.currentVehicle,
                nextDestination,
                nextGraph,
                match,
            );

        return (
            relocatedRoute !== null &&
            this.restoreVehicleRuntime(
                {
                    ...runtime,
                    autonomousIntentRouteStepIndex: 0,
                    isAutomaticMandatoryTurnIntent: false,
                    mandatoryTurnIntent: null,
                    overtaking: null,
                },
                relocatedRoute,
                wasWaitingForRoute,
                previousGraph,
                null,
            )
        );
    }

    private restoreVehicleRuntime(
        runtime: VehicleRuntime,
        restoredRoute: ReconciledVehicleRoute,
        wasWaitingForRoute: boolean,
        previousGraph: LaneGraph,
        previousStopDistance: number | null,
    ): boolean {
        const vehicle: Vehicle = runtime.currentVehicle;
        const routePaths: readonly VehicleRoutePath[] =
            resolveVehicleRoutePaths(this.graph, restoredRoute.route);

        if (routePaths.length !== restoredRoute.route.steps.length) {
            return false;
        }

        const restoredRuntime: VehicleRuntime = createVehicleRuntime(
            vehicle.id,
            restoredRoute.route,
            routePaths,
            runtime.dynamics,
            restoredRoute.initialDistance,
            vehicle.speed,
            vehicle.vehicleTypeId,
        );
        for (const connectionId of runtime.avoidedConnectionIds) {
            restoredRuntime.avoidedConnectionIds.add(connectionId);
        }
        if (
            runtime.completedStopConnectionId !== null &&
            previousStopDistance !== null &&
            this.hasSameCompletedStopApproach(
                runtime,
                restoredRuntime,
                runtime.completedStopConnectionId,
                previousGraph,
                previousStopDistance,
            )
        ) {
            restoredRuntime.completedStopConnectionId =
                runtime.completedStopConnectionId;
        }
        restoredRuntime.gratitudeHazardFlashElapsedSeconds =
            runtime.gratitudeHazardFlashElapsedSeconds;
        restoredRuntime.headlightFlashElapsedSeconds =
            runtime.headlightFlashElapsedSeconds;
        restoredRuntime.isGratitudePending = runtime.isGratitudePending;
        restoredRuntime.mandatoryTurnIntent = runtime.mandatoryTurnIntent;
        restoredRuntime.isAutomaticMandatoryTurnIntent =
            runtime.isAutomaticMandatoryTurnIntent;
        restoredRuntime.autonomousIntentRouteStepIndex =
            runtime.autonomousIntentRouteStepIndex;
        // A pass that started before the edit still has to be finished.
        restoredRuntime.overtaking =
            runtime.overtaking === null ? null : { ...runtime.overtaking };
        restoredRuntime.overtakingRetrySeconds = runtime.overtakingRetrySeconds;
        restoredRuntime.mandatoryTurnRetrySeconds =
            runtime.mandatoryTurnRetrySeconds;
        restoredRuntime.discretionaryLaneChangeCooldownSeconds =
            runtime.discretionaryLaneChangeCooldownSeconds;
        restoredRuntime.departureHoldSeconds = runtime.departureHoldSeconds;
        restoredRuntime.departureSpeed = runtime.departureSpeed;
        restoredRuntime.isArrivalHeld = runtime.isArrivalHeld;
        restoredRuntime.reactionDelayRemainingSeconds =
            runtime.reactionDelayRemainingSeconds;
        restoredRuntime.standstillSeconds = runtime.standstillSeconds;
        if (
            restoredRoute.shouldPause ||
            this.isPausedByUser ||
            (vehicle.movementState === 'paused' && !wasWaitingForRoute)
        ) {
            restorePausedVehicleRuntime(restoredRuntime);
            // A user pause stores the speed to resume with. Rebuilding the
            // runtime must not discard it, or resuming would start from rest.
            if (!restoredRoute.shouldPause && !wasWaitingForRoute) {
                restoredRuntime.speedBeforeUserPause =
                    runtime.speedBeforeUserPause;
            }
        }
        if (restoredRoute.shouldPause) {
            this.vehiclesWaitingForRoute.add(vehicle.id);
        }
        this.vehicles.set(vehicle.id, restoredRuntime);
        return true;
    }

    /**
     * Continues a lane change after a network edit.
     *
     * When the edit cuts the maneuver, the vehicle joins the nearest lane or
     * junction path instead. It leaves the simulation when there is none.
     */
    private restoreExecutingLaneChange(
        runtime: VehicleRuntime,
        maneuver: VehicleLaneChange,
        nextDestination: RoutingLanePosition | undefined,
        previousGraph: LaneGraph,
        nextGraph: LaneGraph,
    ): void {
        const { id } = runtime.currentVehicle;
        const relocatedRuntime: VehicleRuntime | null = relocateLaneChange(
            runtime,
            maneuver,
            nextDestination,
            previousGraph,
            nextGraph,
        );
        if (relocatedRuntime !== null) {
            this.vehicles.set(id, relocatedRuntime);
            return;
        }

        this.laneChanges.recordEditCancellation(id);
        if (
            !this.relocateVehicle(
                runtime,
                nextDestination,
                false,
                previousGraph,
                nextGraph,
                'nearest',
            )
        ) {
            this.forgetRemovedVehicle(id);
        }
    }

    private hasSameCompletedStopApproach(
        previousRuntime: VehicleRuntime,
        restoredRuntime: VehicleRuntime,
        connectionId: string,
        previousGraph: LaneGraph,
        previousStopDistance: number,
    ): boolean {
        const previousLanePath: VehicleRoutePath | undefined =
            previousRuntime.routePaths[previousRuntime.routeStepIndex];
        const previousConnectionPath: VehicleRoutePath | undefined =
            previousRuntime.routePaths[previousRuntime.routeStepIndex + 1];
        const restoredLanePath: VehicleRoutePath | undefined =
            restoredRuntime.routePaths[restoredRuntime.routeStepIndex];
        const restoredConnectionPath: VehicleRoutePath | undefined =
            restoredRuntime.routePaths[restoredRuntime.routeStepIndex + 1];

        return (
            previousLanePath?.step.kind === 'lane' &&
            previousConnectionPath?.step.kind === 'connection' &&
            previousConnectionPath.step.id === connectionId &&
            restoredLanePath?.step.kind === 'lane' &&
            restoredLanePath.step.id === previousLanePath.step.id &&
            restoredConnectionPath?.step.kind === 'connection' &&
            restoredConnectionPath.step.id === connectionId &&
            areSameLaneGeometry(
                previousGraph.lanes.find(
                    (lane) => lane.id === previousLanePath.step.id,
                )?.centerline,
                this.graph.lanes.find(
                    (lane) => lane.id === restoredLanePath.step.id,
                )?.centerline,
            ) &&
            areSameConnectionGeometry(
                previousGraph,
                this.graph,
                connectionId,
            ) &&
            Math.abs(
                previousStopDistance -
                    this.getCompletedStopDistance(connectionId),
            ) <= DISTANCE_EPSILON
        );
    }

    /**
     * Holds a vehicle that cannot continue after a road edit, or removes it when
     * its road is gone.
     */
    private retainOrRemoveVehicle(
        runtime: VehicleRuntime,
        previousGraph: LaneGraph,
        nextGraph: LaneGraph,
    ): void {
        const vehicle: Vehicle = runtime.currentVehicle;
        if (!isVehicleRoadRemoved(vehicle, previousGraph, nextGraph)) {
            this.retainWaitingVehicle(runtime, previousGraph);
            return;
        }

        this.forgetRemovedVehicle(vehicle.id);
    }

    /**
     * Clears state that refers to a vehicle left out after a road edit.
     */
    private forgetRemovedVehicle(vehicleId: VehicleId): void {
        this.laneChanges.forgetVehicle(vehicleId);
        if (this.stoppedLeaderId === vehicleId) {
            this.stoppedLeaderId = null;
        }
    }

    private retainWaitingVehicle(
        runtime: VehicleRuntime,
        previousGraph: LaneGraph = this.graph,
    ): void {
        const currentLaneId: string | undefined =
            runtime.currentVehicle.path?.kind === 'lane'
                ? runtime.currentVehicle.path.id
                : undefined;
        const waitingLane: Lane | undefined =
            currentLaneId === undefined
                ? undefined
                : previousGraph.lanes.find((lane) => lane.id === currentLaneId);
        const waitingLaneGeometry: readonly RoadPoint[] | null =
            runtime.waitingLaneGeometry ??
            (waitingLane === undefined
                ? null
                : Object.freeze(
                      waitingLane.centerline.map((point) =>
                          Object.freeze({ ...point }),
                      ),
                  ));
        const stoppedVehicle: Vehicle = Object.freeze({
            ...runtime.currentVehicle,
            movementState: 'paused',
            speed: 0,
        });
        this.vehicles.set(stoppedVehicle.id, {
            ...runtime,
            laneChange: null,
            waitingLaneGeometry,
            currentVehicle: stoppedVehicle,
            previousVehicle: stoppedVehicle,
        });
        this.vehiclesWaitingForRoute.add(stoppedVehicle.id);
    }

    private findLeadingVehicle(): VehicleRuntime | null {
        let leadingVehicle: VehicleRuntime | null = null;

        for (const candidate of this.vehicles.values()) {
            if (!isActiveVehicle(candidate)) {
                continue;
            }

            if (
                leadingVehicle !== null &&
                !isVehicleRouteShared(leadingVehicle, candidate)
            ) {
                continue;
            }

            if (
                leadingVehicle === null ||
                getVehicleRouteDistance(candidate) >
                    getVehicleRouteDistance(leadingVehicle)
            ) {
                leadingVehicle = candidate;
            }
        }

        return leadingVehicle;
    }

    private canSpawnOnUnreservedLanes(
        routePaths: readonly VehicleRoutePath[],
    ): boolean {
        const reservations: readonly LaneChangeReservation[] =
            collectLaneChangeReservations(this.vehicles.values());
        if (reservations.length === 0) return true;
        if (routePaths.length === 0) return false;
        const reservedLaneIds: ReadonlySet<string> = new Set(
            reservations.flatMap((reservation) => reservation.laneIds),
        );
        return routePaths.every(
            (path) =>
                path.step.kind !== 'lane' || !reservedLaneIds.has(path.step.id),
        );
    }

    private canSpawnVehicle(
        runtime: VehicleRuntime,
        vehicleId: VehicleId,
    ): boolean {
        for (const candidate of this.vehicles.values()) {
            if (candidate.currentVehicle.id === vehicleId) {
                continue;
            }

            const runtimeFootprint: VehicleFootprint | null =
                createVehicleFootprint(runtime.currentVehicle);
            const candidateFootprint: VehicleFootprint | null =
                createVehicleFootprint(candidate.currentVehicle);

            if (
                runtimeFootprint !== null &&
                candidateFootprint !== null &&
                isVehicleFootprintOverlapping(
                    runtimeFootprint,
                    candidateFootprint,
                )
            ) {
                return false;
            }

            const distanceToCandidate: number | null =
                getDistanceToVehicleAhead(runtime, candidate);
            const distanceToRuntime: number | null = getDistanceToVehicleAhead(
                candidate,
                runtime,
            );

            if (
                distanceToCandidate !== null &&
                distanceToCandidate <
                    getRequiredVehicleCenterDistance(
                        runtime.currentVehicle,
                        candidate.currentVehicle,
                    )
            ) {
                return false;
            }

            if (
                distanceToRuntime !== null &&
                distanceToRuntime <
                    getRequiredVehicleCenterDistance(
                        candidate.currentVehicle,
                        runtime.currentVehicle,
                    )
            ) {
                return false;
            }
        }

        return true;
    }

    private *getCurrentVehicles(): Iterable<Vehicle> {
        for (const { currentVehicle } of this.vehicles.values()) {
            yield currentVehicle;
        }
    }

    private advanceFixedStepForVehicles(): void {
        this.simulationSeconds += this.fixedStepSeconds;
        this.congestion?.advance(
            this.getCurrentVehicles(),
            this.fixedStepSeconds,
        );
        for (const runtime of this.trafficSignalRuntimes.values()) {
            runtime.advance(this.fixedStepSeconds);
        }
        this.advanceCourtesySignalTimers();
        this.updateReactionDelays();
        this.laneChanges.prepareMandatoryTurnLaneChanges();
        this.laneChanges.prepareTrafficDistributionLaneChanges();
        this.laneChanges.prepareDiscretionaryOvertakes();

        const plans: Map<VehicleId, VehicleStepPlan> =
            this.emergencyTraffic.prepareStep();
        const visitingVehicleIds: Set<VehicleId> = new Set();
        const junctionStopDistances: ReadonlyMap<VehicleId, number> =
            this.createJunctionStopDistances();
        this.holdWaitingPriorityVehicles(plans, junctionStopDistances);
        const laneChangeContext = createLaneChangeFollowingContext(
            this.graph,
            this.vehicles,
            this.fixedStepSeconds,
        );

        const pathIndex: VehiclePathIndex = createVehiclePathIndex(
            this.getLaneRuntimes(),
        );
        for (const runtime of this.vehicles.values()) {
            if (runtime.currentVehicle.movementState !== 'running') {
                continue;
            }

            calculateVehicleStepPlan(
                runtime,
                pathIndex,
                this.fixedStepSeconds,
                plans,
                visitingVehicleIds,
                junctionStopDistances,
                laneChangeContext,
            );
        }

        this.resolvePhysicalVehicleCollisions(plans);

        const completedVehicleIds: VehicleId[] = [];

        for (const runtime of this.vehicles.values()) {
            const plan: VehicleStepPlan | undefined = plans.get(
                runtime.currentVehicle.id,
            );

            const pathsBeforeStep: readonly VehicleRoutePath[] =
                runtime.routePaths;
            const indexBeforeStep: number = runtime.routeStepIndex;

            if (plan === undefined) {
                this.analytics.recordStep(
                    runtime,
                    0,
                    this.fixedStepSeconds,
                    pathsBeforeStep,
                    indexBeforeStep,
                );
                continue;
            }

            if (
                runtime.laneChange === null ||
                runtime.laneChange.phase === 'signaling'
            ) {
                this.recordJunctionProgress(runtime, plan.travelDistance);
            }
            runtime.previousVehicle = runtime.currentVehicle;
            runtime.currentVehicle =
                runtime.laneChange === null
                    ? this.advanceVehicleByDistance(
                          runtime,
                          runtime.currentVehicle,
                          plan.travelDistance,
                          plan.nextSpeed,
                      )
                    : runtime.laneChange.phase === 'signaling'
                      ? this.advanceLaneChangeSignal(
                            runtime,
                            plan.travelDistance,
                            plan.nextSpeed,
                        )
                      : this.advanceLaneChange(
                            runtime,
                            plan.travelDistance,
                            plan.nextSpeed,
                        );
            this.updateCompletedStopState(runtime);
            this.analytics.recordStep(
                runtime,
                plan.travelDistance,
                this.fixedStepSeconds,
                pathsBeforeStep,
                indexBeforeStep,
            );

            if (runtime.currentVehicle.movementState === 'completed') {
                completedVehicleIds.push(runtime.currentVehicle.id);
                this.completedVehicles.set(
                    runtime.currentVehicle.id,
                    runtime.currentVehicle,
                );
            }
        }

        for (const vehicleId of this.emergencyTraffic.finishStep()) {
            const runtime: VehicleRuntime | undefined =
                this.vehicles.get(vehicleId);
            if (runtime === undefined) continue;
            runtime.currentVehicle = completeVehicle(runtime.currentVehicle);
            completedVehicleIds.push(vehicleId);
            this.completedVehicles.set(vehicleId, runtime.currentVehicle);
        }
        this.laneChanges.activateReadyLaneChanges();
        this.rerouteWaitingVehicles(plans);

        this.updateTurningOff();
        for (const vehicleId of completedVehicleIds) {
            const runtime: VehicleRuntime | undefined =
                this.vehicles.get(vehicleId);
            if (runtime !== undefined) this.startTurningOff(runtime);
            this.vehicles.delete(vehicleId);
            this.laneChanges.forgetVehicle(vehicleId);
            this.analytics.completeTrip(vehicleId, this.simulationSeconds);
        }
        this.analytics.finishStep(this.simulationSeconds);

        this.refreshTrafficDiagnostics();
    }

    private createJunctionStateForRuntime(
        runtime: VehicleRuntime,
    ): JunctionVehicleState | null {
        const nextPath: VehicleRoutePath | undefined =
            runtime.routePaths[runtime.routeStepIndex + 1];

        const state: JunctionVehicleState | null = createJunctionVehicleState(
            runtime,
            nextPath?.step.kind === 'connection'
                ? this.getApproachControl(nextPath.step.id)
                : null,
        );
        return state === null ? null : this.applySignalAdmission(state);
    }

    private getApproachControl(connectionId: string): TrafficSignType | null {
        const nodeId: string | undefined =
            this.trafficSignalNodeByConnectionId.get(connectionId);
        return nodeId !== undefined && this.trafficSignalRuntimes.has(nodeId)
            ? null
            : this.junctionCoordinator.getApproachControl(connectionId);
    }

    private applySignalAdmission(
        state: JunctionVehicleState,
    ): JunctionVehicleState {
        if (state.isInConnection) {
            return state;
        }

        const nodeId: string | undefined =
            this.trafficSignalNodeByConnectionId.get(state.connectionId);
        const runtime: TrafficSignalRuntime | undefined =
            nodeId === undefined
                ? undefined
                : this.trafficSignalRuntimes.get(nodeId);
        if (runtime === undefined) {
            return state;
        }

        const indication: TrafficSignalIndication = runtime.getIndication(
            state.connectionId,
        );
        const signalSnapshot: TrafficSignalSnapshot | null =
            runtime.getSnapshot();
        return {
            ...state,
            signalAdmission: resolveTrafficSignalAdmission(
                indication,
                state.approachDistance ?? 0,
                state.speed ?? 0,
                this.comfortableBrakingDeceleration,
                this.getYieldStopDistance(state.connectionId),
                runtime.getMovementPermission(state.connectionId),
                {
                    controllerRightOnRedPolicy:
                        runtime.getController().rightOnRedPolicy,
                    hasCompletedStop: state.hasCompletedStop === true,
                    interval: signalSnapshot?.interval ?? 'all-red',
                    movement: this.getConnectionMovements().get(
                        state.connectionId,
                    ),
                    movementRightOnRedPolicy:
                        runtime.getMovementRightOnRedPolicy(state.connectionId),
                    regionalRightOnRedPolicy:
                        this.simulationOptions.rightOnRedPolicy ?? 'prohibited',
                },
            ),
        };
    }

    private isRightOnRedStopRequired(connectionId: string): boolean {
        const nodeId: string | undefined =
            this.trafficSignalNodeByConnectionId.get(connectionId);
        const runtime: TrafficSignalRuntime | undefined =
            nodeId === undefined
                ? undefined
                : this.trafficSignalRuntimes.get(nodeId);
        return (
            runtime !== undefined &&
            runtime.getIndication(connectionId) === 'red' &&
            runtime.getMovementPermission(connectionId) !== 'prohibited' &&
            this.getConnectionMovements().get(connectionId) === 'right' &&
            isRightOnRedAllowed(
                this.simulationOptions.rightOnRedPolicy ?? 'prohibited',
                runtime.getController().rightOnRedPolicy,
                runtime.getMovementRightOnRedPolicy(connectionId),
            )
        );
    }

    /**
     * Refreshes bounded, periodic diagnostics for persistent cyclic blocking.
     */
    private refreshTrafficDiagnostics(): void {
        this.gridlockCheckSeconds += this.fixedStepSeconds;

        if (
            this.gridlockCheckSeconds + DISTANCE_EPSILON <
            GRIDLOCK_CHECK_INTERVAL_SECONDS
        ) {
            return;
        }

        this.gridlockCheckSeconds = 0;
        this.releaseLaneRings();

        const dependenciesByVehicleId: ReadonlyMap<
            VehicleId,
            readonly VehicleBlockingDependency[]
        > = this.createBlockingDependencies();
        const stalledRuntimes: readonly VehicleRuntime[] = [
            ...this.vehicles.values(),
        ].filter(
            (runtime) =>
                runtime.currentVehicle.movementState === 'running' &&
                runtime.currentVehicle.speed <= STANDSTILL_SPEED,
        );
        const detectedGroups = findGridlockGroups(
            stalledRuntimes.map((runtime) => ({
                dependencies:
                    dependenciesByVehicleId.get(runtime.currentVehicle.id) ??
                    [],
                id: runtime.currentVehicle.id,
                isRunning: true,
                standstillSeconds: runtime.standstillSeconds,
            })),
            DEFAULT_GRIDLOCK_STANDSTILL_SECONDS,
        );
        const activeGroupKeys: Set<string> = new Set(
            detectedGroups.map(getDeadlockGroupKey),
        );
        const previousDeadlockGroupKeys: readonly string[] = [
            ...this.deadlockGroupKeys,
        ];

        for (const groupKey of previousDeadlockGroupKeys) {
            if (!activeGroupKeys.has(groupKey)) {
                this.deadlockGroupKeys.delete(groupKey);
                this.resolvedDeadlocks += 1;
            }
        }

        for (const groupKey of this.deadlockFirstObservedSecondsByKey.keys()) {
            if (!activeGroupKeys.has(groupKey)) {
                this.deadlockFirstObservedSecondsByKey.delete(groupKey);
            }
        }

        const deadlockGroups: TrafficDeadlockGroup[] = [];

        for (const group of detectedGroups) {
            const groupKey: string = getDeadlockGroupKey(group);
            const firstObservedSeconds: number =
                this.deadlockFirstObservedSecondsByKey.get(groupKey) ??
                this.simulationSeconds;
            this.deadlockFirstObservedSecondsByKey.set(
                groupKey,
                firstObservedSeconds,
            );
            const durationSeconds: number =
                this.simulationSeconds - firstObservedSeconds;

            if (
                durationSeconds + DISTANCE_EPSILON <
                GRIDLOCK_PERSISTENCE_SECONDS
            ) {
                continue;
            }

            this.deadlockGroupKeys.add(groupKey);
            deadlockGroups.push(
                Object.freeze({
                    dependencies: Object.freeze([...group.dependencies]),
                    durationSeconds,
                    vehicleIds: Object.freeze([...group.vehicleIds]),
                }),
            );
        }

        this.trafficDiagnostics = createTrafficDiagnostics(
            this.vehicles,
            dependenciesByVehicleId,
            deadlockGroups,
            this.junctionCoordinator.getCourtesyDiagnostics(),
            this.deadlockRecoveryAttempts,
            this.resolvedDeadlocks,
            this.getReceivingLaneWaitingDistance,
        );
    }

    /**
     * Lets the first vehicles of a ring of full lanes move together.
     */
    private releaseLaneRings(): void {
        for (const runtime of findLaneRingLeaders(
            this.vehicles,
            this.getReceivingLaneWaitingDistance,
        )) {
            this.ringReleaseConnectionIds.set(
                runtime.currentVehicle.id,
                runtime.routePaths[runtime.routeStepIndex + 1].step.id,
            );
        }
    }

    /**
     * Returns the released connections and forgets the vehicles that entered
     * them, changed their route, or left the simulation.
     */
    private getRingReleaseConnectionIds(): ReadonlySet<string> {
        for (const [vehicleId, connectionId] of this.ringReleaseConnectionIds) {
            const runtime: VehicleRuntime | undefined =
                this.vehicles.get(vehicleId);

            if (
                runtime?.routePaths[runtime.routeStepIndex + 1]?.step.id !==
                connectionId
            ) {
                this.ringReleaseConnectionIds.delete(vehicleId);
            }
        }

        return new Set(this.ringReleaseConnectionIds.values());
    }

    /**
     * Collects direct vehicle dependencies without searching the full network.
     */
    private createBlockingDependencies(): ReadonlyMap<
        VehicleId,
        readonly VehicleBlockingDependency[]
    > {
        const stalledRuntimes: readonly VehicleRuntime[] = [
            ...this.vehicles.values(),
        ].filter(
            (runtime) =>
                runtime.currentVehicle.movementState === 'running' &&
                runtime.currentVehicle.speed <= STANDSTILL_SPEED,
        );
        const stalledIds: ReadonlySet<VehicleId> = new Set(
            stalledRuntimes.map((runtime) => runtime.currentVehicle.id),
        );
        const junctionStates: JunctionVehicleState[] = [];
        const dependenciesByVehicleId: Map<
            VehicleId,
            readonly VehicleBlockingDependency[]
        > = new Map();

        for (const runtime of this.vehicles.values()) {
            const state: JunctionVehicleState | null =
                this.createJunctionStateForRuntime(runtime);

            if (state !== null) junctionStates.push(state);
        }
        // As in the admission, a vehicle behind the first one of its lane
        // neither waits for others at the junction nor makes them wait.
        const statesByVehicleId: ReadonlyMap<VehicleId, JunctionVehicleState> =
            new Map(
                [
                    ...getFrontmostApproachingVehicles(junctionStates),
                    ...junctionStates.filter((state) => state.isInConnection),
                ]
                    .filter(({ id }) => stalledIds.has(id))
                    .map((state) => [state.id, state]),
            );

        const pathIndex: VehiclePathIndex = createVehiclePathIndex(
            this.getLaneRuntimes(),
        );
        for (const runtime of stalledRuntimes) {
            const dependencies: Map<string, VehicleBlockingDependency> =
                new Map();
            const vehicleId: VehicleId = runtime.currentVehicle.id;
            const leader: VehicleLeader | null = findLeader(runtime, pathIndex);

            if (
                leader !== null &&
                stalledIds.has(leader.runtime.currentVehicle.id)
            ) {
                addBlockingDependency(
                    dependencies,
                    leader.runtime.currentVehicle.id,
                    'route-leader',
                );
            }

            for (const blockerId of this.physicalCollisionBlockerIdsByVehicle.get(
                vehicleId,
            ) ?? []) {
                if (stalledIds.has(blockerId)) {
                    addBlockingDependency(
                        dependencies,
                        blockerId,
                        'physical-conflict',
                    );
                }
            }

            const targetLaneId: string | null =
                getApproachingTargetLaneId(runtime);

            if (targetLaneId !== null) {
                const receivingLane: ReceivingLaneCheck = checkReceivingLane(
                    runtime,
                    targetLaneId,
                    this.vehicles,
                    this.getReceivingLaneWaitingDistance,
                );

                if (
                    !receivingLane.hasCapacity &&
                    receivingLane.blocker !== null &&
                    stalledIds.has(receivingLane.blocker.currentVehicle.id)
                ) {
                    addBlockingDependency(
                        dependencies,
                        receivingLane.blocker.currentVehicle.id,
                        'receiving-lane',
                    );
                }
            }

            const state: JunctionVehicleState | undefined =
                statesByVehicleId.get(vehicleId);

            if (state !== undefined && !state.isInConnection) {
                for (const other of statesByVehicleId.values()) {
                    if (
                        other.id !== state.id &&
                        this.junctionCoordinator.yieldsTo(state, other)
                    ) {
                        addBlockingDependency(
                            dependencies,
                            other.id,
                            'junction-priority',
                        );
                    }
                }
            }

            dependenciesByVehicleId.set(
                vehicleId,
                Object.freeze(
                    [...dependencies.values()].sort(
                        compareBlockingDependencies,
                    ),
                ),
            );
        }

        return dependenciesByVehicleId;
    }

    /**
     * Advances driver reaction timers once before calculating the step plans.
     */
    private updateReactionDelays(): void {
        const pathIndex: VehiclePathIndex = createVehiclePathIndex(
            this.getLaneRuntimes(),
        );
        for (const runtime of this.vehicles.values()) {
            if (runtime.currentVehicle.movementState !== 'running') {
                continue;
            }

            const isJoiningRoad: boolean = runtime.departureHoldSeconds > 0;
            runtime.departureHoldSeconds = Math.max(
                0,
                runtime.departureHoldSeconds - this.fixedStepSeconds,
            );
            if (
                isJoiningRoad &&
                runtime.departureHoldSeconds === 0 &&
                runtime.departureSpeed !== undefined
            ) {
                runtime.currentVehicle = Object.freeze({
                    ...runtime.currentVehicle,
                    speed: runtime.departureSpeed,
                });
            }
            const leader: VehicleLeader | null = findLeader(runtime, pathIndex);

            if (leader === null) {
                continue;
            }

            const hasLeaderStartedMoving: boolean =
                leader.runtime.currentVehicle.speed > DISTANCE_EPSILON &&
                leader.runtime.previousVehicle.speed <= DISTANCE_EPSILON;

            if (
                hasLeaderStartedMoving &&
                runtime.reactionDelayRemainingSeconds <= DISTANCE_EPSILON
            ) {
                runtime.reactionDelayRemainingSeconds =
                    runtime.dynamics.reactionDelaySeconds;
            }

            if (runtime.reactionDelayRemainingSeconds > DISTANCE_EPSILON) {
                runtime.reactionDelayRemainingSeconds = Math.max(
                    0,
                    runtime.reactionDelayRemainingSeconds -
                        this.fixedStepSeconds,
                );
            }
        }
    }

    /**
     * Sends drivers that stood still for too long onto a detour.
     */
    private rerouteWaitingVehicles(
        plans: ReadonlyMap<VehicleId, VehicleStepPlan>,
    ): void {
        for (const runtime of this.vehicles.values()) {
            if (
                runtime.mandatoryTurnIntent !== null &&
                !runtime.isAutomaticMandatoryTurnIntent
            ) {
                continue;
            }
            if (
                !plans.has(runtime.currentVehicle.id) ||
                hasActiveBeacons(runtime.emergency)
            ) {
                continue;
            }

            const vehicle: Vehicle = runtime.currentVehicle;

            if (
                vehicle.movementState !== 'running' ||
                vehicle.speed > STANDSTILL_SPEED ||
                vehicle.desiredSpeed <= DISTANCE_EPSILON
            ) {
                runtime.standstillSeconds = 0;
                continue;
            }

            const signalAdmission: TrafficSignalAdmission | undefined =
                this.createJunctionStateForRuntime(runtime)?.signalAdmission;
            if (
                signalAdmission === 'stopped' ||
                signalAdmission === 'right-on-red'
            ) {
                runtime.standstillSeconds = 0;
                continue;
            }

            runtime.standstillSeconds += this.fixedStepSeconds;

            if (
                runtime.standstillSeconds + DISTANCE_EPSILON >=
                this.rerouteWaitSeconds
            ) {
                this.tryRerouteWaitingVehicle(runtime);
            }
        }
    }

    private tryRerouteWaitingVehicle(runtime: VehicleRuntime): void {
        // A detour would lead a bus or a truck off the highway.
        if (isHeavyVehicle(runtime.currentVehicle.vehicleTypeId)) {
            runtime.standstillSeconds = 0;
            return;
        }

        const currentPath: VehicleRoutePath | undefined =
            runtime.routePaths[runtime.routeStepIndex];
        const nextPath: VehicleRoutePath | undefined =
            runtime.routePaths[runtime.routeStepIndex + 1];

        // Only a driver still on a lane can choose another turn.
        // A vehicle inside a connection is committed to it.
        if (
            currentPath?.step.kind !== 'lane' ||
            nextPath?.step.kind !== 'connection'
        ) {
            runtime.standstillSeconds = 0;
            return;
        }

        // An executing trajectory owns the route until it completes.
        if (runtime.laneChange?.phase === 'executing') {
            runtime.standstillSeconds = Math.max(
                this.rerouteWaitSeconds - REROUTE_RECHECK_SECONDS,
                0,
            );
            return;
        }

        const leader: VehicleLeader | null = findLeader(
            runtime,
            createVehiclePathIndex(this.getLaneRuntimes()),
        );
        const previousPath: VehicleRoutePath | undefined =
            runtime.routePaths[runtime.routeStepIndex - 1];

        // A follower waits for its leader and cannot pass it on the same lane.
        // A vehicle whose tail is still in the previous junction must keep that
        // connection in its route, so the coordinator still sees the occupied
        // space; a detour route starts at the current lane.
        if (
            (leader?.runtime.currentVehicle.path?.kind === 'lane' &&
                leader.runtime.currentVehicle.path.id ===
                    currentPath.step.id) ||
            (previousPath?.step.kind === 'connection' &&
                isTailInJunctionExit(runtime.currentVehicle))
        ) {
            runtime.standstillSeconds = Math.max(
                this.rerouteWaitSeconds - REROUTE_RECHECK_SECONDS,
                0,
            );
            return;
        }

        runtime.avoidedConnectionIds.add(nextPath.step.id);
        for (const connectionId of this.transientConnectionIds) {
            runtime.avoidedConnectionIds.add(connectionId);
        }
        const laneStartOffset: number = getLaneStartOffset(runtime);
        const detour: CalculatedRoute | null = findVehicleDetour(this.graph, {
            avoidedConnectionIds: runtime.avoidedConnectionIds,
            current: {
                distance: runtime.currentVehicle.progress + laneStartOffset,
                laneId: currentPath.step.id,
            },
            destination: runtime.route?.destination,
            exitLanes: this.getExitLanes(),
            searchOptions: this.getTripRouteOptions(),
        });

        runtime.standstillSeconds = 0;

        if (detour === null) {
            // Every alternative is exhausted.
            // Start over on the next attempt.
            runtime.avoidedConnectionIds.clear();
            return;
        }

        const detourRoute: VehicleRoute = createDetourVehicleRoute(
            detour,
            laneStartOffset,
        );
        const detourPaths: readonly VehicleRoutePath[] =
            resolveVehicleRoutePaths(this.graph, detourRoute);

        if (detourPaths.length !== detourRoute.steps.length) {
            return;
        }

        if (
            this.trafficDiagnostics.deadlockedVehicleIds.includes(
                runtime.currentVehicle.id,
            )
        ) {
            this.deadlockRecoveryAttempts += 1;
        }
        if (runtime.laneChange !== null) {
            // A signaling maneuver was planned for the replaced route.
            this.laneChanges.rejectLaneChange(runtime, 'route-changed');
        }
        runtime.route = detourRoute;
        runtime.routePaths = detourPaths;
        runtime.routeStepIndex = 0;
        runtime.completedStopConnectionId = null;
        if (runtime.isAutomaticMandatoryTurnIntent) {
            this.laneChanges.updateAutonomousTurnRouteIntent(runtime);
        }
        this.rerouteCount += 1;
    }

    private readonly isLaneReachable = (
        fromLaneId: string,
        toLaneId: string,
    ): boolean => {
        let reachable: ReadonlySet<string> | undefined =
            this.reachableLaneIds.get(fromLaneId);

        if (reachable === undefined) {
            reachable = findReachableLaneIds(this.graph, fromLaneId);
            this.reachableLaneIds.set(fromLaneId, reachable);
        }

        return reachable.has(toLaneId);
    };

    private createLaneQueueForecast(
        admittedVehicleIds: ReadonlySet<VehicleId>,
    ): LaneQueueForecast {
        this.laneLengths ??= new Map(
            this.graph.lanes.map((lane) => [
                lane.id,
                calculateLaneLength(lane),
            ]),
        );
        const laneLengths: ReadonlyMap<string, number> = this.laneLengths;

        return new LaneQueueForecast(
            this.vehicles.values(),
            admittedVehicleIds,
            (laneId) => laneLengths.get(laneId) ?? 0,
            this.isLaneReachable,
        );
    }

    private getExitLanes(): readonly LaneEndpoint[] {
        this.exitLanes ??= findExitLaneEndpoints(this.graph);
        return this.exitLanes;
    }

    private createJunctionStopDistances(): ReadonlyMap<VehicleId, number> {
        const junctionVehicles: JunctionVehicleState[] = [];
        const junctionStatesByVehicleId: Map<VehicleId, JunctionVehicleState> =
            new Map();
        const priorityStates: JunctionVehicleState[] = [];

        for (const runtime of this.vehicles.values()) {
            const nextPath: VehicleRoutePath | undefined =
                runtime.routePaths[runtime.routeStepIndex + 1];
            const state: JunctionVehicleState | null =
                createJunctionVehicleState(
                    runtime,
                    nextPath?.step.kind === 'connection'
                        ? this.getApproachControl(nextPath.step.id)
                        : null,
                );

            if (state !== null && isDrivingWithPriority(runtime.emergency)) {
                priorityStates.push(state);
            }

            // A driver that holds for another lane does not claim the junction,
            // so nobody yields to it until it is ready to enter.
            // An emergency vehicle does not wait for its turn at a junction.
            if (
                state !== null &&
                (state.isInConnection ||
                    !isDrivingWithPriority(runtime.emergency)) &&
                (state.isInConnection ||
                    state.isCommittedToEntry === true ||
                    this.laneChanges.getMandatoryTurnWaitDistance(
                        runtime,
                        runtime.routePaths[runtime.routeStepIndex],
                    ) === null)
            ) {
                const stateWithSignal: JunctionVehicleState =
                    this.applySignalAdmission(state);
                junctionVehicles.push(stateWithSignal);
                junctionStatesByVehicleId.set(
                    stateWithSignal.id,
                    stateWithSignal,
                );
            }
        }

        const { blockedConnectionIds, jammedConnectionIds } =
            this.createBlockedConnections();
        const admission: JunctionAdmissionDecision =
            this.junctionCoordinator.getAdmissionDecision(
                junctionVehicles,
                blockedConnectionIds,
                jammedConnectionIds,
            );
        const heldVehicleIds: ReadonlySet<VehicleId> = new Set([
            ...this.updateAdmittedVehicles(
                junctionStatesByVehicleId,
                admission.yieldingVehicleIds,
            ),
            ...this.findVehiclesOutsideReservedJunctions(
                junctionStatesByVehicleId,
            ),
        ]);
        this.priorityCycleResolutions += admission.priorityCycleResolutions;
        this.deadlockBreakResolutions += admission.deadlockBreakResolutions;
        this.updateCourtesySignalState(admission);
        this.blockedExitAdmissionDenials += junctionVehicles.filter(
            (vehicle) =>
                !vehicle.isInConnection &&
                vehicle.isDistant !== true &&
                blockedConnectionIds.has(vehicle.connectionId),
        ).length;
        const stopDistances: Map<VehicleId, number> = new Map();
        const waitingPriorityStates: ReadonlyMap<
            VehicleId,
            JunctionVehicleState
        > = this.findWaitingPriorityStates(priorityStates);

        for (const runtime of this.vehicles.values()) {
            const vehicle: Vehicle = runtime.currentVehicle;
            const currentPath: VehicleRoutePath | undefined =
                runtime.routePaths[runtime.routeStepIndex];
            const intendedStopDistance: number | null =
                this.laneChanges.getMandatoryTurnWaitDistance(
                    runtime,
                    currentPath,
                );
            if (intendedStopDistance !== null) {
                stopDistances.set(vehicle.id, intendedStopDistance);
                continue;
            }
            const junctionState: JunctionVehicleState | undefined =
                junctionStatesByVehicleId.get(vehicle.id) ??
                waitingPriorityStates.get(vehicle.id);
            const isMandatoryStop: boolean =
                junctionState?.approachControl === 'stop' &&
                junctionState.hasCompletedStop !== true;

            if (
                !isMandatoryStop &&
                !waitingPriorityStates.has(vehicle.id) &&
                !admission.yieldingVehicleIds.has(vehicle.id) &&
                !heldVehicleIds.has(vehicle.id)
            ) {
                continue;
            }

            if (currentPath?.step.kind !== 'lane') {
                continue;
            }

            const stopDistanceFromJunction: number =
                isMandatoryStop && junctionState !== undefined
                    ? this.getMandatoryStopDistance(junctionState.connectionId)
                    : this.getYieldStopDistance(junctionState?.connectionId);
            stopDistances.set(
                vehicle.id,
                Math.max(
                    currentPath.metrics.length -
                        vehicle.progress -
                        stopDistanceFromJunction,
                    0,
                ),
            );
        }

        return stopDistances;
    }

    /**
     * Emergency vehicles do not wait for their turn, so two of them could meet
     * in a junction and block each other for good. The one that is inside goes
     * first, then one that pulls out of a site, because it joins the road too
     * fast to stop, then the closer one. The other one waits for it, and the
     * order stays until the first one has left the junction.
     */
    private findWaitingPriorityStates(
        states: readonly JunctionVehicleState[],
    ): ReadonlyMap<VehicleId, JunctionVehicleState> {
        const near = states.filter(({ isDistant }) => isDistant !== true);
        const getRank = ({ id, isInConnection }: JunctionVehicleState) => {
            if (isInConnection) return 0;

            return (this.vehicles.get(id)?.departureHoldSeconds ?? 0) > 0
                ? 1
                : 2;
        };
        const isAhead = (
            other: JunctionVehicleState,
            state: JunctionVehicleState,
        ): boolean => {
            if (this.priorityWaits.get(other.id) === state.id) return false;
            const gap: number =
                getRank(state) - getRank(other) ||
                (state.approachDistance ?? 0) - (other.approachDistance ?? 0);

            return gap > 0 || (gap === 0 && other.id < state.id);
        };
        const waiting: Map<VehicleId, JunctionVehicleState> = new Map();
        const waits: Map<VehicleId, VehicleId> = new Map();

        for (const state of near) {
            if (state.isInConnection) continue;

            const conflicting = near.filter(
                (other) =>
                    other !== state &&
                    this.junctionCoordinator.haveConflict(
                        state.connectionId,
                        other.connectionId,
                    ),
            );
            const leader =
                conflicting.find(
                    ({ id }) => this.priorityWaits.get(state.id) === id,
                ) ?? conflicting.find((other) => isAhead(other, state));
            if (leader === undefined) continue;

            waiting.set(state.id, state);
            waits.set(state.id, leader.id);
            this.priorityWaits.set(state.id, leader.id);
        }
        this.priorityWaits = waits;

        return waiting;
    }

    /**
     * Vehicles with priority are planned before the junction rules, so their
     * wait for another one limits their plans here.
     */
    private holdWaitingPriorityVehicles(
        plans: Map<VehicleId, VehicleStepPlan>,
        stopDistances: ReadonlyMap<VehicleId, number>,
    ): void {
        for (const vehicleId of this.priorityWaits.keys()) {
            const plan: VehicleStepPlan | undefined = plans.get(vehicleId);
            const distance: number | undefined = stopDistances.get(vehicleId);
            const runtime: VehicleRuntime | undefined =
                this.vehicles.get(vehicleId);
            if (
                plan === undefined ||
                distance === undefined ||
                runtime === undefined
            ) {
                continue;
            }

            plans.set(
                vehicleId,
                limitVehicleStepToDistance(
                    runtime.currentVehicle,
                    plan.travelDistance,
                    plan.nextSpeed,
                    distance,
                    this.fixedStepSeconds,
                ),
            );
        }
    }

    /** Returns the drivers who wait while an emergency vehicle crosses. */
    private findVehiclesOutsideReservedJunctions(
        statesByVehicleId: ReadonlyMap<VehicleId, JunctionVehicleState>,
    ): readonly VehicleId[] {
        const reservedNodes = this.emergencyTraffic.getReservedNodes();
        if (reservedNodes.size === 0) return [];

        return [...statesByVehicleId.values()]
            .filter(
                ({ connectionId, id, isCommittedToEntry, isInConnection }) => {
                    const runtime: VehicleRuntime | undefined =
                        this.vehicles.get(id);

                    return (
                        runtime !== undefined &&
                        !isInConnection &&
                        isCommittedToEntry !== true &&
                        this.junctionCoordinator.hasConflicts(connectionId) &&
                        this.emergencyTraffic.mustKeepJunctionFree(
                            runtime,
                            reservedNodes,
                        )
                    );
                },
            )
            .map(({ id }) => id);
    }

    private getJunctionApproach(runtime: VehicleRuntime): JunctionApproach {
        const state: JunctionVehicleState | null =
            this.createJunctionStateForRuntime(runtime);
        if (
            state === null ||
            state.isInConnection ||
            !this.junctionCoordinator.hasConflicts(state.connectionId)
        ) {
            return 'none';
        }

        return (state.approachControl ?? null) !== null ||
            state.signalAdmission === 'stopped' ||
            state.signalAdmission === 'right-on-red'
            ? 'controlled'
            : 'clear';
    }

    /**
     * Remembers the vehicles that may enter their junctions now, and returns
     * the ones that wait to keep a place free in a ring of lanes.
     *
     * Vehicles are checked one after another, so two of them cannot take the
     * last two places of one ring at different junctions in the same step.
     */
    private updateAdmittedVehicles(
        statesByVehicleId: ReadonlyMap<VehicleId, JunctionVehicleState>,
        yieldingVehicleIds: ReadonlySet<VehicleId>,
    ): ReadonlySet<VehicleId> {
        const admittedVehicleIds: Set<VehicleId> = new Set();
        const candidates: VehicleRuntime[] = [];

        for (const runtime of findLaneLeaders(
            this.vehicles.values(),
        ).values()) {
            const vehicleId: VehicleId = runtime.currentVehicle.id;
            const state: JunctionVehicleState | undefined =
                statesByVehicleId.get(vehicleId);
            if (
                state === undefined ||
                state.isInConnection ||
                state.isDistant === true ||
                yieldingVehicleIds.has(vehicleId)
            ) {
                continue;
            }
            if (
                state.isCommittedToEntry === true ||
                this.admittedVehicleIds.has(vehicleId) ||
                this.ringReleaseConnectionIds.has(vehicleId)
            ) {
                admittedVehicleIds.add(vehicleId);
            } else {
                candidates.push(runtime);
            }
        }

        const heldVehicleIds: Set<VehicleId> = new Set();
        let forecast: LaneQueueForecast =
            this.createLaneQueueForecast(admittedVehicleIds);

        for (const runtime of candidates) {
            const vehicleId: VehicleId = runtime.currentVehicle.id;

            if (forecast.canEnterNextLane(runtime)) {
                admittedVehicleIds.add(vehicleId);
                forecast = this.createLaneQueueForecast(admittedVehicleIds);
            } else {
                heldVehicleIds.add(vehicleId);
            }
        }

        this.admittedVehicleIds = admittedVehicleIds;

        return heldVehicleIds;
    }

    /**
     * Starts visual signals only from explicit courtesy lifecycle events.
     */
    private updateCourtesySignalState(
        admission: JunctionAdmissionDecision,
    ): void {
        for (const vehicleId of admission.courtesyOfferedYieldingVehicleIds) {
            const runtime: VehicleRuntime | undefined =
                this.vehicles.get(vehicleId);

            if (runtime !== undefined) {
                runtime.headlightFlashElapsedSeconds = 0;
            }
        }

        for (const vehicleId of admission.courtesyCompletedReceivingVehicleIds) {
            const runtime: VehicleRuntime | undefined =
                this.vehicles.get(vehicleId);

            if (runtime !== undefined) {
                runtime.isGratitudePending = true;
            }
        }

        this.startDeferredGratitudeSignals();
    }

    /**
     * Advances finite visual-only courtesy signals independently of admission.
     */
    private advanceCourtesySignalTimers(): void {
        for (const runtime of this.vehicles.values()) {
            runtime.headlightFlashElapsedSeconds =
                advanceCourtesyFlashElapsedSeconds(
                    runtime.headlightFlashElapsedSeconds,
                    this.fixedStepSeconds,
                );
            runtime.gratitudeHazardFlashElapsedSeconds =
                advanceCourtesyFlashElapsedSeconds(
                    runtime.gratitudeHazardFlashElapsedSeconds,
                    this.fixedStepSeconds,
                );
        }

        this.startDeferredGratitudeSignals();
    }

    /**
     * Starts a deferred gratitude acknowledgement only after directional
     * signaling has finished.
     */
    private startDeferredGratitudeSignals(): void {
        for (const runtime of this.vehicles.values()) {
            if (
                !runtime.isGratitudePending ||
                runtime.gratitudeHazardFlashElapsedSeconds !== null ||
                this.planVehicleTurnSignal(runtime) !== null
            ) {
                continue;
            }

            runtime.gratitudeHazardFlashElapsedSeconds = 0;
            runtime.isGratitudePending = false;
        }
    }

    private updateCompletedStopState(runtime: VehicleRuntime): void {
        const currentPath: VehicleRoutePath | undefined =
            runtime.routePaths[runtime.routeStepIndex];
        const nextPath: VehicleRoutePath | undefined =
            runtime.routePaths[runtime.routeStepIndex + 1];

        if (
            currentPath?.step.kind !== 'lane' ||
            nextPath?.step.kind !== 'connection'
        ) {
            runtime.completedStopConnectionId = null;
            return;
        }

        const isMandatoryStop: boolean =
            this.junctionCoordinator.getApproachControl(nextPath.step.id) ===
            'stop';
        const isRightOnRedStop: boolean = this.isRightOnRedStopRequired(
            nextPath.step.id,
        );
        if (!isMandatoryStop && !isRightOnRedStop) {
            runtime.completedStopConnectionId = null;
            return;
        }

        const approachDistance: number =
            currentPath.metrics.length - runtime.currentVehicle.progress;
        const stopDistance: number = isMandatoryStop
            ? this.getMandatoryStopDistance(nextPath.step.id)
            : this.getYieldStopDistance(nextPath.step.id);
        const minimumStopDistance: number = Math.max(
            stopDistance - STOP_SIGN_COMPLETION_TOLERANCE,
            0,
        );
        const maximumStopDistance: number =
            stopDistance +
            getRequiredVehicleStopClearance(runtime.currentVehicle) +
            STOP_SIGN_COMPLETION_TOLERANCE;
        const isStoppedAtSign: boolean =
            runtime.currentVehicle.speed <= STANDSTILL_SPEED &&
            approachDistance >= minimumStopDistance &&
            approachDistance <= maximumStopDistance;

        if (isStoppedAtSign) {
            runtime.completedStopConnectionId = nextPath.step.id;
        }
    }

    /**
     * Returns the first vehicle that approaches each connection.
     *
     * Only this vehicle needs room now. A longer vehicle behind it must not
     * close the connection for it.
     */
    private findFirstApproachingVehicles(): Iterable<VehicleRuntime> {
        const firstByConnection: Map<string, VehicleRuntime> = new Map();

        for (const runtime of this.vehicles.values()) {
            const nextPath: VehicleRoutePath | undefined =
                runtime.routePaths[runtime.routeStepIndex + 1];
            if (nextPath?.step.kind !== 'connection') {
                continue;
            }

            const first: VehicleRuntime | undefined = firstByConnection.get(
                nextPath.step.id,
            );
            if (
                first === undefined ||
                getAbsoluteLaneProgress(runtime) >
                    getAbsoluteLaneProgress(first)
            ) {
                firstByConnection.set(nextPath.step.id, runtime);
            }
        }

        return firstByConnection.values();
    }

    /**
     * Finds connections whose receiving lane has no room now, and among them
     * the jammed ones, which a standing vehicle blocks.
     * A lane that only passing traffic fills frees up by itself.
     */
    private createBlockedConnections(): {
        readonly blockedConnectionIds: ReadonlySet<string>;
        readonly jammedConnectionIds: ReadonlySet<string>;
    } {
        const blockedConnectionIds: Set<string> = new Set();
        const jammedConnectionIds: Set<string> = new Set();
        const releasedConnectionIds: ReadonlySet<string> =
            this.getRingReleaseConnectionIds();

        for (const runtime of this.findFirstApproachingVehicles()) {
            const targetLaneId: string | null =
                getApproachingTargetLaneId(runtime);
            const nextPath: VehicleRoutePath | undefined =
                runtime.routePaths[runtime.routeStepIndex + 1];

            // Receiving lane capacity keeps a vehicle from standing inside a
            // junction and blocking others.
            // A connection without conflicts, such as a bend, blocks nobody, so
            // the vehicle simply follows the vehicle ahead.
            if (
                targetLaneId === null ||
                nextPath?.step.kind !== 'connection' ||
                releasedConnectionIds.has(nextPath.step.id) ||
                !this.junctionCoordinator.hasConflicts(nextPath.step.id)
            ) {
                continue;
            }

            const check: ReceivingLaneCheck = checkReceivingLane(
                runtime,
                targetLaneId,
                this.vehicles,
                this.getReceivingLaneWaitingDistance,
            );

            if (check.hasCapacity) {
                continue;
            }

            blockedConnectionIds.add(nextPath.step.id);

            if (
                check.blocker === null ||
                check.blocker.currentVehicle.speed <= ONCOMING_MINIMUM_SPEED
            ) {
                jammedConnectionIds.add(nextPath.step.id);
            }
        }

        // Nobody yields to a vehicle that waits to keep a ring of lanes moving.
        const forecast: LaneQueueForecast = this.createLaneQueueForecast(
            this.admittedVehicleIds,
        );
        for (const runtime of findLaneLeaders(
            this.vehicles.values(),
        ).values()) {
            const connectionId: string | undefined =
                runtime.routePaths[runtime.routeStepIndex + 1]?.step.id;
            if (
                connectionId !== undefined &&
                !this.admittedVehicleIds.has(runtime.currentVehicle.id) &&
                !releasedConnectionIds.has(connectionId) &&
                this.junctionCoordinator.hasConflicts(connectionId) &&
                !forecast.canEnterNextLane(runtime)
            ) {
                blockedConnectionIds.add(connectionId);
                jammedConnectionIds.add(connectionId);
            }
        }

        return { blockedConnectionIds, jammedConnectionIds };
    }

    private recordJunctionProgress(
        runtime: VehicleRuntime,
        travelDistance: number,
    ): void {
        if (travelDistance <= DISTANCE_EPSILON) {
            return;
        }

        let pathIndex: number = runtime.routeStepIndex;
        let remainingDistance: number = travelDistance;
        let pathProgress: number = runtime.currentVehicle.progress;

        while (pathIndex < runtime.routePaths.length) {
            const currentPath: VehicleRoutePath = runtime.routePaths[pathIndex];
            const nextPath: VehicleRoutePath | undefined =
                runtime.routePaths[pathIndex + 1];
            const distanceToEnd: number = Math.max(
                currentPath.metrics.length - pathProgress,
                0,
            );

            if (
                nextPath === undefined ||
                (distanceToEnd > DISTANCE_EPSILON &&
                    remainingDistance < distanceToEnd - DISTANCE_EPSILON)
            ) {
                break;
            }

            if (
                currentPath.step.kind === 'lane' &&
                nextPath.step.kind === 'connection'
            ) {
                this.totalJunctionAdmissions += 1;
            }

            if (
                currentPath.step.kind === 'connection' &&
                nextPath.step.kind === 'lane'
            ) {
                this.successfulJunctionExits += 1;
            }

            remainingDistance = Math.max(remainingDistance - distanceToEnd, 0);
            pathIndex += 1;
            pathProgress = 0;
        }
    }

    private resolvePhysicalVehicleCollisions(
        plans: Map<VehicleId, VehicleStepPlan>,
    ): void {
        this.physicalCollisionBlockerIdsByVehicle.clear();
        const orderedRuntimes: readonly VehicleRuntime[] = [
            ...this.vehicles.values(),
        ].sort(compareVehicleRuntimes);
        const resolvedPlans: Map<VehicleId, VehicleStepPlan> = new Map();

        for (const runtime of orderedRuntimes) {
            const originalPlan: VehicleStepPlan | undefined = plans.get(
                runtime.currentVehicle.id,
            );

            if (originalPlan === undefined) {
                continue;
            }

            const resolution: PhysicalStepPlanResolution =
                findSafePhysicalStepPlan(
                    runtime,
                    originalPlan,
                    orderedRuntimes,
                    resolvedPlans,
                    this.fixedStepSeconds,
                );
            this.physicalCollisionBlockerIdsByVehicle.set(
                runtime.currentVehicle.id,
                resolution.blockerIds,
            );
            resolvedPlans.set(runtime.currentVehicle.id, resolution.plan);
        }

        for (const [vehicleId, plan] of resolvedPlans) {
            plans.set(vehicleId, plan);
        }
    }

    /**
     * Advances a signaling vehicle along its source lane for the whole step.
     *
     * Planning and collision resolution previewed this step on the source lane,
     * so no lateral movement may begin here. A maneuver whose signal time has
     * elapsed is activated by `activateReadyLaneChanges` once every vehicle has
     * reached the same step boundary.
     */
    private advanceLaneChangeSignal(
        runtime: VehicleRuntime,
        distance: number,
        speed: number,
    ): Vehicle {
        const maneuver: VehicleLaneChange | null = runtime.laneChange;
        if (maneuver !== null) {
            maneuver.signalRemainingSeconds = Math.max(
                0,
                maneuver.signalRemainingSeconds - this.fixedStepSeconds,
            );
            if (maneuver.signalRemainingSeconds <= DISTANCE_EPSILON) {
                maneuver.signalRemainingSeconds = 0;
            }
        }
        return this.advanceVehicleByDistance(
            runtime,
            runtime.currentVehicle,
            distance,
            speed,
        );
    }

    private advanceLaneChange(
        runtime: VehicleRuntime,
        distance: number,
        speed: number,
    ): Vehicle {
        const maneuver: VehicleLaneChange = runtime.laneChange!;
        const advance: LaneChangeAdvance = resolveLaneChangeAdvance(
            maneuver,
            distance,
        );
        maneuver.progress = advance.completes
            ? maneuver.metrics.length
            : maneuver.progress + advance.trajectoryDistance;
        const sample = sampleVehiclePath(maneuver.metrics, maneuver.progress);
        const vehicle: Vehicle = Object.freeze({
            ...runtime.currentVehicle,
            headingRadians: sample.headingRadians,
            position: sample.position,
            progress:
                maneuver.sourceStartProgress +
                (maneuver.sourceDistance * maneuver.progress) /
                    maneuver.metrics.length,
            speed,
        });
        if (!advance.completes) return vehicle;
        this.laneChanges.completeLaneChange(vehicle.id);
        if (maneuver.continuationShouldPause === true) {
            runtime.route = maneuver.continuation;
            runtime.routePaths = maneuver.continuationPaths;
            runtime.routeStepIndex = 0;
            runtime.laneChange = null;
            this.vehiclesWaitingForRoute.add(vehicle.id);
            const targetPath: VehicleRoutePath | undefined =
                maneuver.continuationPaths[0];
            if (targetPath === undefined) {
                return Object.freeze({
                    ...vehicle,
                    movementState: 'paused',
                    speed: 0,
                });
            }
            return createVehicleOnPath(
                vehicle.id,
                targetPath,
                0,
                'paused',
                0,
                runtime.dynamics,
                vehicle.vehicleTypeId,
            );
        }
        const intendedRoute: VehicleRoute | null = runtime.mandatoryTurnIntent;
        if (
            intendedRoute !== null &&
            this.isIntendedTurnLane(maneuver.targetLaneId, intendedRoute)
        ) {
            const intendedLaneStepIndex: number = findMatchingIntendedLaneStep(
                intendedRoute,
                this.graph,
                maneuver.targetLaneId,
                getIntendedRouteStepIndex(runtime),
            );
            const intendedPaths: readonly VehicleRoutePath[] =
                resolveVehicleRoutePaths(this.graph, intendedRoute);
            const intendedPathIndex: number = intendedPaths.findIndex(
                (path, index) =>
                    index >= intendedLaneStepIndex &&
                    path.step.id === maneuver.targetLaneId &&
                    path.step.kind === 'lane',
            );
            if (intendedPathIndex >= 0) {
                const targetLaneProgress: number =
                    maneuver.sourceStartProgress +
                    maneuver.sourceDistance +
                    getLaneStartOffset(runtime);
                const intendedRouteStartOffset: number =
                    intendedPathIndex === 0 &&
                    intendedRoute.start?.laneId === maneuver.targetLaneId
                        ? intendedRoute.start.distance
                        : 0;
                const handoffProgress: number = Math.max(
                    0,
                    targetLaneProgress - intendedRouteStartOffset,
                );
                runtime.route = intendedRoute;
                runtime.routePaths = intendedPaths;
                runtime.routeStepIndex = intendedPathIndex;
                runtime.laneChange = null;
                const targetVehicle: Vehicle = createVehicleOnPath(
                    vehicle.id,
                    intendedPaths[intendedPathIndex],
                    handoffProgress,
                    'running',
                    speed,
                    runtime.dynamics,
                    vehicle.vehicleTypeId,
                );
                return this.advanceVehicleByDistance(
                    runtime,
                    targetVehicle,
                    advance.continuationDistance,
                    speed,
                );
            }
        }
        runtime.route = maneuver.continuation;
        runtime.routePaths = maneuver.continuationPaths;
        runtime.routeStepIndex = 0;
        runtime.laneChange = null;
        const targetVehicle: Vehicle = createVehicleOnPath(
            vehicle.id,
            maneuver.continuationPaths[0],
            0,
            'running',
            speed,
            runtime.dynamics,
            vehicle.vehicleTypeId,
        );
        return this.advanceVehicleByDistance(
            runtime,
            targetVehicle,
            advance.continuationDistance,
            speed,
        );
    }

    private isIntendedTurnLane(
        laneId: string,
        intendedRoute: VehicleRoute,
    ): boolean {
        return intendedRoute.steps.some(
            (step) => step.kind === 'lane' && step.id === laneId,
        );
    }

    private advanceVehicleByDistance(
        runtime: VehicleRuntime,
        vehicle: Vehicle,
        distance: number,
        nextSpeed: number,
    ): Vehicle {
        let remainingDistance: number = distance;
        let nextVehicle: Vehicle = vehicle;

        if (remainingDistance <= DISTANCE_EPSILON) {
            return updateVehicleSpeed(vehicle, nextSpeed);
        }

        while (remainingDistance > DISTANCE_EPSILON) {
            const currentPath: VehicleRoutePath | undefined =
                runtime.routePaths[runtime.routeStepIndex];

            if (currentPath === undefined) {
                return completeVehicle(nextVehicle);
            }

            const distanceToPathEnd: number = Math.max(
                currentPath.metrics.length - nextVehicle.progress,
                0,
            );

            if (distanceToPathEnd <= DISTANCE_EPSILON) {
                const advancedVehicle: Vehicle | null = this.advanceToNextPath(
                    runtime,
                    nextVehicle,
                    nextSpeed,
                );

                if (advancedVehicle === null) {
                    return completeVehicle(nextVehicle);
                }

                nextVehicle = advancedVehicle;
                continue;
            }

            const travelledDistance: number = Math.min(
                remainingDistance,
                distanceToPathEnd,
            );
            nextVehicle = createVehicleOnPath(
                nextVehicle.id,
                currentPath,
                nextVehicle.progress + travelledDistance,
                'running',
                nextSpeed,
                runtime.dynamics,
                nextVehicle.vehicleTypeId,
            );
            remainingDistance -= travelledDistance;
        }

        return nextVehicle;
    }

    private advanceToNextPath(
        runtime: VehicleRuntime,
        vehicle: Vehicle,
        nextSpeed: number,
    ): Vehicle | null {
        runtime.routeStepIndex += 1;
        // Given-up connections belong to the lane the driver waited on.
        // Once the vehicle leaves that lane, they must not limit later detours.
        runtime.avoidedConnectionIds.clear();
        const nextPath: VehicleRoutePath | undefined =
            runtime.routePaths[runtime.routeStepIndex];

        return nextPath === undefined
            ? null
            : createVehicleOnPath(
                  vehicle.id,
                  nextPath,
                  0,
                  'running',
                  nextSpeed,
                  runtime.dynamics,
                  vehicle.vehicleTypeId,
              );
    }

    private setMovementState(
        movementState: VehicleMovementState,
        speed?: number,
    ): void {
        for (const runtime of this.vehicles.values()) {
            if (
                (movementState === 'paused' &&
                    runtime.currentVehicle.movementState !== 'running') ||
                (movementState === 'running' &&
                    (runtime.currentVehicle.movementState !== 'paused' ||
                        this.vehiclesWaitingForRoute.has(
                            runtime.currentVehicle.id,
                        )))
            ) {
                continue;
            }

            const nextSpeed: number =
                movementState === 'paused'
                    ? runtime.currentVehicle.speed
                    : (runtime.speedBeforeUserPause ??
                      runtime.currentVehicle.speed);
            if (movementState === 'paused') {
                runtime.speedBeforeUserPause = runtime.currentVehicle.speed;
            }
            runtime.previousVehicle = runtime.currentVehicle;
            runtime.currentVehicle = Object.freeze({
                ...runtime.currentVehicle,
                movementState,
                speed: speed ?? nextSpeed,
            });
            if (movementState === 'running') {
                runtime.speedBeforeUserPause = null;
            }
        }
    }

    private hasRunningVehicle(): boolean {
        return [...this.vehicles.values()].some(
            (runtime) => runtime.currentVehicle.movementState === 'running',
        );
    }
}

function restorePausedVehicleRuntime(runtime: VehicleRuntime): void {
    runtime.previousVehicle = Object.freeze({
        ...runtime.previousVehicle,
        movementState: 'paused',
        speed: 0,
    });
    runtime.currentVehicle = Object.freeze({
        ...runtime.currentVehicle,
        movementState: 'paused',
        speed: 0,
    });
}

/**
 * Maps each connection to the stop position in front of the crossing on its
 * source approach.
 */
function createCrossingStopDistances(
    graph: LaneGraph,
    crossingStops: readonly JunctionCrossingStop[],
): ReadonlyMap<string, number> {
    const distancesByApproach: ReadonlyMap<string, number> = new Map(
        crossingStops.map((stop) => [
            `${stop.nodeId}|${stop.segmentId}`,
            stop.distance + JUNCTION_CROSSING_STOP_GAP,
        ]),
    );
    const segmentIdsByLane: ReadonlyMap<string, string> = new Map(
        graph.lanes.map((lane) => [lane.id, lane.segmentId]),
    );
    const distances: Map<string, number> = new Map();

    for (const connection of graph.connections) {
        const distance: number | undefined = distancesByApproach.get(
            `${connection.nodeId}|${segmentIdsByLane.get(connection.sourceLaneId) ?? ''}`,
        );

        if (distance !== undefined) {
            distances.set(connection.id, distance);
        }
    }

    return distances;
}

function advanceCourtesyFlashElapsedSeconds(
    elapsedSeconds: number | null,
    fixedStepSeconds: number,
): number | null {
    if (elapsedSeconds === null) {
        return null;
    }

    const nextElapsedSeconds: number = elapsedSeconds + fixedStepSeconds;

    return nextElapsedSeconds >= COURTESY_FLASH_SEQUENCE_SECONDS
        ? null
        : nextElapsedSeconds;
}

function resolveFixedStepSeconds(fixedStepSeconds: number | undefined): number {
    return fixedStepSeconds !== undefined &&
        Number.isFinite(fixedStepSeconds) &&
        fixedStepSeconds > 0
        ? fixedStepSeconds
        : DEFAULT_FIXED_STEP_SECONDS;
}
