import {
    LaneChangeHistory,
    type LaneChangeCause,
    type LaneChangeStatistics,
} from '#/traffic/vehicles/laneChangeHistory';
import { type Lane, type LaneGraph } from '#/traffic/lanes/laneGraph';
import type {
    ExperimentalLaneChangeGeometry,
    VehicleSimulationOptions,
} from '#/traffic/vehicles/vehicleSimulationTypes';
import {
    type VehicleLaneChange,
    type VehicleOvertaking,
    type VehicleRuntime,
} from '#/traffic/vehicles/vehicleSimulationRuntime';
import {
    type Vehicle,
    type VehicleId,
    type VehicleRoute,
    type VehicleRouteStep,
} from '#/traffic/vehicles/vehicleModel';
import {
    resolveVehicleRoutePaths,
    type VehicleRoutePath,
} from '#/traffic/vehicles/routePaths';
import { compareVehicleRuntimes } from '#/traffic/vehicles/vehicleCollisionPlanning';
import {
    estimateVehicleTravelTimeSeconds,
    getStableVehicleFraction,
} from '#/traffic/vehicles/vehicleMotionPlanning';
import { isHeavyVehicle } from '#/traffic/vehicles/vehicleTypes';
import {
    getDistanceToVehicleAhead,
    getAbsoluteLaneProgress,
} from '#/traffic/vehicles/vehicleRouteProgress';
import {
    findExitLaneEndpoints,
    type LaneEndpoint,
} from '#/traffic/routing/laneEndpoints';
import {
    findShortestRoute,
    type RouteSearchOptions,
} from '#/traffic/routing/routeFinder';
import type {
    CalculatedRoute,
    RoutingLanePosition,
    RoutingResult,
} from '#/traffic/routing/model';
import { DISTANCE_EPSILON } from '#/traffic/vehicles/vehicleSimulationConstants';
import { type RoadRenderLayout } from '#/roads/roadGeometry';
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
import {
    getMinimumOvertakingAdvantage,
    wantsToOvertake,
} from '#/traffic/vehicles/vehicleDrivers';
import { planMandatoryTurnLane } from '#/traffic/lanes/mandatoryTurnLanePlan';
import {
    estimateLaneTrafficDelaySeconds,
    preservesRouteMovements,
    type RouteMovement,
} from '#/traffic/vehicles/laneTrafficDelay';
import {
    collectLaneChangeReservations,
    findLaneChangeReservationConflict,
} from '#/traffic/vehicles/laneChangeReservations';
import {
    findFastestRouteOnRoad,
    selectTurnRouteIntent,
} from '#/traffic/vehicles/vehicleAutonomousRouteIntent';
import type { RoadCongestion } from '#/traffic/vehicles/roadCongestion';
import {
    LANE_CHANGE_SIGNAL_LEAD_SECONDS,
    MAXIMUM_LANE_CHANGE_DURATION_SECONDS,
    MINIMUM_LANE_CHANGE_DISTANCE_FACTOR,
    TARGET_LANE_CHANGE_DURATION_SECONDS,
} from '#/traffic/lanes/laneChangeDistance';
import {
    createVehiclePathMetrics,
    type VehiclePathMetrics,
} from '#/traffic/vehicles/vehiclePath';
import {
    findMatchingIntendedLaneStep,
    getIntendedRouteStepIndex,
    createVehicleRouteFromCalculatedRoute,
} from '#/traffic/vehicles/vehicleRouteReconciliation';
const MANDATORY_TURN_PREPARATION_DISTANCE: number = 38;
/** Shares of the available distance for quicker changes to a turn lane. */
const QUICK_LANE_CHANGE_SHARES: readonly number[] = [0.7, 0.5];
/** A detour must save at least about a tenth of the remaining time. */
const MINIMUM_OTHER_ROAD_COST_FACTOR: number = 1.1;
const OTHER_ROAD_COST_FACTOR_VARIATION: number = 0.3;
/** How long a driver holds for a preferred lane before using its own lane. */
const PREFERRED_LANE_PATIENCE_SECONDS: number = 5;
/** Longer wait of a driver whose plan needs the lane: missing it costs a lap. */
const PLANNED_LANE_PATIENCE_SECONDS: number = 15;
const OVERTAKING_MINIMUM_SPEED_ADVANTAGE: number = 0.5;
const OVERTAKING_MINIMUM_LEADER_SPEED: number = 0.25;
const OVERTAKING_LEADER_DETECTION_DISTANCE: number = 28;
const OVERTAKING_MINIMUM_MANEUVER_DISTANCE: number = 12;
const OVERTAKING_MAXIMUM_MANEUVER_DISTANCE: number = 24;
const OVERTAKING_RETURN_MANEUVER_DISTANCE: number = 12;
const OVERTAKING_LANE_END_BUFFER: number = 8;
const OVERTAKING_PASSING_CLEARANCE: number = 5;
const OVERTAKING_RETRY_SECONDS: number = 0.5;
/** Distance at which a driver has caught up with a slower vehicle. */
const OVERTAKING_DECISION_DISTANCE: number = 14;
/** Time in which a driver moves to the passing lane. */
const OVERTAKING_MANEUVER_SECONDS: number = 3;
const OVERTAKING_MINIMUM_DRIVER_DISTANCE: number = 6;
/** Time after which a driver who refused to pass thinks about it again. */
const OVERTAKING_DECISION_SECONDS: number = 10;
const OVERTAKING_COOLDOWN_SECONDS: number = 12;
const TRAFFIC_DISTRIBUTION_LOOKAHEAD_DISTANCE: number = 40;
const TRAFFIC_DISTRIBUTION_MINIMUM_BENEFIT_SECONDS: number = 2.5;
const TRAFFIC_DISTRIBUTION_MINIMUM_DISTANCE: number = 12;
const TRAFFIC_DISTRIBUTION_MAXIMUM_DISTANCE: number = 24;
const TRAFFIC_DISTRIBUTION_LANE_END_BUFFER: number = 8;
const TRAFFIC_DISTRIBUTION_RETRY_SECONDS: number = 3;
const TRAFFIC_DISTRIBUTION_COOLDOWN_SECONDS: number = 15;
/** Shortest use of a less busy lane that justifies moving there. */
const TRAFFIC_DISTRIBUTION_MINIMUM_USE_SECONDS: number = 5;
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
 * Holds the road snapshot and the enabled lane-change behaviors.
 */
