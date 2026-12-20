import {
    type LaneConnection,
    type LaneConnectionTrajectory,
    type Lane,
    type LaneGraph,
    type LaneMovementType,
} from '#/traffic/lanes/laneGraph';
import type { RoadPoint } from '#/roads/model';
import { createLanesWithConnectivity } from '#/traffic/lanes/laneConnectivity';
import type {
    JunctionCrossingStop,
    JunctionSimulationMetrics,
    TrafficDeadlockGroup,
    TrafficSimulationDiagnostics,
    VehicleBlockingState,
    ExperimentalLaneChangeGeometry,
    VehicleSimulationOptions,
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
    type VehicleTypeId,
} from '#/traffic/vehicles/vehicleTypes';
import {
    resolveVehicleRoutePaths,
    type VehicleRoutePath,
} from '#/traffic/vehicles/routePaths';
import {
    findExitLaneEndpoints,
    type LaneEndpoint,
} from '#/traffic/routing/laneEndpoints';
import {
    checkReceivingLane,
    createJunctionVehicleState,
    getApproachingTargetLaneId,
    isTailInJunctionExit,
    type ReceivingLaneCheck,
} from '#/traffic/vehicles/vehicleJunctionProgress';
import {
    compareVehicleRuntimes,
    completeVehicle,
    findSafePhysicalStepPlan,
    updateVehicleSpeed,
} from '#/traffic/vehicles/vehicleCollisionPlanning';
import {
    estimateVehicleTravelTimeSeconds,
    getRequiredVehicleCenterDistance,
    getRequiredVehicleStopClearance,
} from '#/traffic/vehicles/vehicleMotionPlanning';
import {
    getDistanceToVehicleAhead,
    getAbsoluteLaneProgress,
    getLaneStartOffset,
} from '#/traffic/vehicles/vehicleRouteProgress';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import type {
    CalculatedRoute,
    RoutingLanePosition,
} from '#/traffic/routing/model';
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
import { DEFAULT_FIXED_STEP_SECONDS } from '#/traffic/vehicles/fixedStep';
import {
    findGridlockGroups,
    type GridlockGroup,
    type VehicleBlockingDependency,
    type VehicleBlockingReason,
} from '#/traffic/vehicles/vehicleGridlock';
import {
    calculateReactionDelay,
    calculateVehicleStepPlan,
    findLeader,
    interpolateVehicle,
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
import {
    calculateRoadPathLength,
    type RoadRenderLayout,
} from '#/roads/roadGeometry';
import {
    findAdjacentLane,
    type LaneChangeDirection,
} from '#/traffic/lanes/laneAdjacency';
import {
    buildLaneChangeTrajectory,
    type LaneChangeTrajectoryResult,
} from '#/traffic/lanes/laneChangeTrajectory';
import { evaluateLaneChangeAdmission } from '#/traffic/vehicles/laneChangeAdmission';
import {
    evaluateLaneChangeMarkingTrajectory,
    laneChangeMarkingsMatchGeometry,
    type LaneChangeMarkingSnapshot,
} from '#/traffic/lanes/laneChangeMarkingSnapshot';
import { createLaneChangeFollowingContext } from '#/traffic/vehicles/laneChangeFollowing';
import { planMandatoryTurnLane } from '#/traffic/lanes/mandatoryTurnLanePlan';
import {
    estimateLaneTrafficDelaySeconds,
    preservesRouteMovements,
    type RouteMovement,
} from '#/traffic/vehicles/laneTrafficDelay';
import {
    collectLaneChangeReservations,
    findLaneChangeReservationConflict,
    type LaneChangeReservation,
} from '#/traffic/vehicles/laneChangeReservations';
import {
    resolveVehicleLaneOccupancy,
    type VehicleLaneOccupancyResult,
} from '#/traffic/vehicles/vehicleLaneOccupancy';
import { findAutonomousTurnRouteIntent } from '#/traffic/vehicles/vehicleAutonomousRouteIntent';
import {
    LANE_CHANGE_SIGNAL_LEAD_SECONDS,
    MAXIMUM_LANE_CHANGE_DURATION_SECONDS,
    MINIMUM_LANE_CHANGE_DISTANCE_FACTOR,
    TARGET_LANE_CHANGE_DURATION_SECONDS,
} from '#/traffic/lanes/laneChangeDistance';
import {
    createVehiclePathMetrics,
    sampleVehiclePath,
    type VehiclePathMetrics,
} from '#/traffic/vehicles/vehiclePath';

const STOP_SIGN_COMPLETION_TOLERANCE: number = 0.08;
const MANDATORY_TURN_PREPARATION_DISTANCE: number = 38;
const OVERTAKING_MINIMUM_SPEED_ADVANTAGE: number = 0.5;
const OVERTAKING_MINIMUM_LEADER_SPEED: number = 0.25;
const OVERTAKING_LEADER_DETECTION_DISTANCE: number = 28;
const OVERTAKING_MINIMUM_MANEUVER_DISTANCE: number = 12;
const OVERTAKING_MAXIMUM_MANEUVER_DISTANCE: number = 24;
const OVERTAKING_RETURN_MANEUVER_DISTANCE: number = 12;
const OVERTAKING_LANE_END_BUFFER: number = 8;
const OVERTAKING_PASSING_CLEARANCE: number = 5;
const OVERTAKING_RETRY_SECONDS: number = 0.5;
const OVERTAKING_COOLDOWN_SECONDS: number = 12;
const TRAFFIC_DISTRIBUTION_LOOKAHEAD_DISTANCE: number = 40;
const TRAFFIC_DISTRIBUTION_MINIMUM_BENEFIT_SECONDS: number = 2.5;
const TRAFFIC_DISTRIBUTION_MINIMUM_DISTANCE: number = 12;
const TRAFFIC_DISTRIBUTION_MAXIMUM_DISTANCE: number = 24;
const TRAFFIC_DISTRIBUTION_LANE_END_BUFFER: number = 8;
const TRAFFIC_DISTRIBUTION_RETRY_SECONDS: number = 3;
const TRAFFIC_DISTRIBUTION_COOLDOWN_SECONDS: number = 15;

type LaneChangePreparationResult =
    | {
          readonly success: true;
          readonly maneuver: Omit<
              VehicleLaneChange,
              'phase' | 'signalRemainingSeconds'
          >;
      }
    | { readonly success: false; readonly reason: string };

/**
 * Runs multiple vehicles over immutable routes using shared fixed steps.
 */
export class VehicleSimulation {
    private experimentalLaneChangeLayout: RoadRenderLayout | null;
    private experimentalLaneChangeMarkings: LaneChangeMarkingSnapshot | null;
    private allowsMultiVehicleLaneChanges: boolean;
    private allowsExperimentalOvertaking: boolean;
    private allowsExperimentalTrafficDistribution: boolean;
    private isAutonomousLaneChangingEnabled: boolean;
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
    private connectionMovements: ReadonlyMap<string, LaneMovementType> | null =
        null;
    private rerouteCount: number = 0;
    private gridlockCheckSeconds: number = 0;
    private readonly defaultVehicleTypeId: VehicleTypeId;
    private readonly legacyVehicleDimensions: VehicleDimensions | null;
    private readonly defaultRoute: VehicleRoute | null;
    private readonly completedVehicles: Map<VehicleId, Vehicle> = new Map();
    private readonly vehicles: Map<VehicleId, VehicleRuntime> = new Map();
    private readonly laneChangeRejections: Map<VehicleId, string> = new Map();
    private readonly trafficDistributionDecisions: Map<VehicleId, string> =
        new Map();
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

    constructor(
        graph: LaneGraph,
        route: VehicleRoute | null = null,
        options: VehicleSimulationOptions = {},
        signalValidationGraph: LaneGraph = graph,
    ) {
        this.experimentalLaneChangeLayout =
            options.experimentalLaneChangeLayout === undefined
                ? null
                : structuredClone(options.experimentalLaneChangeLayout);
        this.experimentalLaneChangeMarkings =
            options.experimentalLaneChangeMarkings === undefined ||
            this.experimentalLaneChangeLayout === null ||
            !laneChangeMarkingsMatchGeometry(
                options.experimentalLaneChangeMarkings,
                graph,
                this.experimentalLaneChangeLayout,
            )
                ? null
                : structuredClone(options.experimentalLaneChangeMarkings);
        this.isAutonomousLaneChangingEnabled =
            options.autonomousLaneChangesEnabled === true;
        this.allowsMultiVehicleLaneChanges =
            this.isAutonomousLaneChangingEnabled ||
            options.experimentalMultiVehicleLaneChanges === true;
        this.allowsExperimentalOvertaking =
            this.isAutonomousLaneChangingEnabled ||
            options.experimentalOvertaking === true;
        this.allowsExperimentalTrafficDistribution =
            this.isAutonomousLaneChangingEnabled ||
            options.experimentalTrafficDistribution === true;
        if (
            this.allowsMultiVehicleLaneChanges &&
            this.experimentalLaneChangeLayout === null
        ) {
            throw new Error(
                'Multi-vehicle lane changes require experimentalLaneChangeLayout.',
            );
        }
        if (
            this.allowsExperimentalOvertaking &&
            (!this.allowsMultiVehicleLaneChanges ||
                this.experimentalLaneChangeLayout === null)
        ) {
            throw new Error(
                'Experimental overtaking requires multi-vehicle lane changes.',
            );
        }
        if (
            this.allowsExperimentalTrafficDistribution &&
            (!this.allowsMultiVehicleLaneChanges ||
                this.experimentalLaneChangeLayout === null)
        ) {
            throw new Error(
                'Experimental traffic distribution requires multi-vehicle lane changes.',
            );
        }
        if (this.experimentalLaneChangeLayout !== null) {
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
        if (laneChangeGeometry !== undefined) {
            this.updateExperimentalLaneChangeGeometry(laneChangeGeometry);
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

    private updateExperimentalLaneChangeGeometry(
        geometry: ExperimentalLaneChangeGeometry,
        graph: LaneGraph = this.graph,
        allowInitialization: boolean = false,
    ): void {
        if (
            this.experimentalLaneChangeLayout === null &&
            !allowInitialization
        ) {
            return;
        }
        const layout: RoadRenderLayout = structuredClone(geometry.layout);
        const markings: LaneChangeMarkingSnapshot | null =
            laneChangeMarkingsMatchGeometry(geometry.markings, graph, layout)
                ? structuredClone(geometry.markings)
                : null;

        this.experimentalLaneChangeLayout = layout;
        this.experimentalLaneChangeMarkings = markings;
        this.simulationOptions = {
            ...this.simulationOptions,
            experimentalLaneChangeLayout: layout,
            ...(markings === null
                ? { experimentalLaneChangeMarkings: undefined }
                : { experimentalLaneChangeMarkings: markings }),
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
            this.updateExperimentalLaneChangeGeometry(
                geometry,
                this.graph,
                true,
            );
        }
        if (
            enabled &&
            (this.experimentalLaneChangeLayout === null ||
                this.experimentalLaneChangeMarkings === null)
        ) {
            return false;
        }

        this.isAutonomousLaneChangingEnabled = enabled;
        this.allowsMultiVehicleLaneChanges = enabled;
        this.allowsExperimentalOvertaking = enabled;
        this.allowsExperimentalTrafficDistribution = enabled;
        this.simulationOptions = {
            ...this.simulationOptions,
            autonomousLaneChangesEnabled: enabled,
            experimentalMultiVehicleLaneChanges: enabled,
            experimentalOvertaking: enabled,
            experimentalTrafficDistribution: enabled,
            ...(this.experimentalLaneChangeLayout === null
                ? {}
                : {
                      experimentalLaneChangeLayout:
                          this.experimentalLaneChangeLayout,
                  }),
            ...(this.experimentalLaneChangeMarkings === null
                ? {}
                : {
                      experimentalLaneChangeMarkings:
                          this.experimentalLaneChangeMarkings,
                  }),
        };
        if (enabled) {
            for (const runtime of this.vehicles.values()) {
                this.updateAutonomousTurnRouteIntent(runtime);
            }
        }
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
     * Executing maneuvers keep their captured trajectory when both lane
     * geometries remain unchanged. Otherwise they wait in place without holding
     * a reservation and resume only after compatible lane geometry returns.
     * Vehicles that have already entered a removed connection keep that
     * connection until they exit it, so an admitted movement is never stopped
     * or teleported inside a junction.
     */
    reconcileLaneGraph(
        nextGraph: LaneGraph,
        options: VehicleSimulationOptions,
        laneChangeGeometry?: ExperimentalLaneChangeGeometry,
    ): VehicleSimulation {
        if (
            laneChangeGeometry !== undefined &&
            this.experimentalLaneChangeLayout !== null
        ) {
            this.updateExperimentalLaneChangeGeometry(
                laneChangeGeometry,
                nextGraph,
            );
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
        nextSimulation.transientConnectionIds = getTransientConnectionIds(
            nextGraph,
            admittedConnectionGraph,
        );

        for (const runtime of this.vehicles.values()) {
            const laneChange: VehicleLaneChange | null = runtime.laneChange;
            if (laneChange?.phase === 'signaling') {
                const cancelledRuntime: VehicleRuntime = {
                    ...runtime,
                    laneChange: null,
                    suspendedLaneChange: null,
                };
                if (
                    !hasSameRuntimeCurrentLaneGeometry(
                        cancelledRuntime,
                        this.graph,
                        admittedConnectionGraph,
                    )
                ) {
                    nextSimulation.retainWaitingVehicle(
                        cancelledRuntime,
                        null,
                        this.graph,
                    );
                    continue;
                }
            }

            const restoredRoute: ReconciledVehicleRoute | null =
                createReconciledVehicleRoute(
                    laneChange?.phase === 'signaling'
                        ? { ...runtime, laneChange: null }
                        : runtime,
                    nextGraph,
                    this.graph,
                    this.vehiclesWaitingForRoute.has(runtime.currentVehicle.id),
                );

            const maneuver: VehicleLaneChange | null =
                laneChange?.phase === 'executing'
                    ? laneChange
                    : runtime.suspendedLaneChange;
            if (maneuver !== null) {
                const canContinue: boolean =
                    restoredRoute !== null &&
                    hasSameLaneChangeGeometry(
                        runtime,
                        maneuver,
                        this.graph,
                        nextGraph,
                    ) &&
                    nextSimulation.restoreExecutingLaneChangeRuntime(
                        runtime,
                        maneuver,
                        restoredRoute,
                        this.vehiclesWaitingForRoute.has(
                            runtime.currentVehicle.id,
                        ),
                    );
                if (!canContinue) {
                    nextSimulation.retainWaitingVehicle(
                        runtime,
                        maneuver,
                        this.graph,
                    );
                }
                continue;
            }

            if (
                restoredRoute === null ||
                !hasSameRuntimeCurrentLaneGeometry(
                    runtime,
                    this.graph,
                    admittedConnectionGraph,
                ) ||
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
                nextSimulation.retainWaitingVehicle(
                    runtime,
                    runtime.suspendedLaneChange,
                    this.graph,
                );
            }
        }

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
            this.createVehicleDynamics(vehicleId, desiredSpeed, vehicleTypeId),
            initialDistance,
            initialSpeed,
            vehicleTypeId ?? this.defaultVehicleTypeId,
        );
        if (runtime.currentVehicle.movementState === 'unavailable') {
            this.vehicles.set(vehicleId, runtime);
            return null;
        }

        if (!this.canSpawnVehicle(runtime, vehicleId)) {
            return null;
        }

        this.completedVehicles.delete(vehicleId);
        this.laneChangeRejections.delete(vehicleId);
        this.vehiclesWaitingForRoute.delete(vehicleId);
        this.vehicles.set(vehicleId, runtime);
        if (this.isAutonomousLaneChangingEnabled) {
            this.updateAutonomousTurnRouteIntent(runtime);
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
            this.experimentalLaneChangeLayout === null ||
            this.experimentalLaneChangeMarkings === null ||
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
        const layout: RoadRenderLayout | null =
            this.experimentalLaneChangeLayout;
        const runtime: VehicleRuntime | undefined =
            this.vehicles.get(vehicleId);
        this.laneChangeRejections.delete(vehicleId);
        if (layout === null) return { success: false, reason: 'disabled' };
        if (this.allowsMultiVehicleLaneChanges) {
            if (runtime === undefined) {
                return { success: false, reason: 'unknown-vehicle' };
            }
        } else if (this.vehicles.size !== 1 || runtime === undefined) {
            return { success: false, reason: 'single-vehicle-required' };
        }
        if (runtime.laneChange !== null)
            return { success: false, reason: 'already-active' };
        const reservedLaneIds: readonly string[] = this.findRequestedLaneIds(
            runtime,
            direction,
        );
        if (
            findLaneChangeReservationConflict(
                collectLaneChangeReservations(this.vehicles.values()),
                vehicleId,
                reservedLaneIds,
            ) !== null
        ) {
            return { success: false, reason: 'lane-reserved' };
        }
        const prepared = this.prepareLaneChange(
            runtime,
            layout,
            direction,
            longitudinalDistance,
        );
        if (!prepared.success) return prepared;
        const currentPath: VehicleRoutePath | undefined =
            runtime.routePaths[runtime.routeStepIndex];
        if (
            currentPath === undefined ||
            runtime.currentVehicle.progress +
                runtime.currentVehicle.speed * LANE_CHANGE_SIGNAL_LEAD_SECONDS +
                longitudinalDistance >=
                currentPath.metrics.length
        ) {
            return {
                success: false,
                reason: 'insufficient-route-distance',
            };
        }
        runtime.laneChange = {
            ...prepared.maneuver,
            phase: 'signaling',
            signalRemainingSeconds: LANE_CHANGE_SIGNAL_LEAD_SECONDS,
        };
        return { success: true };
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
     * Lists the lanes a requested maneuver would hold, when they are known.
     */
    private findRequestedLaneIds(
        runtime: VehicleRuntime,
        direction: LaneChangeDirection,
    ): readonly string[] {
        const currentPath: VehicleRoutePath | undefined =
            runtime.routePaths[runtime.routeStepIndex];
        if (currentPath?.step.kind !== 'lane') {
            return [];
        }

        const target = findAdjacentLane(
            this.graph,
            currentPath.step.id,
            direction,
        );
        return target === null ? [] : [currentPath.step.id, target.id];
    }

    /**
     * Cancels a lane change before lateral movement begins.
     */
    cancelLaneChange(vehicleId: VehicleId): boolean {
        const runtime: VehicleRuntime | undefined =
            this.vehicles.get(vehicleId);
        if (
            runtime?.laneChange === null ||
            runtime?.laneChange === undefined ||
            runtime.laneChange.phase !== 'signaling'
        ) {
            return false;
        }

        runtime.laneChange = null;
        return true;
    }

    private prepareLaneChange(
        runtime: VehicleRuntime,
        layout: RoadRenderLayout,
        direction: LaneChangeDirection,
        longitudinalDistance: number,
        adjustmentCount: number = 0,
    ): LaneChangePreparationResult {
        const vehicle: Vehicle = runtime.currentVehicle;
        const currentPath: VehicleRoutePath | undefined =
            runtime.routePaths[runtime.routeStepIndex];
        const source =
            currentPath?.step.kind === 'lane'
                ? this.graph.lanes.find(
                      (lane) => lane.id === currentPath.step.id,
                  )
                : undefined;
        const destination: RoutingLanePosition | undefined =
            runtime.mandatoryTurnIntent?.destination ??
            runtime.route?.destination;
        if (
            vehicle.movementState !== 'running' ||
            currentPath?.step.kind !== 'lane' ||
            source === undefined ||
            destination === undefined
        ) {
            return { success: false, reason: 'invalid-vehicle-route' };
        }

        const target = findAdjacentLane(
            this.graph,
            currentPath.step.id,
            direction,
        );
        if (target === null) {
            return { success: false, reason: 'no-adjacent-lane' };
        }
        if (
            vehicle.progress + longitudinalDistance >=
            currentPath.metrics.length
        ) {
            return {
                success: false,
                reason: 'insufficient-route-distance',
            };
        }

        const request = {
            graph: this.graph,
            layout,
            sourceLaneId: currentPath.step.id,
            targetLaneId: target.id,
            startDistance: getAbsoluteLaneProgress(runtime),
            longitudinalDistance,
            vehicleLength: vehicle.length,
            vehicleWidth: vehicle.width,
            entryPath: {
                metrics: currentPath.metrics,
                distance: vehicle.progress,
            },
        };
        const initial: LaneChangeTrajectoryResult =
            buildLaneChangeTrajectory(request);
        if (!initial.success) {
            return { success: false, reason: initial.reason };
        }

        const found = findShortestRoute(
            this.graph,
            { laneId: target.id, distance: initial.targetEndDistance },
            destination,
        );
        if (!found.success) {
            return { success: false, reason: 'unreachable-destination' };
        }

        const continuation: VehicleRoute =
            createVehicleRouteFromCalculatedRoute(found.route);
        const continuationPaths: readonly VehicleRoutePath[] =
            resolveVehicleRoutePaths(this.graph, continuation);
        const targetPath: VehicleRoutePath | undefined = continuationPaths[0];
        if (
            targetPath === undefined ||
            continuationPaths.length !== continuation.steps.length
        ) {
            return { success: false, reason: 'invalid-continuation' };
        }

        const trajectory: LaneChangeTrajectoryResult =
            buildLaneChangeTrajectory({
                ...request,
                exitPath: {
                    metrics: targetPath.metrics,
                    laneStartDistance: initial.targetEndDistance,
                },
            });
        if (!trajectory.success) {
            return { success: false, reason: trajectory.reason };
        }

        const metrics: VehiclePathMetrics | null = createVehiclePathMetrics(
            trajectory.points,
        );
        if (metrics === null || metrics.length <= DISTANCE_EPSILON) {
            return { success: false, reason: 'invalid-geometry' };
        }

        const minimumDistance: number = Math.max(
            vehicle.length * MINIMUM_LANE_CHANGE_DISTANCE_FACTOR,
            source.width * 0.75,
            vehicle.width * 2,
        );
        const actualDuration: number = estimateVehicleTravelTimeSeconds(
            vehicle,
            metrics.length,
        );
        if (
            actualDuration > TARGET_LANE_CHANGE_DURATION_SECONDS &&
            longitudinalDistance > minimumDistance + DISTANCE_EPSILON &&
            adjustmentCount < 6
        ) {
            const adjustedDistance: number = Math.max(
                minimumDistance,
                longitudinalDistance *
                    (TARGET_LANE_CHANGE_DURATION_SECONDS / actualDuration),
            );
            if (adjustedDistance < longitudinalDistance - DISTANCE_EPSILON) {
                return this.prepareLaneChange(
                    runtime,
                    layout,
                    direction,
                    adjustedDistance,
                    adjustmentCount + 1,
                );
            }
        }

        if (
            actualDuration > MAXIMUM_LANE_CHANGE_DURATION_SECONDS &&
            longitudinalDistance > minimumDistance + DISTANCE_EPSILON
        ) {
            return { success: false, reason: 'insufficient-distance' };
        }

        const marking = evaluateLaneChangeMarkingTrajectory(
            this.experimentalLaneChangeMarkings,
            source.id,
            target.id,
            trajectory.points,
            vehicle.length,
            vehicle.width,
        );
        if (marking !== 'permitted') {
            return { success: false, reason: marking };
        }

        const admission = evaluateLaneChangeAdmission({
            source,
            target,
            maneuver: metrics,
            vehicle: runtime,
            vehicles: [...this.vehicles.values()],
        });
        if (!admission.success) return admission;

        return {
            success: true,
            maneuver: {
                sourceLaneId: currentPath.step.id,
                targetLaneId: target.id,
                direction,
                metrics,
                sourceStartProgress: vehicle.progress,
                sourceDistance: longitudinalDistance,
                sourceLaneGeometry: Object.freeze(
                    source.centerline.map((point) =>
                        Object.freeze({ ...point }),
                    ),
                ),
                targetLaneGeometry: Object.freeze(
                    target.centerline.map((point) =>
                        Object.freeze({ ...point }),
                    ),
                ),
                continuation,
                continuationPaths,
                progress: 0,
            },
        };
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
        return this.laneChangeRejections.get(vehicleId) ?? null;
    }

    /**
     * Returns the latest traffic-distribution decision for development inspection.
     */
    getTrafficDistributionDecision(vehicleId: VehicleId): string | null {
        return this.trafficDistributionDecisions.get(vehicleId) ?? null;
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
            this.laneChangeRejections.clear();
            this.trafficDistributionDecisions.clear();
            this.vehiclesWaitingForRoute.clear();
            this.completedVehicles.clear();
            this.junctionCoordinator.reset();
            this.blockedExitAdmissionDenials = 0;
            this.deadlockBreakResolutions = 0;
            this.deadlockRecoveryAttempts = 0;
            this.priorityCycleResolutions = 0;
            this.resolvedDeadlocks = 0;
            this.successfulJunctionExits = 0;
            this.totalJunctionAdmissions = 0;
            this.rerouteCount = 0;
            this.gridlockCheckSeconds = 0;
            this.deadlockFirstObservedSecondsByKey.clear();
            this.deadlockGroupKeys.clear();
            this.physicalCollisionBlockerIdsByVehicle.clear();
            this.stoppedLeaderId = null;
            this.simulationSeconds = 0;
            this.trafficDiagnostics = createEmptyTrafficDiagnostics();
            return;
        }

        this.vehicles.delete(vehicleId);
        this.laneChangeRejections.delete(vehicleId);
        this.trafficDistributionDecisions.delete(vehicleId);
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
        restoredRuntime.mandatoryTurnRetrySeconds =
            runtime.mandatoryTurnRetrySeconds;
        restoredRuntime.discretionaryLaneChangeCooldownSeconds =
            runtime.discretionaryLaneChangeCooldownSeconds;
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

    private restoreExecutingLaneChangeRuntime(
        runtime: VehicleRuntime,
        maneuver: VehicleLaneChange,
        restoredRoute: ReconciledVehicleRoute,
        wasWaitingForRoute: boolean,
    ): boolean {
        const routePaths: readonly VehicleRoutePath[] =
            resolveVehicleRoutePaths(this.graph, restoredRoute.route);
        if (
            routePaths.length !== restoredRoute.route.steps.length ||
            routePaths[0]?.step.kind !== 'lane' ||
            routePaths[0].step.id !== maneuver.sourceLaneId
        ) {
            return false;
        }

        const continuation: ReconciledLaneChangeContinuation | null =
            createReconciledLaneChangeContinuation(this.graph, maneuver);
        if (continuation === null) return false;

        const currentVehicle: Vehicle = wasWaitingForRoute
            ? Object.freeze({
                  ...runtime.currentVehicle,
                  movementState: this.isPausedByUser ? 'paused' : 'running',
                  speed: 0,
              })
            : runtime.currentVehicle;
        const restoredRuntime: VehicleRuntime = {
            ...runtime,
            currentVehicle,
            previousVehicle: wasWaitingForRoute
                ? currentVehicle
                : runtime.previousVehicle,
            route: restoredRoute.route,
            routePaths,
            routeStepIndex: 0,
            laneChange: {
                ...maneuver,
                continuation: continuation.route,
                continuationPaths: continuation.paths,
                continuationShouldPause: continuation.shouldPause,
            },
            suspendedLaneChange: null,
            waitingLaneGeometry: null,
        };
        this.vehicles.set(currentVehicle.id, restoredRuntime);
        return true;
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

    private retainWaitingVehicle(
        runtime: VehicleRuntime,
        suspendedLaneChange: VehicleLaneChange | null = runtime.suspendedLaneChange,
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
            suspendedLaneChange,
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

    private advanceFixedStepForVehicles(): void {
        this.simulationSeconds += this.fixedStepSeconds;
        for (const runtime of this.trafficSignalRuntimes.values()) {
            runtime.advance(this.fixedStepSeconds);
        }
        this.advanceCourtesySignalTimers();
        this.updateReactionDelays();
        this.prepareMandatoryTurnLaneChanges();
        this.prepareTrafficDistributionLaneChanges();
        this.prepareDiscretionaryOvertakes();

        const plans: Map<VehicleId, VehicleStepPlan> = new Map();
        const visitingVehicleIds: Set<VehicleId> = new Set();
        const junctionStopDistances: ReadonlyMap<VehicleId, number> =
            this.createJunctionStopDistances();
        const laneChangeContext = createLaneChangeFollowingContext(
            this.graph,
            this.vehicles,
            this.fixedStepSeconds,
        );

        for (const runtime of this.vehicles.values()) {
            if (runtime.currentVehicle.movementState !== 'running') {
                continue;
            }

            calculateVehicleStepPlan(
                runtime,
                this.vehicles,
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

            if (plan === undefined) {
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

            if (runtime.currentVehicle.movementState === 'completed') {
                completedVehicleIds.push(runtime.currentVehicle.id);
                this.completedVehicles.set(
                    runtime.currentVehicle.id,
                    runtime.currentVehicle,
                );
            }
        }

        this.activateReadyLaneChanges();
        this.rerouteWaitingVehicles(plans);

        for (const vehicleId of completedVehicleIds) {
            this.vehicles.delete(vehicleId);
            this.laneChangeRejections.delete(vehicleId);
            this.trafficDistributionDecisions.delete(vehicleId);
        }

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
        );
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
        const statesByVehicleId: Map<VehicleId, JunctionVehicleState> =
            new Map();
        const dependenciesByVehicleId: Map<
            VehicleId,
            readonly VehicleBlockingDependency[]
        > = new Map();

        for (const runtime of stalledRuntimes) {
            const state: JunctionVehicleState | null =
                this.createJunctionStateForRuntime(runtime);

            if (state !== null) {
                statesByVehicleId.set(runtime.currentVehicle.id, state);
            }
        }

        for (const runtime of stalledRuntimes) {
            const dependencies: Map<string, VehicleBlockingDependency> =
                new Map();
            const vehicleId: VehicleId = runtime.currentVehicle.id;
            const leader: VehicleLeader | null = findLeader(
                runtime,
                this.vehicles,
            );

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
        for (const runtime of this.vehicles.values()) {
            if (runtime.currentVehicle.movementState !== 'running') {
                continue;
            }

            const leader: VehicleLeader | null = findLeader(
                runtime,
                this.vehicles,
            );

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
            if (!plans.has(runtime.currentVehicle.id)) {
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

        const leader: VehicleLeader | null = findLeader(runtime, this.vehicles);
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
            this.laneChangeRejections.set(
                runtime.currentVehicle.id,
                'route-changed',
            );
            runtime.laneChange = null;
        }
        runtime.route = detourRoute;
        runtime.routePaths = detourPaths;
        runtime.routeStepIndex = 0;
        runtime.completedStopConnectionId = null;
        if (runtime.isAutomaticMandatoryTurnIntent) {
            this.updateAutonomousTurnRouteIntent(runtime);
        }
        this.rerouteCount += 1;
    }

    private getExitLanes(): readonly LaneEndpoint[] {
        this.exitLanes ??= findExitLaneEndpoints(this.graph);
        return this.exitLanes;
    }

    private createJunctionStopDistances(): ReadonlyMap<VehicleId, number> {
        const junctionVehicles: JunctionVehicleState[] = [];
        const junctionStatesByVehicleId: Map<VehicleId, JunctionVehicleState> =
            new Map();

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

            if (state !== null) {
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

        for (const runtime of this.vehicles.values()) {
            const vehicle: Vehicle = runtime.currentVehicle;
            const currentPath: VehicleRoutePath | undefined =
                runtime.routePaths[runtime.routeStepIndex];
            const intendedStopDistance: number | null =
                this.getMandatoryTurnWaitDistance(runtime, currentPath);
            if (intendedStopDistance !== null) {
                stopDistances.set(vehicle.id, intendedStopDistance);
                continue;
            }
            const junctionState: JunctionVehicleState | undefined =
                junctionStatesByVehicleId.get(vehicle.id);
            const isMandatoryStop: boolean =
                junctionState?.approachControl === 'stop' &&
                junctionState.hasCompletedStop !== true;

            if (
                !isMandatoryStop &&
                !admission.yieldingVehicleIds.has(vehicle.id)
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

    private getMandatoryTurnWaitDistance(
        runtime: VehicleRuntime,
        currentPath: VehicleRoutePath | undefined,
    ): number | null {
        if (!this.allowsMultiVehicleLaneChanges) return null;
        const intendedRoute: VehicleRoute | null = runtime.mandatoryTurnIntent;
        if (intendedRoute === null || currentPath?.step.kind !== 'lane') {
            return null;
        }
        const intendedLaneStepIndex: number = findMatchingIntendedLaneStep(
            intendedRoute,
            this.graph,
            currentPath.step.id,
            runtime.routeStepIndex,
        );
        if (intendedLaneStepIndex < 0) return null;
        const plan = planMandatoryTurnLane({
            graph: this.graph,
            currentLaneId: currentPath.step.id,
            intendedLaneStepIndex,
            intendedRoute,
        });
        if (plan.status !== 'change-required') return null;
        const distanceToTurn: number =
            currentPath.metrics.length - runtime.currentVehicle.progress;
        if (distanceToTurn > MANDATORY_TURN_PREPARATION_DISTANCE) return null;
        const source: Lane | undefined = this.graph.lanes.find(
            (lane) => lane.id === currentPath.step.id,
        );
        if (source === undefined) return null;
        const minimumChangeDistance: number = Math.max(
            runtime.currentVehicle.length * MINIMUM_LANE_CHANGE_DISTANCE_FACTOR,
            source.width * 0.75,
            runtime.currentVehicle.width * 2,
        );
        const isLaneChangeReady: boolean =
            runtime.currentVehicle.path?.id === plan.intendedLaneId ||
            runtime.currentVehicle.path?.id === plan.nextLaneId ||
            runtime.laneChange?.targetLaneId === plan.nextLaneId;
        return isLaneChangeReady
            ? null
            : Math.max(
                  0,
                  distanceToTurn -
                      runtime.currentVehicle.length * 2 -
                      minimumChangeDistance,
              );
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

        for (const runtime of this.vehicles.values()) {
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
                !this.junctionCoordinator.hasConflicts(nextPath.step.id)
            ) {
                continue;
            }

            const check: ReceivingLaneCheck = checkReceivingLane(
                runtime,
                targetLaneId,
                this.vehicles,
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

    /**
     * Starts maneuvers whose signal time elapsed during the finished step.
     *
     * Runs after all vehicles advanced to the same simulation boundary. Each
     * maneuver is revalidated and its trajectory is rebuilt from the actual
     * source-lane position and speed. Lateral movement begins on the next step,
     * which is planned and collision-checked along that trajectory.
     */
    private activateReadyLaneChanges(): void {
        const layout: RoadRenderLayout | null =
            this.experimentalLaneChangeLayout;
        if (layout === null) {
            return;
        }

        const readyRuntimes: VehicleRuntime[] = [];
        for (const runtime of this.vehicles.values()) {
            if (
                runtime.laneChange?.phase === 'signaling' &&
                runtime.laneChange.signalRemainingSeconds <= 0
            ) {
                readyRuntimes.push(runtime);
            }
        }
        readyRuntimes.sort(compareVehicleRuntimes);

        for (const runtime of readyRuntimes) {
            const maneuver: VehicleLaneChange = runtime.laneChange!;
            const rejection: string | null = this.findLaneChangeInvalidation(
                runtime,
                maneuver,
            );
            const prepared: LaneChangePreparationResult =
                rejection === null
                    ? this.prepareLaneChange(
                          runtime,
                          layout,
                          maneuver.direction,
                          maneuver.sourceDistance,
                      )
                    : { success: false, reason: rejection };
            if (!prepared.success) {
                this.laneChangeRejections.set(
                    runtime.currentVehicle.id,
                    prepared.reason,
                );
                runtime.laneChange = null;
                continue;
            }

            runtime.laneChange = {
                ...prepared.maneuver,
                phase: 'executing',
                signalRemainingSeconds: 0,
            };
        }
    }

    /**
     * Reports why a signaling maneuver no longer matches the vehicle.
     */
    private findLaneChangeInvalidation(
        runtime: VehicleRuntime,
        maneuver: VehicleLaneChange,
    ): string | null {
        const currentPath: VehicleRoutePath | undefined =
            runtime.routePaths[runtime.routeStepIndex];
        if (
            currentPath?.step.kind !== 'lane' ||
            currentPath.step.id !== maneuver.sourceLaneId
        ) {
            return 'source-lane-changed';
        }

        const target = findAdjacentLane(
            this.graph,
            maneuver.sourceLaneId,
            maneuver.direction,
        );
        return target?.id === maneuver.targetLaneId
            ? null
            : 'target-lane-changed';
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
                runtime.routeStepIndex,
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

    private prepareDiscretionaryOvertakes(): void {
        if (
            !this.allowsExperimentalOvertaking ||
            this.experimentalLaneChangeLayout === null
        ) {
            return;
        }
        for (const runtime of this.vehicles.values()) {
            if (
                this.hasImminentMandatoryTurn(runtime) ||
                runtime.currentVehicle.movementState !== 'running' ||
                runtime.laneChange !== null
            ) {
                continue;
            }
            if (runtime.overtaking !== null) {
                this.advanceOvertaking(runtime);
                continue;
            }
            this.considerOvertaking(runtime);
        }
    }

    private considerOvertaking(runtime: VehicleRuntime): void {
        const path: VehicleRoutePath | undefined =
            runtime.routePaths[runtime.routeStepIndex];
        if (path?.step.kind !== 'lane') return;
        const lane: Lane | undefined = this.graph.lanes.find(
            (candidate) => candidate.id === path.step.id,
        );
        const passingLane: Lane | null =
            lane === undefined
                ? null
                : findAdjacentLane(this.graph, lane.id, 'left');
        if (lane === undefined || passingLane === null) return;
        const remainingLaneDistance: number =
            path.metrics.length - runtime.currentVehicle.progress;
        if (
            remainingLaneDistance <
            OVERTAKING_MINIMUM_MANEUVER_DISTANCE + OVERTAKING_LANE_END_BUFFER
        ) {
            return;
        }
        const leader: VehicleRuntime | undefined =
            this.findOvertakingLeader(runtime);
        if (leader === undefined) return;
        const request = this.requestLaneChange(
            runtime.currentVehicle.id,
            'left',
            Math.min(
                OVERTAKING_MAXIMUM_MANEUVER_DISTANCE,
                Math.max(
                    OVERTAKING_MINIMUM_MANEUVER_DISTANCE,
                    remainingLaneDistance - OVERTAKING_LANE_END_BUFFER,
                ),
            ),
        );
        if (!request.success) return;
        runtime.overtaking = {
            leaderId: leader.currentVehicle.id,
            sourceLaneId: lane.id,
            passingLaneId: passingLane.id,
            phase: 'passing',
            retrySeconds: 0,
        };
    }

    private findOvertakingLeader(
        runtime: VehicleRuntime,
    ): VehicleRuntime | undefined {
        let nearestLeader: VehicleRuntime | undefined;
        let nearestDistance: number = OVERTAKING_LEADER_DETECTION_DISTANCE;
        for (const candidate of this.vehicles.values()) {
            if (
                candidate.currentVehicle.id === runtime.currentVehicle.id ||
                candidate.currentVehicle.speed <
                    OVERTAKING_MINIMUM_LEADER_SPEED ||
                candidate.currentVehicle.speed +
                    OVERTAKING_MINIMUM_SPEED_ADVANTAGE >=
                    runtime.currentVehicle.speed
            ) {
                continue;
            }
            const distance: number | null = getDistanceToVehicleAhead(
                runtime,
                candidate,
            );
            if (distance === null || distance >= nearestDistance) continue;
            nearestLeader = candidate;
            nearestDistance = distance;
        }
        return nearestLeader;
    }

    private advanceOvertaking(runtime: VehicleRuntime): void {
        const overtaking: VehicleOvertaking | null = runtime.overtaking;
        if (overtaking === null) return;
        const laneId: string | undefined =
            runtime.currentVehicle.path?.kind === 'lane'
                ? runtime.currentVehicle.path.id
                : undefined;
        if (overtaking.phase === 'cooldown') {
            overtaking.retrySeconds -= this.fixedStepSeconds;
            if (overtaking.retrySeconds <= 0) runtime.overtaking = null;
            return;
        }
        if (overtaking.retrySeconds > 0) {
            overtaking.retrySeconds = Math.max(
                0,
                overtaking.retrySeconds - this.fixedStepSeconds,
            );
            return;
        }
        if (overtaking.phase === 'returning') {
            if (laneId === overtaking.sourceLaneId) {
                overtaking.phase = 'cooldown';
                overtaking.retrySeconds = OVERTAKING_COOLDOWN_SECONDS;
            } else if (laneId === overtaking.passingLaneId) {
                overtaking.phase = 'passing';
            } else {
                runtime.overtaking = null;
            }
            return;
        }
        if (laneId !== overtaking.passingLaneId) {
            if (laneId === overtaking.sourceLaneId) {
                overtaking.phase = 'cooldown';
                overtaking.retrySeconds = OVERTAKING_COOLDOWN_SECONDS;
            } else {
                runtime.overtaking = null;
            }
            return;
        }
        if (!this.hasPassedOvertakingLeader(runtime, overtaking)) return;
        const request = this.requestLaneChange(
            runtime.currentVehicle.id,
            'right',
            OVERTAKING_RETURN_MANEUVER_DISTANCE,
        );
        if (request.success) {
            overtaking.phase = 'returning';
            return;
        }
        overtaking.retrySeconds = OVERTAKING_RETRY_SECONDS;
    }

    private hasPassedOvertakingLeader(
        runtime: VehicleRuntime,
        overtaking: VehicleOvertaking,
    ): boolean {
        const leader: VehicleRuntime | undefined = this.vehicles.get(
            overtaking.leaderId,
        );
        return (
            leader === undefined ||
            leader.currentVehicle.path?.id !== overtaking.sourceLaneId ||
            getAbsoluteLaneProgress(runtime) >
                getAbsoluteLaneProgress(leader) +
                    (runtime.currentVehicle.length +
                        leader.currentVehicle.length) /
                        2 +
                    OVERTAKING_PASSING_CLEARANCE
        );
    }

    private prepareTrafficDistributionLaneChanges(): void {
        if (
            !this.allowsExperimentalTrafficDistribution ||
            this.experimentalLaneChangeLayout === null
        ) {
            return;
        }
        for (const runtime of this.vehicles.values()) {
            if (this.hasImminentMandatoryTurn(runtime)) {
                this.setTrafficDistributionDecision(
                    runtime,
                    'mandatory-turn-priority',
                );
                continue;
            }
            if (
                runtime.overtaking !== null &&
                runtime.overtaking.phase !== 'cooldown' &&
                (runtime.overtaking.phase !== 'passing' ||
                    runtime.currentVehicle.path?.id !==
                        runtime.overtaking.passingLaneId ||
                    !this.hasPassedOvertakingLeader(
                        runtime,
                        runtime.overtaking,
                    ))
            ) {
                this.setTrafficDistributionDecision(
                    runtime,
                    'overtaking-priority',
                );
                continue;
            }
            if (runtime.laneChange !== null) {
                this.setTrafficDistributionDecision(
                    runtime,
                    'lane-change-active',
                );
                continue;
            }
            if (runtime.currentVehicle.movementState !== 'running') {
                this.setTrafficDistributionDecision(
                    runtime,
                    'vehicle-not-running',
                );
                continue;
            }
            if (runtime.discretionaryLaneChangeCooldownSeconds > 0) {
                runtime.discretionaryLaneChangeCooldownSeconds = Math.max(
                    0,
                    runtime.discretionaryLaneChangeCooldownSeconds -
                        this.fixedStepSeconds,
                );
                continue;
            }
            this.considerTrafficDistributionLaneChange(runtime);
        }
    }

    private considerTrafficDistributionLaneChange(
        runtime: VehicleRuntime,
    ): void {
        const currentPath: VehicleRoutePath | undefined =
            runtime.routePaths[runtime.routeStepIndex];
        const destination: RoutingLanePosition | undefined =
            runtime.route?.destination;
        if (currentPath?.step.kind !== 'lane' || destination === undefined) {
            return;
        }
        const currentDelay: number = estimateLaneTrafficDelaySeconds({
            laneCenterline: currentPath.metrics.points,
            laneId: currentPath.step.id,
            subject: runtime,
            vehicles: this.vehicles.values(),
            lookaheadDistance: TRAFFIC_DISTRIBUTION_LOOKAHEAD_DISTANCE,
        });
        if (currentDelay < TRAFFIC_DISTRIBUTION_MINIMUM_BENEFIT_SECONDS) {
            this.setTrafficDistributionDecision(
                runtime,
                'insufficient-current-delay',
            );
            return;
        }
        runtime.discretionaryLaneChangeCooldownSeconds =
            TRAFFIC_DISTRIBUTION_RETRY_SECONDS;
        const currentMovements: readonly RouteMovement[] =
            this.getRouteMovements(runtime.routePaths, runtime.routeStepIndex);
        let bestDirection: LaneChangeDirection | null = null;
        let bestDelay: number = currentDelay;
        let hasCompatibleLane: boolean = false;
        for (const direction of ['left', 'right'] as const) {
            const target = findAdjacentLane(
                this.graph,
                currentPath.step.id,
                direction,
            );
            if (
                target === null ||
                !this.hasCompatibleLaneContinuation(
                    runtime,
                    target,
                    destination,
                    currentMovements,
                )
            ) {
                continue;
            }
            hasCompatibleLane = true;
            const candidateDelay: number = estimateLaneTrafficDelaySeconds({
                laneCenterline: target.centerline,
                laneId: target.id,
                subject: runtime,
                vehicles: this.vehicles.values(),
                lookaheadDistance: TRAFFIC_DISTRIBUTION_LOOKAHEAD_DISTANCE,
            });
            if (candidateDelay < bestDelay) {
                bestDirection = direction;
                bestDelay = candidateDelay;
            }
        }
        if (
            bestDirection === null ||
            currentDelay - bestDelay <
                TRAFFIC_DISTRIBUTION_MINIMUM_BENEFIT_SECONDS
        ) {
            this.setTrafficDistributionDecision(
                runtime,
                hasCompatibleLane
                    ? 'insignificant-lane-benefit'
                    : 'no-compatible-lane',
            );
            return;
        }
        const remainingDistance: number =
            currentPath.metrics.length - runtime.currentVehicle.progress;
        if (
            remainingDistance <
            TRAFFIC_DISTRIBUTION_MINIMUM_DISTANCE +
                TRAFFIC_DISTRIBUTION_LANE_END_BUFFER
        ) {
            this.setTrafficDistributionDecision(
                runtime,
                'insufficient-route-distance',
            );
            return;
        }
        const request = this.requestLaneChange(
            runtime.currentVehicle.id,
            bestDirection,
            Math.min(
                TRAFFIC_DISTRIBUTION_MAXIMUM_DISTANCE,
                Math.max(
                    TRAFFIC_DISTRIBUTION_MINIMUM_DISTANCE,
                    remainingDistance - TRAFFIC_DISTRIBUTION_LANE_END_BUFFER,
                ),
            ),
        );
        if (request.success) {
            runtime.overtaking = null;
        }
        this.setTrafficDistributionDecision(
            runtime,
            request.success
                ? 'lane-change-requested'
                : `lane-change-rejected:${request.reason}`,
        );
        runtime.discretionaryLaneChangeCooldownSeconds = request.success
            ? TRAFFIC_DISTRIBUTION_COOLDOWN_SECONDS
            : TRAFFIC_DISTRIBUTION_RETRY_SECONDS;
    }

    private setTrafficDistributionDecision(
        runtime: VehicleRuntime,
        decision: string,
    ): void {
        this.trafficDistributionDecisions.set(
            runtime.currentVehicle.id,
            decision,
        );
    }

    private hasCompatibleLaneContinuation(
        runtime: VehicleRuntime,
        target: Lane,
        destination: RoutingLanePosition,
        currentMovements: readonly RouteMovement[],
    ): boolean {
        const targetMetrics = createVehiclePathMetrics(target.centerline);
        if (targetMetrics === null) return false;
        const startDistance: number = Math.min(
            getAbsoluteLaneProgress(runtime),
            targetMetrics.length,
        );
        const candidateRoute = findShortestRoute(
            this.graph,
            { laneId: target.id, distance: startDistance },
            destination,
        );
        if (!candidateRoute.success) return false;
        const candidateMovements: readonly RouteMovement[] =
            candidateRoute.route.steps.flatMap((step) => {
                if (step.kind !== 'connection') return [];
                const connection = this.graph.connections.find(
                    (candidate) => candidate.id === step.id,
                );
                return connection === undefined
                    ? []
                    : [
                          {
                              movement: connection.movement,
                              nodeId: connection.nodeId,
                          },
                      ];
            });
        return preservesRouteMovements(currentMovements, candidateMovements);
    }

    private getRouteMovements(
        routePaths: readonly VehicleRoutePath[],
        startIndex: number,
    ): readonly RouteMovement[] {
        return routePaths.slice(startIndex + 1).flatMap((path) => {
            if (path.step.kind !== 'connection') return [];
            const connection = this.graph.connections.find(
                (candidate) => candidate.id === path.step.id,
            );
            return connection === undefined
                ? []
                : [
                      {
                          movement: connection.movement,
                          nodeId: connection.nodeId,
                      },
                  ];
        });
    }

    private prepareMandatoryTurnLaneChanges(): void {
        const layout: RoadRenderLayout | null =
            this.experimentalLaneChangeLayout;
        if (
            !this.allowsMultiVehicleLaneChanges ||
            layout === null ||
            this.experimentalLaneChangeMarkings === null
        ) {
            return;
        }
        for (const runtime of this.vehicles.values()) {
            if (
                this.isAutonomousLaneChangingEnabled &&
                runtime.autonomousIntentRouteStepIndex !==
                    runtime.routeStepIndex
            ) {
                this.updateAutonomousTurnRouteIntent(runtime);
            }
            const intendedRoute: VehicleRoute | null =
                runtime.mandatoryTurnIntent;
            if (
                intendedRoute === null ||
                runtime.laneChange?.phase === 'executing' ||
                runtime.currentVehicle.movementState !== 'running'
            ) {
                runtime.mandatoryTurnRetrySeconds = Math.max(
                    0,
                    runtime.mandatoryTurnRetrySeconds - this.fixedStepSeconds,
                );
                continue;
            }
            const currentPath: VehicleRoutePath | undefined =
                runtime.routePaths[runtime.routeStepIndex];
            if (currentPath?.step.kind !== 'lane') continue;
            const intendedLaneStepIndex: number = findMatchingIntendedLaneStep(
                intendedRoute,
                this.graph,
                currentPath.step.id,
                runtime.routeStepIndex,
            );
            if (intendedLaneStepIndex < 0) continue;
            const plan = planMandatoryTurnLane({
                graph: this.graph,
                currentLaneId: currentPath.step.id,
                intendedLaneStepIndex,
                intendedRoute,
            });
            const distanceToTurn: number =
                currentPath.metrics.length - runtime.currentVehicle.progress;
            if (distanceToTurn > MANDATORY_TURN_PREPARATION_DISTANCE) continue;
            if (
                runtime.laneChange?.phase === 'signaling' &&
                ((plan.status === 'change-required' &&
                    runtime.laneChange.targetLaneId !== plan.nextLaneId) ||
                    plan.status === 'ready')
            ) {
                this.cancelLaneChange(runtime.currentVehicle.id);
                runtime.overtaking = null;
            }
            if (
                plan.status !== 'change-required' ||
                runtime.laneChange !== null
            ) {
                continue;
            }
            if (runtime.mandatoryTurnRetrySeconds > 0) {
                runtime.mandatoryTurnRetrySeconds = Math.max(
                    0,
                    runtime.mandatoryTurnRetrySeconds - this.fixedStepSeconds,
                );
                continue;
            }
            const distance: number = Math.max(
                0,
                Math.min(
                    distanceToTurn - runtime.currentVehicle.length * 2,
                    MANDATORY_TURN_PREPARATION_DISTANCE,
                ),
            );
            const request = this.requestLaneChange(
                runtime.currentVehicle.id,
                plan.direction,
                distance,
            );
            if (request.success) {
                runtime.overtaking = null;
            }
            runtime.mandatoryTurnRetrySeconds = request.success
                ? 0
                : Math.max(this.fixedStepSeconds * 3, 0.3);
        }
    }

    private hasImminentMandatoryTurn(runtime: VehicleRuntime): boolean {
        const intendedRoute: VehicleRoute | null = runtime.mandatoryTurnIntent;
        const currentPath: VehicleRoutePath | undefined =
            runtime.routePaths[runtime.routeStepIndex];
        if (intendedRoute === null || currentPath?.step.kind !== 'lane') {
            return false;
        }
        if (
            currentPath.metrics.length - runtime.currentVehicle.progress >
            MANDATORY_TURN_PREPARATION_DISTANCE
        ) {
            return false;
        }
        const intendedLaneStepIndex: number = findMatchingIntendedLaneStep(
            intendedRoute,
            this.graph,
            currentPath.step.id,
            runtime.routeStepIndex,
        );
        if (intendedLaneStepIndex < 0) return false;
        const plan = planMandatoryTurnLane({
            graph: this.graph,
            currentLaneId: currentPath.step.id,
            intendedLaneStepIndex,
            intendedRoute,
        });
        return plan.status === 'ready' || plan.status === 'change-required';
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

    private updateAutonomousTurnRouteIntent(runtime: VehicleRuntime): void {
        runtime.autonomousIntentRouteStepIndex = runtime.routeStepIndex;
        if (
            runtime.mandatoryTurnIntent !== null &&
            !runtime.isAutomaticMandatoryTurnIntent
        ) {
            return;
        }

        const currentPath: VehicleRoutePath | undefined =
            runtime.routePaths[runtime.routeStepIndex];
        const destination: RoutingLanePosition | undefined =
            runtime.route?.destination;
        const currentLane: Lane | undefined =
            currentPath?.step.kind === 'lane'
                ? this.graph.lanes.find(
                      (lane) => lane.id === currentPath.step.id,
                  )
                : undefined;
        if (
            currentPath?.step.kind !== 'lane' ||
            currentLane === undefined ||
            destination === undefined
        ) {
            runtime.mandatoryTurnIntent = null;
            runtime.isAutomaticMandatoryTurnIntent = false;
            return;
        }

        const intent: VehicleRoute | null = findAutonomousTurnRouteIntent(
            this.graph,
            currentLane,
            runtime.currentVehicle.progress,
            currentPath.metrics.length,
            destination,
            runtime.avoidedConnectionIds,
        );
        runtime.mandatoryTurnIntent = intent;
        runtime.isAutomaticMandatoryTurnIntent = intent !== null;
        runtime.mandatoryTurnRetrySeconds = 0;
    }

    private hasRunningVehicle(): boolean {
        return [...this.vehicles.values()].some(
            (runtime) => runtime.currentVehicle.movementState === 'running',
        );
    }
}

function findMatchingIntendedLaneStep(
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

interface ReconciledVehicleRoute {
    readonly initialDistance: number;
    readonly route: VehicleRoute;
    readonly shouldPause: boolean;
}

interface ReconciledLaneChangeContinuation {
    readonly paths: readonly VehicleRoutePath[];
    readonly route: VehicleRoute;
    readonly shouldPause: boolean;
}

function hasSameRuntimeCurrentLaneGeometry(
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

function hasSameLaneChangeGeometry(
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

function createReconciledLaneChangeContinuation(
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

function createAdmittedConnectionGraph(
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

function getTransientConnectionIds(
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

function createReconciledVehicleRoute(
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

function createVehicleRouteFromCalculatedRoute(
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

function areSameLaneGeometry(
    previousCenterline: readonly RoadPoint[] | undefined,
    nextCenterline: readonly RoadPoint[] | undefined,
): boolean {
    return areSameRoadPathPoints(previousCenterline, nextCenterline);
}

function areSameConnectionGeometry(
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

function createEmptyTrafficDiagnostics(): TrafficSimulationDiagnostics {
    return Object.freeze({
        blockedVehicleIds: Object.freeze([]),
        blockingDependencies: Object.freeze([]),
        deadlockedVehicleIds: Object.freeze([]),
        deadlockGroups: Object.freeze([]),
        courtesy: Object.freeze({
            acceptedOffers: 0,
            activeAgreements: 0,
            completedAgreements: 0,
            eligibleJunctionCount: 0,
            expiredOrCancelledAgreements: 0,
            opportunities: 0,
            rejectedOffers: 0,
        }),
        deadlockRecoveryAttempts: 0,
        movingVehicleIds: Object.freeze([]),
        resolvedDeadlocks: 0,
        waitingVehicleIds: Object.freeze([]),
    });
}

function createTrafficDiagnostics(
    vehicles: ReadonlyMap<VehicleId, VehicleRuntime>,
    dependenciesByVehicleId: ReadonlyMap<
        VehicleId,
        readonly VehicleBlockingDependency[]
    >,
    deadlockGroups: readonly TrafficDeadlockGroup[],
    courtesy: TrafficSimulationDiagnostics['courtesy'],
    deadlockRecoveryAttempts: number,
    resolvedDeadlocks: number,
): TrafficSimulationDiagnostics {
    const blockedVehicleIds: VehicleId[] = [];
    const blockingDependencies: VehicleBlockingState[] = [];
    const movingVehicleIds: VehicleId[] = [];
    const waitingVehicleIds: VehicleId[] = [];
    const deadlockedVehicleIds: readonly VehicleId[] = deadlockGroups
        .flatMap((group) => group.vehicleIds)
        .sort();

    for (const runtime of vehicles.values()) {
        const vehicle: Vehicle = runtime.currentVehicle;

        if (vehicle.movementState !== 'running') {
            continue;
        }

        if (vehicle.speed > STANDSTILL_SPEED) {
            movingVehicleIds.push(vehicle.id);
            continue;
        }

        waitingVehicleIds.push(vehicle.id);

        if (
            (dependenciesByVehicleId.get(vehicle.id)?.length ?? 0) > 0 ||
            isBlockedByReceivingLane(runtime, vehicles)
        ) {
            blockedVehicleIds.push(vehicle.id);
        }

        const dependencies: readonly VehicleBlockingDependency[] =
            dependenciesByVehicleId.get(vehicle.id) ?? [];

        if (dependencies.length > 0) {
            blockingDependencies.push(
                Object.freeze({
                    dependencies: Object.freeze([...dependencies]),
                    vehicleId: vehicle.id,
                }),
            );
        }
    }

    return Object.freeze({
        blockedVehicleIds: Object.freeze(blockedVehicleIds.sort()),
        blockingDependencies: Object.freeze(
            blockingDependencies.sort((first, second) =>
                first.vehicleId.localeCompare(second.vehicleId),
            ),
        ),
        deadlockedVehicleIds: Object.freeze(deadlockedVehicleIds),
        deadlockGroups: Object.freeze([...deadlockGroups]),
        courtesy,
        deadlockRecoveryAttempts,
        movingVehicleIds: Object.freeze(movingVehicleIds.sort()),
        resolvedDeadlocks,
        waitingVehicleIds: Object.freeze(waitingVehicleIds.sort()),
    });
}

function getDeadlockGroupKey(group: GridlockGroup): string {
    return group.vehicleIds.join('|');
}

function addBlockingDependency(
    dependencies: Map<string, VehicleBlockingDependency>,
    blockerId: VehicleId,
    reason: VehicleBlockingReason,
): void {
    dependencies.set(`${blockerId}|${reason}`, { blockerId, reason });
}

function compareBlockingDependencies(
    first: VehicleBlockingDependency,
    second: VehicleBlockingDependency,
): number {
    return (
        first.blockerId.localeCompare(second.blockerId) ||
        first.reason.localeCompare(second.reason)
    );
}

function isBlockedByReceivingLane(
    runtime: VehicleRuntime,
    vehicles: ReadonlyMap<VehicleId, VehicleRuntime>,
): boolean {
    const targetLaneId: string | null = getApproachingTargetLaneId(runtime);

    return (
        targetLaneId !== null &&
        !checkReceivingLane(runtime, targetLaneId, vehicles).hasCapacity
    );
}

function resolveFixedStepSeconds(fixedStepSeconds: number | undefined): number {
    return fixedStepSeconds !== undefined &&
        Number.isFinite(fixedStepSeconds) &&
        fixedStepSeconds > 0
        ? fixedStepSeconds
        : DEFAULT_FIXED_STEP_SECONDS;
}

function getNonNegativeFiniteSeconds(elapsedSeconds: number): number {
    return Number.isFinite(elapsedSeconds) ? Math.max(elapsedSeconds, 0) : 0;
}