export interface LaneChangeConfiguration {
    readonly layout: RoadRenderLayout | null;
    readonly markings: LaneChangeMarkingSnapshot | null;
    readonly isAutonomous: boolean;
    readonly allowsMultipleVehicles: boolean;
    readonly allowsOvertaking: boolean;
    readonly allowsTrafficDistribution: boolean;
}

/**
 * Resolves and validates the lane-change part of the simulation options.
 */
export function createLaneChangeConfiguration(
    options: VehicleSimulationOptions,
    graph: LaneGraph,
): LaneChangeConfiguration {
    const layout: RoadRenderLayout | null =
        options.experimentalLaneChangeLayout === undefined
            ? null
            : structuredClone(options.experimentalLaneChangeLayout);
    const markings: LaneChangeMarkingSnapshot | null =
        options.experimentalLaneChangeMarkings === undefined ||
        layout === null ||
        !laneChangeMarkingsMatchGeometry(
            options.experimentalLaneChangeMarkings,
            graph,
            layout,
        )
            ? null
            : structuredClone(options.experimentalLaneChangeMarkings);
    const isAutonomous: boolean = options.autonomousLaneChangesEnabled === true;
    const allowsMultipleVehicles: boolean =
        isAutonomous || options.experimentalMultiVehicleLaneChanges === true;
    const allowsOvertaking: boolean =
        isAutonomous || options.experimentalOvertaking === true;
    const allowsTrafficDistribution: boolean =
        isAutonomous || options.experimentalTrafficDistribution === true;
    if (allowsMultipleVehicles && layout === null) {
        throw new Error(
            'Multi-vehicle lane changes require experimentalLaneChangeLayout.',
        );
    }
    if (allowsOvertaking && !allowsMultipleVehicles) {
        throw new Error(
            'Experimental overtaking requires multi-vehicle lane changes.',
        );
    }
    if (allowsTrafficDistribution && !allowsMultipleVehicles) {
        throw new Error(
            'Experimental traffic distribution requires multi-vehicle lane changes.',
        );
    }

    return {
        layout,
        markings,
        isAutonomous,
        allowsMultipleVehicles,
        allowsOvertaking,
        allowsTrafficDistribution,
    };
}

/**
 * Decides when vehicles change lanes and validates every maneuver.
 *
 * The controller shares the vehicle map with its simulation. It requests,
 * revalidates, and cancels maneuvers, while the simulation moves vehicles.
 */
export class LaneChangeController {
    private layout: RoadRenderLayout | null;
    private markings: LaneChangeMarkingSnapshot | null;
    private isAutonomous: boolean;
    private allowsMultipleVehicles: boolean;
    private allowsOvertaking: boolean;
    private allowsTrafficDistribution: boolean;
    private readonly rejections: Map<VehicleId, string> = new Map();
    private readonly distributionDecisions: Map<VehicleId, string> = new Map();
    private readonly history: LaneChangeHistory = new LaneChangeHistory();
    private readonly segmentIdsByLaneId: ReadonlyMap<string, string>;

    constructor(
        private readonly graph: LaneGraph,
        private readonly vehicles: ReadonlyMap<VehicleId, VehicleRuntime>,
        private readonly fixedStepSeconds: number,
        configuration: LaneChangeConfiguration,
        private readonly getSimulationSeconds: () => number,
        private readonly congestion: RoadCongestion | null,
    ) {
        this.segmentIdsByLaneId = new Map(
            graph.lanes.map(({ id, segmentId }) => [id, segmentId]),
        );
        this.layout = configuration.layout;
        this.markings = configuration.markings;
        this.isAutonomous = configuration.isAutonomous;
        this.allowsMultipleVehicles = configuration.allowsMultipleVehicles;
        this.allowsOvertaking = configuration.allowsOvertaking;
        this.allowsTrafficDistribution =
            configuration.allowsTrafficDistribution;
    }

    /**
     * Returns whether road geometry is available for maneuvers.
     */
    hasLayout(): boolean {
        return this.layout !== null;
    }

    /**
     * Returns whether both road geometry and markings are available.
     */
    hasGeometry(): boolean {
        return this.layout !== null && this.markings !== null;
    }

    /**
     * Returns whether vehicles start lane changes on their own.
     */
    isAutonomousEnabled(): boolean {
        return this.isAutonomous;
    }

    /**
     * Returns whether a route may depend on a later lane change.
     */
    canPlanLaneChanges(): boolean {
        return this.isAutonomous && this.hasGeometry();
    }

    /**
     * Replaces the road and marking snapshot with detached copies.
     *
     * Markings that do not match the graph are dropped, which fails closed.
     */
    updateGeometry(
        geometry: ExperimentalLaneChangeGeometry,
        graph: LaneGraph = this.graph,
    ): void {
        const layout: RoadRenderLayout = structuredClone(geometry.layout);
        this.layout = layout;
        this.markings = laneChangeMarkingsMatchGeometry(
            geometry.markings,
            graph,
            layout,
        )
            ? structuredClone(geometry.markings)
            : null;
    }

    /**
     * Enables or disables every autonomous behavior.
     */
    setAutonomousEnabled(enabled: boolean): void {
        this.isAutonomous = enabled;
        this.allowsMultipleVehicles = enabled;
        this.allowsOvertaking = enabled;
        this.allowsTrafficDistribution = enabled;
        if (enabled) {
            for (const runtime of this.vehicles.values()) {
                this.updateAutonomousTurnRouteIntent(runtime);
            }
        }
    }

    /**
     * Returns the simulation options that recreate the current geometry.
     */
    getGeometryOptions(): Pick<
        VehicleSimulationOptions,
        'experimentalLaneChangeLayout' | 'experimentalLaneChangeMarkings'
    > {
        return {
            experimentalLaneChangeLayout: this.layout ?? undefined,
            experimentalLaneChangeMarkings: this.markings ?? undefined,
        };
    }

    /**
     * Returns why the last accepted request of a vehicle was dropped.
     */
    getRejection(vehicleId: VehicleId): string | null {
        return this.rejections.get(vehicleId) ?? null;
    }

    /**
     * Returns the latest traffic-distribution decision of a vehicle.
     */
    getDistributionDecision(vehicleId: VehicleId): string | null {
        return this.distributionDecisions.get(vehicleId) ?? null;
    }

    /**
     * Drops an accepted maneuver and records the reason.
     */
    rejectLaneChange(runtime: VehicleRuntime, reason: string): void {
        this.rejections.set(runtime.currentVehicle.id, reason);
        this.closeRecord(runtime.currentVehicle.id, 'cancelled', reason);
        runtime.laneChange = null;
    }

    /**
     * Records that a vehicle reached its target lane.
     */
    completeLaneChange(vehicleId: VehicleId): void {
        this.closeRecord(vehicleId, 'completed', null);
    }

    /**
     * Records a maneuver that a network edit cancelled.
     */
    recordEditCancellation(vehicleId: VehicleId): void {
        this.closeRecord(vehicleId, 'cancelled', 'network-edited');
    }

    /**
     * Returns cumulative lane-change counts and recent records by cause.
     */
    getStatistics(): LaneChangeStatistics {
        return this.history.getStatistics();
    }

    /**
     * Continues the diagnostics of the simulation that this one replaces.
     */
    restoreHistory(previous: LaneChangeController): void {
        this.history.restoreFrom(previous.history);
    }

    private closeRecord(
        vehicleId: VehicleId,
        outcome: 'cancelled' | 'completed',
        reason: string | null,
    ): void {
        this.history.recordOutcome(
            vehicleId,
            outcome,
            this.getSimulationSeconds(),
            reason,
        );
    }

    /**
     * Forgets the last rejection of a vehicle.
     */
    clearRejection(vehicleId: VehicleId): void {
        this.rejections.delete(vehicleId);
    }

    /**
     * Forgets the diagnostics of one vehicle, or of all vehicles.
     */
    forgetVehicle(vehicleId?: VehicleId): void {
        if (vehicleId === undefined) {
            this.rejections.clear();
            this.distributionDecisions.clear();
            this.history.clear();
            return;
        }
        this.rejections.delete(vehicleId);
        this.distributionDecisions.delete(vehicleId);
        this.closeRecord(vehicleId, 'cancelled', 'vehicle-removed');
    }

    /**
     * Requests a lane change in an explicitly enabled single-vehicle simulation.
     */
    requestLaneChange(
        vehicleId: VehicleId,
        direction: LaneChangeDirection,
        longitudinalDistance: number,
        cause: LaneChangeCause = 'manual',
    ):
        | { readonly success: true }
        | { readonly success: false; readonly reason: string } {
        const layout: RoadRenderLayout | null = this.layout;
        const runtime: VehicleRuntime | undefined =
            this.vehicles.get(vehicleId);
        this.rejections.delete(vehicleId);
        if (layout === null) return { success: false, reason: 'disabled' };
        if (this.allowsMultipleVehicles) {
            if (runtime === undefined) {
                return { success: false, reason: 'unknown-vehicle' };
            }
        } else if (this.vehicles.size !== 1 || runtime === undefined) {
            return { success: false, reason: 'single-vehicle-required' };
        }
        if (runtime.laneChange !== null)
            return { success: false, reason: 'already-active' };
        // The trajectory of a lane change starts in the centre of the lane.
        if (runtime.dynamics.lateral !== undefined)
            return { success: false, reason: 'outside-lane-centre' };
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
        const prepared: LaneChangePreparationResult =
            cause === 'mandatory-turn'
                ? this.prepareTurnLaneChange(
                      runtime,
                      layout,
                      direction,
                      longitudinalDistance,
                  )
                : this.prepareLaneChange(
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
        this.history.recordRequest({
            cause,
            requestedAtSeconds: this.getSimulationSeconds(),
            sourceLaneId: prepared.maneuver.sourceLaneId,
            targetLaneId: prepared.maneuver.targetLaneId,
            vehicleId,
        });
        return { success: true };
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
    cancelLaneChange(
        vehicleId: VehicleId,
        reason: string = 'cancelled',
    ): boolean {
        const runtime: VehicleRuntime | undefined =
            this.vehicles.get(vehicleId);
        if (
            runtime?.laneChange === null ||
            runtime?.laneChange === undefined ||
            runtime.laneChange.phase !== 'signaling'
        ) {
            return false;
        }

        this.closeRecord(vehicleId, 'cancelled', reason);
        runtime.laneChange = null;
        return true;
    }

    /**
     * Returns whether a driver may leave the chosen roads because of a queue.
     *
     * Vehicles of the manual routes have no driver, and buses and trucks stay on
     * the highway.
     */
    private canAvoidCongestion({
        currentVehicle,
        dynamics,
    }: VehicleRuntime): boolean {
        return (
            this.congestion !== null &&
            dynamics.aggression !== undefined &&
            !isHeavyVehicle(currentVehicle.vehicleTypeId)
        );
    }

    /**
     * Returns how a driver compares roads during a trip.
     *
     * The driver knows the current queues, but leaves the planned roads only for
     * a clear advantage. Without this preference, similar roads would change the
     * decision again and again.
     */
    private createRouteOptions(
        runtime: VehicleRuntime,
        plannedRoute: VehicleRoute,
    ): RouteSearchOptions {
        const { congestion } = this;
        if (congestion === null || !this.canAvoidCongestion(runtime)) return {};

        return {
            allowsLaneChanges: this.canPlanLaneChanges(),
            getLaneDelaySeconds: (laneId) =>
                congestion.getLaneDelaySeconds(laneId),
            otherRoadCostFactor: getOtherRoadCostFactor(
                runtime.currentVehicle.id,
            ),
            plannedSegmentIds: new Set(
                plannedRoute.plannedSegmentIds ??
                    plannedRoute.steps.flatMap(
                        ({ id }) => this.segmentIdsByLaneId.get(id) ?? [],
                    ),
            ),
        };
    }

    /**
     * Finds the rest of a route from the lane beside the current one.
     *
     * A driver who leaves the map may do so on any lane of the same road.
     */
    private findRouteAfterLaneChange(
        runtime: VehicleRuntime,
        start: RoutingLanePosition,
        destination: RoutingLanePosition,
    ): RoutingResult {
        const { dynamics } = runtime;
        const options: RouteSearchOptions = this.createRouteOptions(
            runtime,
            runtime.mandatoryTurnIntent ?? getRemainingRoute(runtime),
        );
        const found: RoutingResult = findShortestRoute(
            this.graph,
            start,
            destination,
            options,
        );
        if (
            found.success ||
            dynamics.aggression === undefined ||
            dynamics.arrivalSpeed !== undefined
        ) {
            return found;
        }

        const exitLanes: readonly LaneEndpoint[] = findExitLaneEndpoints(
            this.graph,
        );
        if (!exitLanes.some(({ laneId }) => laneId === destination.laneId)) {
            return found;
        }

        const exitLane: Lane | undefined = this.graph.lanes.find(
            ({ id }) => id === destination.laneId,
        );
        const parallelLaneIds: ReadonlySet<string> = new Set(
            this.graph.lanes
                .filter(
                    ({ direction, segmentId }) =>
                        segmentId === exitLane?.segmentId &&
                        direction === exitLane.direction,
                )
                .map(({ id }) => id),
        );
        for (const { laneId, length } of exitLanes) {
            if (!parallelLaneIds.has(laneId)) continue;

            const alternative: RoutingResult = findShortestRoute(
                this.graph,
                start,
                { distance: length, laneId },
                options,
            );
            if (alternative.success) return alternative;
        }

        return found;
    }

    /**
     * Rebuilds a signaled maneuver with the rules that it was requested with.
     */
    private prepareActiveLaneChange(
        runtime: VehicleRuntime,
        layout: RoadRenderLayout,
        { direction, sourceDistance }: VehicleLaneChange,
    ): LaneChangePreparationResult {
        return runtime.mandatoryTurnIntent !== null &&
            runtime.overtaking === null
            ? this.prepareTurnLaneChange(
                  runtime,
                  layout,
                  direction,
                  sourceDistance,
              )
            : this.prepareLaneChange(
                  runtime,
                  layout,
                  direction,
                  sourceDistance,
              );
    }

    /**
     * Prepares a change to the lane of the next turn.
     *
     * On a short road, a long maneuver would cross the solid line before the
     * junction, so the driver also tries to change more quickly.
     */
    private prepareTurnLaneChange(
        runtime: VehicleRuntime,
        layout: RoadRenderLayout,
        direction: LaneChangeDirection,
        distance: number,
    ): LaneChangePreparationResult {
        let prepared: LaneChangePreparationResult = this.prepareLaneChange(
            runtime,
            layout,
            direction,
            distance,
        );
        const source: Lane | undefined = this.graph.lanes.find(
            ({ id }) => id === runtime.currentVehicle.path?.id,
        );
        if (source === undefined) return prepared;

        const minimumDistance: number = getMinimumLaneChangeDistance(
            runtime,
            source,
        );
        for (const share of QUICK_LANE_CHANGE_SHARES) {
            if (
                prepared.success ||
                prepared.reason !== 'prohibited-marking' ||
                distance * share < minimumDistance
            ) {
                break;
            }
            prepared = this.prepareLaneChange(
                runtime,
                layout,
                direction,
                distance * share,
            );
        }

        return prepared;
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

        const found: RoutingResult = this.findRouteAfterLaneChange(
            runtime,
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
            this.markings,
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
                continuation,
                continuationPaths,
                progress: 0,
            },
        };
    }

    /**
     * Starts maneuvers whose signal time elapsed during the finished step.
     *
     * Runs after all vehicles advanced to the same simulation boundary. Each
     * maneuver is revalidated and its trajectory is rebuilt from the actual
     * source-lane position and speed. Lateral movement begins on the next step,
     * which is planned and collision-checked along that trajectory.
     */
    activateReadyLaneChanges(): void {
        const layout: RoadRenderLayout | null = this.layout;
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
                    ? this.prepareActiveLaneChange(runtime, layout, maneuver)
                    : { success: false, reason: rejection };
            if (!prepared.success) {
                this.rejectLaneChange(runtime, prepared.reason);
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

    /**
     * Starts, continues, or finishes passes of slower vehicles.
     */
    prepareDiscretionaryOvertakes(): void {
        if (!this.allowsOvertaking || this.layout === null) {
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
            if (runtime.overtakingRetrySeconds > 0) {
                runtime.overtakingRetrySeconds = Math.max(
                    0,
                    runtime.overtakingRetrySeconds - this.fixedStepSeconds,
                );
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
        if (!decideToOvertake(runtime, leader)) {
            runtime.overtakingRetrySeconds = OVERTAKING_DECISION_SECONDS;
            return;
        }
        const maneuverDistance: number = Math.min(
            OVERTAKING_MAXIMUM_MANEUVER_DISTANCE,
            runtime.dynamics.aggression === undefined
                ? Math.max(
                      OVERTAKING_MINIMUM_MANEUVER_DISTANCE,
                      remainingLaneDistance - OVERTAKING_LANE_END_BUFFER,
                  )
                : Math.max(
                      OVERTAKING_MINIMUM_DRIVER_DISTANCE,
                      runtime.currentVehicle.speed *
                          OVERTAKING_MANEUVER_SECONDS,
                  ),
        );
        if (
            this.leavesTurnLaneTooLate(
                runtime,
                lane,
                passingLane,
                estimatePassingDistance(runtime, leader),
            )
        ) {
            runtime.overtakingRetrySeconds = OVERTAKING_RETRY_SECONDS;
            return;
        }
        const request = this.requestLaneChange(
            runtime.currentVehicle.id,
            'left',
            maneuverDistance,
            'overtaking',
        );
        if (!request.success) {
            // Preparing a request rebuilds the whole trajectory, so a rejected
            // one must not be repeated on every fixed step.
            runtime.overtakingRetrySeconds = OVERTAKING_RETRY_SECONDS;
            return;
        }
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
        const { aggression } = runtime.dynamics;
        // A driver in the flow already drives as slowly as the vehicle ahead.
        const speed: number =
            aggression === undefined
                ? runtime.currentVehicle.speed
                : runtime.currentVehicle.desiredSpeed;
        const minimumAdvantage: number =
            aggression === undefined
                ? OVERTAKING_MINIMUM_SPEED_ADVANTAGE
                : getMinimumOvertakingAdvantage(aggression);
        let nearestLeader: VehicleRuntime | undefined;
        let nearestDistance: number =
            aggression === undefined
                ? OVERTAKING_LEADER_DETECTION_DISTANCE
                : OVERTAKING_DECISION_DISTANCE;
        for (const candidate of this.vehicles.values()) {
            if (
                candidate.currentVehicle.id === runtime.currentVehicle.id ||
                candidate.currentVehicle.speed <
                    OVERTAKING_MINIMUM_LEADER_SPEED ||
                candidate.currentVehicle.speed + minimumAdvantage >= speed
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
            'overtaking-return',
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

    /**
     * Moves delayed vehicles to a compatible lane with less traffic.
     */
    prepareTrafficDistributionLaneChanges(): void {
        if (!this.allowsTrafficDistribution || this.layout === null) {
            return;
        }
        for (const runtime of this.vehicles.values()) {
            // A calm driver stays in the lane.
            if (runtime.dynamics.aggression === 1) continue;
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
        let isTurnLaneAhead: boolean = false;
        const currentLane: Lane | undefined = this.graph.lanes.find(
            (lane) => lane.id === currentPath.step.id,
        );
        const remainingDistance: number =
            currentPath.metrics.length - runtime.currentVehicle.progress;
        const maneuverDistance: number = Math.min(
            TRAFFIC_DISTRIBUTION_MAXIMUM_DISTANCE,
            Math.max(
                TRAFFIC_DISTRIBUTION_MINIMUM_DISTANCE,
                remainingDistance - TRAFFIC_DISTRIBUTION_LANE_END_BUFFER,
            ),
        );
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
            if (
                currentLane !== undefined &&
                this.leavesTurnLaneTooLate(
                    runtime,
                    currentLane,
                    target,
                    runtime.currentVehicle.desiredSpeed *
                        TRAFFIC_DISTRIBUTION_MINIMUM_USE_SECONDS,
                )
            ) {
                isTurnLaneAhead = true;
                continue;
            }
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
                isTurnLaneAhead
                    ? 'turn-lane-ahead'
                    : hasCompatibleLane
                      ? 'insignificant-lane-benefit'
                      : 'no-compatible-lane',
            );
            return;
        }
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
            maneuverDistance,
            'traffic-distribution',
        );
        if (request.success) {
            runtime.overtaking = null;
            // Passing right after choosing a lane would undo the choice.
            runtime.overtakingRetrySeconds = OVERTAKING_COOLDOWN_SECONDS;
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
        this.distributionDecisions.set(runtime.currentVehicle.id, decision);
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
            {
                ...this.createRouteOptions(runtime, getRemainingRoute(runtime)),
                allowsLaneChanges: false,
            },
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

    /**
     * Moves vehicles toward the lane that their next turn requires.
     */
    prepareMandatoryTurnLaneChanges(): void {
        const layout: RoadRenderLayout | null = this.layout;
        if (
            !this.allowsMultipleVehicles ||
            layout === null ||
            this.markings === null
        ) {
            return;
        }
        for (const runtime of this.vehicles.values()) {
            if (
                this.isAutonomous &&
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
                getIntendedRouteStepIndex(runtime),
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
                this.cancelLaneChange(
                    runtime.currentVehicle.id,
                    'mandatory-turn-priority',
                );
                runtime.overtaking = null;
            }
            if (
                plan.status !== 'change-required' ||
                runtime.laneChange !== null
            ) {
                continue;
            }
            if (this.shouldKeepCurrentLane(runtime, currentPath)) {
                runtime.mandatoryTurnIntent = null;
                runtime.isAutomaticMandatoryTurnIntent = false;
                runtime.mandatoryTurnRetrySeconds = 0;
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
                'mandatory-turn',
            );
            if (request.success) {
                runtime.overtaking = null;
            }
            runtime.mandatoryTurnRetrySeconds = request.success
                ? 0
                : Math.max(this.fixedStepSeconds * 3, 0.3);
        }
    }

    /**
     * Decides whether a driver gives up a shorter route through another lane.
     *
     * An automatic intent is only a preference: the assigned route already
     * leads to the same destination from the current lane. Holding for the
     * other lane is pointless once the maneuver no longer fits, and it must not
     * block the road indefinitely while that lane stays occupied.
     */
    private shouldKeepCurrentLane(
        runtime: VehicleRuntime,
        currentPath: VehicleRoutePath,
    ): boolean {
        if (!runtime.isAutomaticMandatoryTurnIntent) return false;
        const source: Lane | undefined = this.graph.lanes.find(
            (lane) => lane.id === currentPath.step.id,
        );
        if (source === undefined) return false;
        const holdDistance: number =
            currentPath.metrics.length -
            runtime.currentVehicle.progress -
            runtime.currentVehicle.length * 2 -
            getMinimumLaneChangeDistance(runtime, source);
        return (
            holdDistance < -DISTANCE_EPSILON ||
            (holdDistance <= runtime.currentVehicle.length &&
                runtime.standstillSeconds >=
                    (this.canAvoidCongestion(runtime)
                        ? PLANNED_LANE_PATIENCE_SECONDS
                        : PREFERRED_LANE_PATIENCE_SECONDS))
        );
    }

    /**
     * Reports whether an optional lane change would soon have to be reversed.
     *
     * Moving away from the lane of the next turn is useful only when the driver
     * can finish the maneuver and then drive `usedDistance` before turn
     * preparation starts. Other lane changes are not restricted.
     */
    private leavesTurnLaneTooLate(
        runtime: VehicleRuntime,
        source: Lane,
        target: Lane,
        usedDistance: number,
    ): boolean {
        const currentPath: VehicleRoutePath | undefined =
            runtime.routePaths[runtime.routeStepIndex];
        if (currentPath === undefined) return false;
        const distanceToTurn: number =
            currentPath.metrics.length - runtime.currentVehicle.progress;
        const maneuverDistance: number =
            runtime.currentVehicle.desiredSpeed *
            (LANE_CHANGE_SIGNAL_LEAD_SECONDS +
                TARGET_LANE_CHANGE_DURATION_SECONDS);
        if (
            distanceToTurn - maneuverDistance - usedDistance >
            MANDATORY_TURN_PREPARATION_DISTANCE
        ) {
            return false;
        }
        const intendedRoute: VehicleRoute | null = this.findTurnRouteFrom(
            runtime,
            target,
            currentPath.metrics.length,
        );
        if (intendedRoute === null) return false;
        const intendedLaneStepIndex: number = findMatchingIntendedLaneStep(
            intendedRoute,
            this.graph,
            target.id,
            intendedRoute === runtime.mandatoryTurnIntent
                ? getIntendedRouteStepIndex(runtime)
                : 0,
        );
        if (intendedLaneStepIndex < 0) return false;
        const plan = planMandatoryTurnLane({
            graph: this.graph,
            currentLaneId: target.id,
            intendedLaneStepIndex,
            intendedRoute,
        });
        if (plan.status !== 'change-required') return false;
        const turnLane: Lane | undefined = this.graph.lanes.find(
            (lane) => lane.id === plan.intendedLaneId,
        );
        return (
            turnLane !== undefined &&
            Math.abs(target.index - turnLane.index) >
                Math.abs(source.index - turnLane.index)
        );
    }

    /**
     * Finds the turn route that a driver would prepare for after moving to a
     * lane.
     */
    private findTurnRouteFrom(
        runtime: VehicleRuntime,
        lane: Lane,
        currentPathLength: number,
    ): VehicleRoute | null {
        if (
            runtime.mandatoryTurnIntent !== null &&
            !runtime.isAutomaticMandatoryTurnIntent
        ) {
            return runtime.mandatoryTurnIntent;
        }
        const destination: RoutingLanePosition | undefined =
            runtime.route?.destination;
        return !this.isAutonomous || destination === undefined
            ? null
            : selectTurnRouteIntent(
                  findFastestRouteOnRoad(
                      this.graph,
                      lane,
                      runtime.currentVehicle.progress,
                      currentPathLength,
                      destination,
                      {
                          ...this.createRouteOptions(
                              runtime,
                              runtime.mandatoryTurnIntent ??
                                  getRemainingRoute(runtime),
                          ),
                          excludedConnectionIds: runtime.avoidedConnectionIds,
                      },
                  ),
                  lane.id,
              );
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
            getIntendedRouteStepIndex(runtime),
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

    /**
     * Returns where a vehicle holds while its required lane is unavailable.
     */
    getMandatoryTurnWaitDistance(
        runtime: VehicleRuntime,
        currentPath: VehicleRoutePath | undefined,
    ): number | null {
        if (!this.allowsMultipleVehicles) return null;
        const intendedRoute: VehicleRoute | null = runtime.mandatoryTurnIntent;
        if (intendedRoute === null || currentPath?.step.kind !== 'lane') {
            return null;
        }
        const intendedLaneStepIndex: number = findMatchingIntendedLaneStep(
            intendedRoute,
            this.graph,
            currentPath.step.id,
            getIntendedRouteStepIndex(runtime),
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
        const minimumChangeDistance: number = getMinimumLaneChangeDistance(
            runtime,
            source,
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
     * Refreshes the turn that an autonomous vehicle prepares for.
     *
     * A driver who sees a queue ahead can choose other roads here.
     */
    updateAutonomousTurnRouteIntent(runtime: VehicleRuntime): void {
        const isNewTrip: boolean = runtime.autonomousIntentRouteStepIndex < 0;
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

        const { otherRoadCostFactor, plannedSegmentIds, ...trafficOptions } =
            this.createRouteOptions(runtime, getRemainingRoute(runtime));
        const fastestRoute: CalculatedRoute | null = findFastestRouteOnRoad(
            this.graph,
            currentLane,
            runtime.currentVehicle.progress,
            currentPath.metrics.length,
            destination,
            {
                ...trafficOptions,
                // The first lane of a new trip did not follow from a choice.
                ...(isNewTrip
                    ? {}
                    : { otherRoadCostFactor, plannedSegmentIds }),
                excludedConnectionIds: runtime.avoidedConnectionIds,
            },
        );
        const intent: VehicleRoute | null = selectTurnRouteIntent(
            fastestRoute,
            currentLane.id,
        );
        if (intent === null && fastestRoute !== null) {
            this.followOtherRoads(runtime, fastestRoute);
        }
        runtime.mandatoryTurnIntent = intent;
        runtime.isAutomaticMandatoryTurnIntent = intent !== null;
        runtime.mandatoryTurnRetrySeconds = 0;
    }

    /**
     * Replaces the rest of a route behind the current lane.
     *
     * The driven part stays in the route, because the tail of the vehicle can
     * still be inside the previous junction.
     */
    private followOtherRoads(
        runtime: VehicleRuntime,
        { plannedSegmentIds, steps }: CalculatedRoute,
    ): void {
        const { route, routeStepIndex } = runtime;
        if (
            route === null ||
            runtime.laneChange !== null ||
            routeStepIndex === route.steps.length - 1 ||
            !this.canAvoidCongestion(runtime)
        ) {
            return;
        }

        const remainingSteps: readonly VehicleRouteStep[] =
            getRemainingRoute(runtime).steps;
        if (
            steps.length === remainingSteps.length &&
            steps.every(({ id }, index) => id === remainingSteps[index].id)
        ) {
            runtime.route = { ...route, plannedSegmentIds };
            return;
        }

        const nextRoute: VehicleRoute = {
            ...route,
            plannedSegmentIds,
            steps: Object.freeze([
                ...route.steps.slice(0, routeStepIndex),
                ...steps.map(({ id, kind }) => ({ id, kind })),
            ]),
        };
        const nextPaths: readonly VehicleRoutePath[] = resolveVehicleRoutePaths(
            this.graph,
            nextRoute,
        );
        if (nextPaths.length !== nextRoute.steps.length) return;

        runtime.route = nextRoute;
        runtime.routePaths = nextPaths;
        runtime.completedStopConnectionId = null;
    }
}

function getRemainingRoute({
    route,
    routeStepIndex,
}: VehicleRuntime): VehicleRoute {
    return { ...route, steps: route?.steps.slice(routeStepIndex) ?? [] };
}

/**
 * Returns how much worse a driver considers a road outside the plan.
 *
 * Some drivers look for a way around early, others wait in the queue longer.
 */
function getOtherRoadCostFactor(vehicleId: VehicleId): number {
    return (
        MINIMUM_OTHER_ROAD_COST_FACTOR +
        getStableVehicleFraction(`${vehicleId}:road-choice`) *
            OTHER_ROAD_COST_FACTOR_VARIATION
    );
}

function getMinimumLaneChangeDistance(
    runtime: VehicleRuntime,
    source: Lane,
): number {
    return Math.max(
        runtime.currentVehicle.length * MINIMUM_LANE_CHANGE_DISTANCE_FACTOR,
        source.width * 0.75,
        runtime.currentVehicle.width * 2,
    );
}

/**
 * Returns whether the driver wants to pass a slower vehicle.
 *
 * The decision to pass stays valid until the driver finds a safe moment.
 */
function decideToOvertake(
    runtime: VehicleRuntime,
    leader: VehicleRuntime,
): boolean {
    const { aggression } = runtime.dynamics;
    const leaderId: VehicleId = leader.currentVehicle.id;
    if (aggression === undefined || runtime.overtakingTargetId === leaderId) {
        return true;
    }

    const refusalCount: number = runtime.overtakingRefusalCount ?? 0;
    if (
        !wantsToOvertake(
            aggression,
            runtime.currentVehicle.id,
            leaderId,
            refusalCount,
        )
    ) {
        runtime.overtakingRefusalCount = refusalCount + 1;
        return false;
    }

    runtime.overtakingTargetId = leaderId;
    return true;
}

/**
 * Estimates the distance a driver travels while passing a slower leader.
 */
function estimatePassingDistance(
    runtime: VehicleRuntime,
    leader: VehicleRuntime,
): number {
    const vehicle: Vehicle = runtime.currentVehicle;
    const speedAdvantage: number =
        vehicle.desiredSpeed - leader.currentVehicle.speed;
    if (speedAdvantage <= 0) return Number.POSITIVE_INFINITY;
    const gainedDistance: number =
        (getDistanceToVehicleAhead(runtime, leader) ?? 0) +
        (vehicle.length + leader.currentVehicle.length) / 2 +
        OVERTAKING_PASSING_CLEARANCE;
    return (gainedDistance * vehicle.desiredSpeed) / speedAdvantage;
}
