import type { LaneGraph, LaneMovementType } from '#/traffic/lanes/laneGraph';
import {
    DEFAULT_VEHICLE_LENGTH,
    DEFAULT_VEHICLE_WIDTH,
    type Vehicle,
    type VehicleId,
    type VehicleMovementState,
    type VehicleRoute,
} from './vehicleModel';
import {
    DEFAULT_VEHICLE_TYPE_ID,
    getVehicleTypeDefinition,
    type VehicleTypeDefinition,
    type VehicleTypeId,
} from './vehicleTypes';
import { resolveVehicleRoutePaths, type VehicleRoutePath } from './routePaths';
import {
    findExitLaneEndpoints,
    type LaneEndpoint,
} from '#/traffic/routing/laneEndpoints';
import type { CalculatedRoute } from '#/traffic/routing/model';
import { createDetourVehicleRoute, findVehicleDetour } from './vehicleDetour';
import {
    JunctionCoordinator,
    ONCOMING_MINIMUM_SPEED,
    type JunctionAdmissionDecision,
    type JunctionVehicleState,
} from './junctionCoordinator';
import { estimateTravelSeconds } from './junctionTiming';
import { planTurnSignal } from './signals/turnSignalPlanner';
import type {
    TurnSignalSide,
    VehicleSignalState,
} from './signals/vehicleSignals';
import { sampleVehiclePath } from './vehiclePath';
import {
    areVehicleFootprintsOverlapping,
    areVehicleMotionsOverlapping,
    createVehicleFootprint,
    type VehicleFootprint,
} from './vehicleFootprint';

const DEFAULT_FIXED_STEP_SECONDS: number = 1 / 60;
const DEFAULT_VEHICLE_SPEED: number = 2;
const DEFAULT_COMFORTABLE_BRAKING_DECELERATION: number = 3.5;
const DEFAULT_MAXIMUM_ACCELERATION: number = 1.2;
const DEFAULT_MINIMUM_FOLLOWING_GAP: number = 0.2;
const DEFAULT_MINIMUM_REACTION_DELAY_SECONDS: number = 0.4;
const DEFAULT_MAXIMUM_REACTION_DELAY_SECONDS: number = 1.1;
const MAX_FOLLOWING_GAP_VARIATION: number = 0.24;
const DISTANCE_EPSILON: number = 0.000001;
/** Keeps yielding vehicles close to the junction when no separate crossing exists. */
const JUNCTION_STOP_LINE_DISTANCE: number = 0.5;
/**
 * Limits admission reservations to vehicles that are close enough to enter a
 * junction. Faster vehicles join earlier so they can still brake comfortably.
 */
const JUNCTION_COORDINATION_APPROACH_DISTANCE: number = 3.5;
/**
 * Looks this far ahead, in seconds of free driving until the coordination
 * window, for moving vehicles that a yielding vehicle must not make brake.
 */
const JUNCTION_ONCOMING_HORIZON_SECONDS: number = 6;
/** Keeps a vehicle's physical tail in the junction transition envelope. */
const JUNCTION_EXIT_CLEARANCE_FRACTION: number = 1 / 3;
/** Simulated time a stopped driver waits before looking for a detour. */
const DEFAULT_REROUTE_WAIT_SECONDS: number = 60;
/** Speed below which a running vehicle counts as standing still. */
const STANDSTILL_SPEED: number = 0.05;
/** A speed drop per step above this turns the brake lights on. */
const BRAKE_LIGHT_SPEED_DROP: number = 0.005;
/** Delay before a queued follower checks again whether it became first. */
const REROUTE_RECHECK_SECONDS: number = 1;

/** Reports junction admission and clearance events collected by the simulation. */
export interface JunctionSimulationMetrics {
    readonly blockedExitAdmissionDenials: number;
    readonly deadlockBreakResolutions: number;
    readonly priorityCycleResolutions: number;
    readonly successfulJunctionExits: number;
    readonly totalJunctionAdmissions: number;
}

/** Configures deterministic movement for a vehicle simulation instance. */
export interface VehicleSimulationOptions {
    readonly comfortableBrakingDeceleration?: number;
    readonly maximumAcceleration?: number;
    readonly minimumFollowingGap?: number;
    readonly minimumReactionDelaySeconds?: number;
    readonly maximumReactionDelaySeconds?: number;
    readonly fixedStepSeconds?: number;
    readonly speed?: number;
    /**
     * Sets how long a standing vehicle waits at a junction before it searches
     * for a detour. Defaults to 60 simulated seconds.
     */
    readonly rerouteWaitSeconds?: number;
    /** Selects the type used by legacy spawns without an explicit type. */
    readonly defaultVehicleTypeId?: VehicleTypeId;
    /** Compatibility length used only by legacy spawns without an explicit type. */
    readonly vehicleLength?: number;
    /** Compatibility width used only by legacy spawns without an explicit type. */
    readonly vehicleWidth?: number;
}

/** Runs multiple vehicles over immutable routes using shared fixed steps. */
export class VehicleSimulation {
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
    private readonly defaultVehicleTypeId: VehicleTypeId;
    private readonly legacyVehicleDimensions: VehicleDimensions | null;
    private readonly defaultRoute: VehicleRoute | null;
    private readonly completedVehicles: Map<VehicleId, Vehicle> = new Map();
    private readonly vehicles: Map<VehicleId, VehicleRuntime> = new Map();
    private readonly graph: LaneGraph;
    private readonly junctionCoordinator: JunctionCoordinator;
    private blockedExitAdmissionDenials: number = 0;
    private deadlockBreakResolutions: number = 0;
    private priorityCycleResolutions: number = 0;
    private successfulJunctionExits: number = 0;
    private totalJunctionAdmissions: number = 0;
    private readonly physicalCollisionBlockerIdsByVehicle: Map<
        VehicleId,
        ReadonlySet<VehicleId>
    > = new Map();
    private stoppedLeaderId: VehicleId | null = null;

    constructor(
        graph: LaneGraph,
        route: VehicleRoute | null = null,
        options: VehicleSimulationOptions = {},
    ) {
        this.fixedStepSeconds =
            options.fixedStepSeconds ?? DEFAULT_FIXED_STEP_SECONDS;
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
        );
    }

    /** Creates or replaces one vehicle on a validated route. */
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
        this.vehicles.set(vehicleId, runtime);
        return runtime.currentVehicle;
    }

    /** Advances every running vehicle by elapsed real time using fixed steps. */
    advance(elapsedSeconds: number): void {
        if (this.vehicles.size === 0) {
            return;
        }

        this.accumulatedSeconds += Math.max(elapsedSeconds, 0);

        while (
            this.accumulatedSeconds + DISTANCE_EPSILON >=
            this.fixedStepSeconds
        ) {
            this.advanceFixedStepForVehicles();
            this.accumulatedSeconds = Math.max(
                0,
                this.accumulatedSeconds - this.fixedStepSeconds,
            );

            if (!this.hasRunningVehicle()) {
                this.accumulatedSeconds = 0;
                break;
            }
        }
    }

    /** Pauses every running vehicle without changing route positions. */
    pause(): void {
        this.setMovementState('paused', 0);
    }

    /** Resumes every paused vehicle on its current lane or connection. */
    resume(): void {
        this.setMovementState('running');
    }

    /** Changes one active vehicle's desired speed without changing its position. */
    setVehicleDesiredSpeed(vehicleId: VehicleId, desiredSpeed: number): void {
        const runtime: VehicleRuntime | undefined =
            this.vehicles.get(vehicleId);

        if (runtime === undefined) {
            return;
        }

        const nextDesiredSpeed: number = Math.max(desiredSpeed, 0);
        setVehicleDesiredSpeed(runtime, nextDesiredSpeed, true);
    }

    /** Smoothly stops the leading active vehicle without pausing other vehicles. */
    stopLeadingVehicle(): VehicleId | null {
        const leadingVehicle: VehicleRuntime | null = this.findLeadingVehicle();

        if (leadingVehicle === null) {
            return null;
        }

        this.stoppedLeaderId = leadingVehicle.currentVehicle.id;
        setVehicleDesiredSpeed(leadingVehicle, 0, false);
        return this.stoppedLeaderId;
    }

    /** Restores the normal desired speed of the vehicle stopped by the dev control. */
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

    /** Removes one vehicle or the complete fleet and clears interpolation state. */
    reset(vehicleId?: VehicleId): void {
        this.accumulatedSeconds = 0;

        if (vehicleId === undefined) {
            this.vehicles.clear();
            this.completedVehicles.clear();
            this.junctionCoordinator.reset();
            this.blockedExitAdmissionDenials = 0;
            this.deadlockBreakResolutions = 0;
            this.priorityCycleResolutions = 0;
            this.successfulJunctionExits = 0;
            this.totalJunctionAdmissions = 0;
            this.rerouteCount = 0;
            this.physicalCollisionBlockerIdsByVehicle.clear();
            this.stoppedLeaderId = null;
            return;
        }

        this.vehicles.delete(vehicleId);
        this.completedVehicles.delete(vehicleId);
        this.physicalCollisionBlockerIdsByVehicle.delete(vehicleId);
        if (this.stoppedLeaderId === vehicleId) {
            this.stoppedLeaderId = null;
        }
    }

    /** Returns junction throughput counters since the last complete reset. */
    getJunctionMetrics(): JunctionSimulationMetrics {
        return Object.freeze({
            blockedExitAdmissionDenials: this.blockedExitAdmissionDenials,
            deadlockBreakResolutions: this.deadlockBreakResolutions,
            priorityCycleResolutions: this.priorityCycleResolutions,
            successfulJunctionExits: this.successfulJunctionExits,
            totalJunctionAdmissions: this.totalJunctionAdmissions,
        });
    }

    /**
     * Returns the lights and signals of every active vehicle by vehicle ID.
     *
     * The turn signal starts ahead of a left or right turn and runs until the
     * vehicle has left the junction. Rendering reads this state and decides
     * how each signal looks.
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

            signals.set(vehicle.id, {
                brakeLights:
                    vehicle.speed <= STANDSTILL_SPEED ||
                    runtime.previousVehicle.speed - vehicle.speed >
                        BRAKE_LIGHT_SPEED_DROP,
                headlights: true,
                hazardLights: false,
                tailLights: true,
                turnSignal: this.planVehicleTurnSignal(runtime),
            });
        }

        return signals;
    }

    private planVehicleTurnSignal(
        runtime: VehicleRuntime,
    ): TurnSignalSide | null {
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

    /** Returns how many vehicles switched to a detour since the last complete reset. */
    getRerouteCount(): number {
        return this.rerouteCount;
    }

    /**
     * Returns the connections a vehicle gave up on while waiting on its
     * current lane. Detours from that lane avoid them.
     */
    getAvoidedConnectionIds(vehicleId: VehicleId): ReadonlySet<string> {
        return new Set(this.vehicles.get(vehicleId)?.avoidedConnectionIds);
    }

    /** Returns the latest deterministic state for one vehicle or the first vehicle. */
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

    /** Returns the latest deterministic state for every vehicle. */
    getVehicles(): readonly Vehicle[] {
        return Object.freeze(
            [...this.vehicles.values()]
                .map((runtime) => runtime.currentVehicle)
                .filter((vehicle) => vehicle.movementState !== 'unavailable'),
        );
    }

    /** Returns how many vehicles have completed and left the active simulation. */
    getCompletedVehicleCount(): number {
        return this.completedVehicles.size;
    }

    /** Returns the net longitudinal gap from one active vehicle to its leader. */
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

    /** Returns render states interpolated between the two latest fixed steps. */
    getInterpolatedVehicles(): readonly Vehicle[] {
        return this.getInterpolatedVehiclesAt(
            this.accumulatedSeconds / this.fixedStepSeconds,
        );
    }

    /** Returns render states at a selected fraction between the latest fixed steps. */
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

    /** Returns the current fixed-step progress used by rendering interpolation. */
    getInterpolationProgress(): number {
        return this.accumulatedSeconds / this.fixedStepSeconds;
    }

    /** Reports whether one route or the complete fleet remains valid. */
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

    private findLeadingVehicle(): VehicleRuntime | null {
        let leadingVehicle: VehicleRuntime | null = null;

        for (const candidate of this.vehicles.values()) {
            if (!isActiveVehicle(candidate)) {
                continue;
            }

            if (
                leadingVehicle !== null &&
                !areVehicleRoutesShared(leadingVehicle, candidate)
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
                areVehicleFootprintsOverlapping(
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
        const plans: Map<VehicleId, VehicleStepPlan> = new Map();
        const visitingVehicleIds: Set<VehicleId> = new Set();
        const junctionStopDistances: ReadonlyMap<VehicleId, number> =
            this.createJunctionStopDistances();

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

            this.recordJunctionProgress(runtime, plan.travelDistance);
            runtime.previousVehicle = runtime.currentVehicle;
            runtime.currentVehicle = this.advanceVehicleByDistance(
                runtime,
                runtime.currentVehicle,
                plan.travelDistance,
                plan.nextSpeed,
            );

            if (runtime.currentVehicle.movementState === 'completed') {
                completedVehicleIds.push(runtime.currentVehicle.id);
                this.completedVehicles.set(
                    runtime.currentVehicle.id,
                    runtime.currentVehicle,
                );
            }
        }

        this.rerouteWaitingVehicles(plans);

        for (const vehicleId of completedVehicleIds) {
            this.vehicles.delete(vehicleId);
        }
    }

    /** Sends drivers that stood still for too long onto a detour. */
    private rerouteWaitingVehicles(
        plans: ReadonlyMap<VehicleId, VehicleStepPlan>,
    ): void {
        for (const runtime of this.vehicles.values()) {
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

        // Only a driver still on a lane can choose another turn. A vehicle
        // inside a connection is committed to it.
        if (
            currentPath?.step.kind !== 'lane' ||
            nextPath?.step.kind !== 'connection'
        ) {
            runtime.standstillSeconds = 0;
            return;
        }

        const leader: VehicleLeader | null = findLeader(runtime, this.vehicles);
        const previousPath: VehicleRoutePath | undefined =
            runtime.routePaths[runtime.routeStepIndex - 1];

        // A follower waits for its leader and cannot pass it on the same lane.
        // A vehicle whose tail is still in the previous junction must keep
        // that connection in its route, so the coordinator still sees the
        // occupied space; a detour route starts at the current lane.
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
            // Every alternative is exhausted. Start over on the next attempt.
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

        runtime.route = detourRoute;
        runtime.routePaths = detourPaths;
        runtime.routeStepIndex = 0;
        this.rerouteCount += 1;
    }

    private getExitLanes(): readonly LaneEndpoint[] {
        this.exitLanes ??= findExitLaneEndpoints(this.graph);
        return this.exitLanes;
    }

    private createJunctionStopDistances(): ReadonlyMap<VehicleId, number> {
        const junctionVehicles: JunctionVehicleState[] = [];

        for (const runtime of this.vehicles.values()) {
            const state: JunctionVehicleState | null =
                createJunctionVehicleState(runtime);

            if (state !== null) {
                junctionVehicles.push(state);
            }
        }

        const blockedConnectionIds: ReadonlySet<string> =
            this.createBlockedConnectionIds();
        const admission: JunctionAdmissionDecision =
            this.junctionCoordinator.getAdmissionDecision(
                junctionVehicles,
                blockedConnectionIds,
            );
        this.priorityCycleResolutions += admission.priorityCycleResolutions;
        this.deadlockBreakResolutions += admission.deadlockBreakResolutions;
        this.blockedExitAdmissionDenials += junctionVehicles.filter(
            (vehicle) =>
                !vehicle.isInConnection &&
                vehicle.isDistant !== true &&
                blockedConnectionIds.has(vehicle.connectionId),
        ).length;
        const stopDistances: Map<VehicleId, number> = new Map();

        for (const runtime of this.vehicles.values()) {
            const vehicle: Vehicle = runtime.currentVehicle;

            if (!admission.yieldingVehicleIds.has(vehicle.id)) {
                continue;
            }

            const currentPath: VehicleRoutePath | undefined =
                runtime.routePaths[runtime.routeStepIndex];

            if (currentPath?.step.kind !== 'lane') {
                continue;
            }

            stopDistances.set(
                vehicle.id,
                Math.max(
                    currentPath.metrics.length -
                        vehicle.progress -
                        JUNCTION_STOP_LINE_DISTANCE,
                    0,
                ),
            );
        }

        return stopDistances;
    }

    private createBlockedConnectionIds(): ReadonlySet<string> {
        const blockedConnectionIds: Set<string> = new Set();

        for (const runtime of this.vehicles.values()) {
            const targetLaneId: string | null =
                getApproachingTargetLaneId(runtime);
            const nextPath: VehicleRoutePath | undefined =
                runtime.routePaths[runtime.routeStepIndex + 1];

            // Receiving lane capacity keeps a vehicle from standing inside a
            // junction and blocking others. A connection without conflicts,
            // such as a bend, blocks nobody, so the vehicle simply follows
            // the vehicle ahead.
            if (
                targetLaneId !== null &&
                nextPath?.step.kind === 'connection' &&
                this.junctionCoordinator.hasConflicts(nextPath.step.id) &&
                !hasReceivingLaneCapacity(runtime, targetLaneId, this.vehicles)
            ) {
                blockedConnectionIds.add(nextPath.step.id);
            }
        }

        return blockedConnectionIds;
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
        // Given-up connections belong to the lane the driver waited on. Once
        // the vehicle leaves that lane, they must not limit later detours.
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
                    runtime.currentVehicle.movementState !== 'paused')
            ) {
                continue;
            }

            runtime.previousVehicle = runtime.currentVehicle;
            runtime.currentVehicle = Object.freeze({
                ...runtime.currentVehicle,
                movementState,
                speed: speed ?? runtime.currentVehicle.speed,
            });
        }
    }

    private hasRunningVehicle(): boolean {
        return [...this.vehicles.values()].some(
            (runtime) => runtime.currentVehicle.movementState === 'running',
        );
    }
}

interface VehicleRuntime {
    /** Connections this driver already gave up on while looking for a detour. */
    readonly avoidedConnectionIds: Set<string>;
    dynamics: VehicleDynamics;
    reactionDelayRemainingSeconds: number;
    route: VehicleRoute | null;
    routePaths: readonly VehicleRoutePath[];
    /** Consecutive simulated seconds the vehicle stood still while running. */
    standstillSeconds: number;
    currentVehicle: Vehicle;
    previousVehicle: Vehicle;
    routeStepIndex: number;
}

interface VehicleDynamics {
    readonly comfortableBrakingDeceleration: number;
    readonly desiredSpeed: number;
    readonly length: number;
    readonly maximumAcceleration: number;
    readonly minimumFollowingGap: number;
    readonly normalDesiredSpeed: number;
    readonly reactionDelaySeconds: number;
    readonly width: number;
}

interface VehicleDimensions {
    readonly length: number;
    readonly width: number;
}

function getVehicleTypeDimensions(
    vehicleTypeId: VehicleTypeId,
): VehicleDimensions {
    const definition: VehicleTypeDefinition =
        getVehicleTypeDefinition(vehicleTypeId);

    return { length: definition.length, width: definition.width };
}

function createLegacyVehicleDimensions(
    options: VehicleSimulationOptions,
): VehicleDimensions | null {
    if (
        options.vehicleLength === undefined &&
        options.vehicleWidth === undefined
    ) {
        return null;
    }

    return {
        length: options.vehicleLength ?? DEFAULT_VEHICLE_LENGTH,
        width: options.vehicleWidth ?? DEFAULT_VEHICLE_WIDTH,
    };
}

interface VehicleLeader {
    readonly distance: number;
    readonly runtime: VehicleRuntime;
}

interface VehicleStepPlan {
    readonly nextSpeed: number;
    readonly travelDistance: number;
}

interface PhysicalStepPlanResolution {
    readonly blockerIds: ReadonlySet<VehicleId>;
    readonly plan: VehicleStepPlan;
}

function createVehicleOnPath(
    vehicleId: VehicleId,
    path: VehicleRoutePath,
    progress: number,
    movementState: VehicleMovementState,
    speed: number,
    dynamics: VehicleDynamics,
    vehicleTypeId: VehicleTypeId,
): Vehicle {
    const sample = sampleVehiclePath(path.metrics, progress);

    return Object.freeze({
        comfortableBrakingDeceleration: dynamics.comfortableBrakingDeceleration,
        desiredSpeed: dynamics.desiredSpeed,
        headingRadians: sample.headingRadians,
        id: vehicleId,
        length: dynamics.length,
        maximumAcceleration: dynamics.maximumAcceleration,
        minimumFollowingGap: dynamics.minimumFollowingGap,
        movementState,
        path: Object.freeze({ id: path.step.id, kind: path.step.kind }),
        position: sample.position,
        progress: Math.min(progress, path.metrics.length),
        speed,
        vehicleTypeId,
        width: dynamics.width,
    });
}

function setVehicleDesiredSpeed(
    runtime: VehicleRuntime,
    desiredSpeed: number,
    updateNormalSpeed: boolean,
): void {
    runtime.dynamics = {
        ...runtime.dynamics,
        desiredSpeed,
        normalDesiredSpeed: updateNormalSpeed
            ? desiredSpeed
            : runtime.dynamics.normalDesiredSpeed,
    };
    runtime.currentVehicle = Object.freeze({
        ...runtime.currentVehicle,
        desiredSpeed,
    });
    runtime.previousVehicle = Object.freeze({
        ...runtime.previousVehicle,
        desiredSpeed,
    });
}

function createVehicleRuntime(
    vehicleId: VehicleId,
    route: VehicleRoute | undefined,
    routePaths: readonly VehicleRoutePath[],
    dynamics: VehicleDynamics,
    initialDistance: number,
    initialSpeed: number,
    vehicleTypeId: VehicleTypeId,
): VehicleRuntime {
    if (route === undefined || routePaths.length === 0) {
        const unavailableVehicle: Vehicle = createUnavailableVehicle(
            vehicleId,
            vehicleTypeId,
            dynamics,
        );

        return {
            avoidedConnectionIds: new Set(),
            currentVehicle: unavailableVehicle,
            dynamics,
            reactionDelayRemainingSeconds: 0,
            previousVehicle: unavailableVehicle,
            route: null,
            routePaths: Object.freeze([]),
            routeStepIndex: 0,
            standstillSeconds: 0,
        };
    }

    const initialLocation = findInitialPathLocation(
        routePaths,
        initialDistance,
    );
    const initialVehicle: Vehicle = createVehicleOnPath(
        vehicleId,
        routePaths[initialLocation.pathIndex],
        initialLocation.progress,
        'running',
        clampInitialSpeed(initialSpeed, dynamics.desiredSpeed),
        dynamics,
        vehicleTypeId,
    );

    return {
        avoidedConnectionIds: new Set(),
        currentVehicle: initialVehicle,
        dynamics,
        reactionDelayRemainingSeconds: 0,
        previousVehicle: initialVehicle,
        route,
        routePaths,
        routeStepIndex: initialLocation.pathIndex,
        standstillSeconds: 0,
    };
}

interface VehiclePathLocation {
    readonly pathIndex: number;
    readonly progress: number;
}

function findInitialPathLocation(
    routePaths: readonly VehicleRoutePath[],
    initialDistance: number,
): VehiclePathLocation {
    let remainingDistance: number = Math.max(initialDistance, 0);

    for (let index: number = 0; index < routePaths.length; index += 1) {
        const pathLength: number = routePaths[index].metrics.length;

        if (
            index === routePaths.length - 1 ||
            remainingDistance <= pathLength
        ) {
            return { pathIndex: index, progress: remainingDistance };
        }

        remainingDistance -= pathLength;
    }

    const lastPathIndex: number = routePaths.length - 1;
    return {
        pathIndex: lastPathIndex,
        progress: routePaths[lastPathIndex].metrics.length,
    };
}

function isActiveVehicle(runtime: VehicleRuntime): boolean {
    return (
        runtime.currentVehicle.movementState === 'running' ||
        runtime.currentVehicle.movementState === 'paused'
    );
}

function areVehicleRoutesShared(
    firstRuntime: VehicleRuntime,
    secondRuntime: VehicleRuntime,
): boolean {
    if (firstRuntime.routePaths.length !== secondRuntime.routePaths.length) {
        return false;
    }

    return firstRuntime.routePaths.every(
        (path, index) =>
            path.step.id === secondRuntime.routePaths[index].step.id &&
            path.step.kind === secondRuntime.routePaths[index].step.kind,
    );
}

function getVehicleRouteDistance(runtime: VehicleRuntime): number {
    let routeDistance: number = runtime.currentVehicle.progress;

    for (let index: number = 0; index < runtime.routeStepIndex; index += 1) {
        routeDistance += runtime.routePaths[index].metrics.length;
    }

    return routeDistance;
}

function createJunctionVehicleState(
    runtime: VehicleRuntime,
): JunctionVehicleState | null {
    const vehicle: Vehicle = runtime.currentVehicle;
    const currentPath: VehicleRoutePath | undefined =
        runtime.routePaths[runtime.routeStepIndex];
    const previousPath: VehicleRoutePath | undefined =
        runtime.routePaths[runtime.routeStepIndex - 1];

    if (
        currentPath?.step.kind === 'lane' &&
        previousPath?.step.kind === 'connection' &&
        isTailInJunctionExit(vehicle)
    ) {
        return {
            connectionId: previousPath.step.id,
            id: vehicle.id,
            isInConnection: true,
            receivingLaneId: currentPath.step.id,
        };
    }

    if (currentPath?.step.kind === 'connection') {
        const receivingPath: VehicleRoutePath | undefined =
            runtime.routePaths[runtime.routeStepIndex + 1];

        return {
            connectionId: currentPath.step.id,
            id: vehicle.id,
            isInConnection: true,
            receivingLaneId:
                receivingPath?.step.kind === 'lane'
                    ? receivingPath.step.id
                    : undefined,
        };
    }

    if (vehicle.movementState !== 'running') {
        return null;
    }

    const nextPath: VehicleRoutePath | undefined =
        runtime.routePaths[runtime.routeStepIndex + 1];
    const receivingPath: VehicleRoutePath | undefined =
        runtime.routePaths[runtime.routeStepIndex + 2];

    if (
        currentPath?.step.kind !== 'lane' ||
        nextPath?.step.kind !== 'connection'
    ) {
        return null;
    }

    const approachDistance: number = Math.max(
        currentPath.metrics.length - vehicle.progress,
        0,
    );

    const comfortableBrakingDistance: number =
        (vehicle.speed * vehicle.speed) /
        (2 * vehicle.comfortableBrakingDeceleration);

    // A faster vehicle joins admission early enough to stop comfortably
    // before the stop line if it is not granted.
    const coordinationDistance: number = Math.max(
        JUNCTION_COORDINATION_APPROACH_DISTANCE,
        comfortableBrakingDistance +
            JUNCTION_STOP_LINE_DISTANCE +
            getPreferredFollowingGap(vehicle),
    );
    const coordinationSeconds: number = estimateTravelSeconds(
        Math.max(approachDistance - coordinationDistance, 0),
        vehicle.speed,
        vehicle.desiredSpeed,
        vehicle.maximumAcceleration,
    );

    if (approachDistance > coordinationDistance) {
        // A moving vehicle that is still far away does not take part in
        // admission, but vehicles that must yield to it need to know that it
        // is coming, so their crossing does not make it brake.
        return vehicle.speed > ONCOMING_MINIMUM_SPEED &&
            coordinationSeconds <= JUNCTION_ONCOMING_HORIZON_SECONDS
            ? {
                  approachDistance,
                  approachLaneId: currentPath.step.id,
                  connectionId: nextPath.step.id,
                  coordinationSeconds,
                  id: vehicle.id,
                  isDistant: true,
                  isInConnection: false,
                  speed: vehicle.speed,
              }
            : null;
    }

    return {
        approachDistance,
        approachLaneId: currentPath.step.id,
        // The vehicle clears the junction with its tail, and a vehicle that
        // follows it on the receiving lane needs its following gap behind it.
        clearanceSeconds: estimateTravelSeconds(
            approachDistance +
                nextPath.metrics.length +
                vehicle.length +
                getPreferredFollowingGap(vehicle),
            vehicle.speed,
            vehicle.desiredSpeed,
            vehicle.maximumAcceleration,
        ),
        connectionId: nextPath.step.id,
        coordinationSeconds: 0,
        id: vehicle.id,
        isCommittedToEntry:
            comfortableBrakingDistance >
            Math.max(approachDistance - JUNCTION_STOP_LINE_DISTANCE, 0) +
                DISTANCE_EPSILON,
        isInConnection: false,
        receivingLaneId:
            receivingPath?.step.kind === 'lane'
                ? receivingPath.step.id
                : undefined,
        speed: vehicle.speed,
    };
}

function getApproachingTargetLaneId(runtime: VehicleRuntime): string | null {
    const currentPath: VehicleRoutePath | undefined =
        runtime.routePaths[runtime.routeStepIndex];
    const connectionPath: VehicleRoutePath | undefined =
        runtime.routePaths[runtime.routeStepIndex + 1];
    const targetPath: VehicleRoutePath | undefined =
        runtime.routePaths[runtime.routeStepIndex + 2];

    return currentPath?.step.kind === 'lane' &&
        connectionPath?.step.kind === 'connection' &&
        targetPath?.step.kind === 'lane'
        ? targetPath.step.id
        : null;
}

function hasReceivingLaneCapacity(
    approachingRuntime: VehicleRuntime,
    targetLaneId: string,
    vehicles: ReadonlyMap<VehicleId, VehicleRuntime>,
): boolean {
    const targetPath: VehicleRoutePath | undefined =
        approachingRuntime.routePaths[approachingRuntime.routeStepIndex + 2];

    if (targetPath === undefined || targetPath.step.kind !== 'lane') {
        return false;
    }

    const approachingVehicle: Vehicle = approachingRuntime.currentVehicle;
    const approachingConnectionId: string | null =
        getApproachingConnectionId(approachingRuntime);
    const minimumEntryClearance: number =
        approachingVehicle.length / 2 +
        getPreferredFollowingGap(approachingVehicle);
    let nearestLaneVehicle: VehicleRuntime | null = null;
    let nearestLaneProgress: number = Number.POSITIVE_INFINITY;

    for (const candidateRuntime of vehicles.values()) {
        if (candidateRuntime.currentVehicle.id === approachingVehicle.id) {
            continue;
        }

        const candidateMovementConnectionId: string | null =
            getReceivingLaneMovementConnectionId(
                candidateRuntime,
                targetLaneId,
            );

        // Moving vehicles of the same movement form a platoon with the
        // approaching vehicle. A stopped one, inside the connection or on the
        // receiving lane, is a queue that would leave the approaching vehicle
        // standing inside the junction.
        if (
            candidateMovementConnectionId === approachingConnectionId &&
            candidateRuntime.currentVehicle.speed > DISTANCE_EPSILON
        ) {
            continue;
        }

        if (
            candidateMovementConnectionId !== null &&
            candidateRuntime.currentVehicle.path?.kind === 'connection'
        ) {
            return false;
        }

        const candidateLaneProgress: number =
            getAbsoluteLaneProgress(candidateRuntime);

        if (
            candidateRuntime.currentVehicle.path?.kind === 'lane' &&
            candidateRuntime.currentVehicle.path.id === targetLaneId &&
            candidateLaneProgress < nearestLaneProgress
        ) {
            nearestLaneVehicle = candidateRuntime;
            nearestLaneProgress = candidateLaneProgress;
        }
    }

    if (nearestLaneVehicle === null) {
        return targetPath.metrics.length >= minimumEntryClearance;
    }

    return (
        nearestLaneProgress >=
        Math.max(
            minimumEntryClearance,
            getRequiredVehicleCenterDistance(
                approachingVehicle,
                nearestLaneVehicle.currentVehicle,
            ),
        )
    );
}

function getApproachingConnectionId(runtime: VehicleRuntime): string | null {
    const connectionPath: VehicleRoutePath | undefined =
        runtime.routePaths[runtime.routeStepIndex + 1];

    return connectionPath?.step.kind === 'connection'
        ? connectionPath.step.id
        : null;
}

function getReceivingLaneMovementConnectionId(
    runtime: VehicleRuntime,
    targetLaneId: string,
): string | null {
    const currentPath: VehicleRoutePath | undefined =
        runtime.routePaths[runtime.routeStepIndex];

    if (
        currentPath?.step.kind === 'connection' &&
        runtime.routePaths[runtime.routeStepIndex + 1]?.step.id === targetLaneId
    ) {
        return currentPath.step.id;
    }

    return currentPath?.step.kind === 'lane' &&
        currentPath.step.id === targetLaneId &&
        runtime.routePaths[runtime.routeStepIndex - 1]?.step.kind ===
            'connection'
        ? runtime.routePaths[runtime.routeStepIndex - 1].step.id
        : null;
}

function calculateReactionDelay(
    vehicleId: VehicleId,
    minimumDelaySeconds: number,
    maximumDelaySeconds: number,
): number {
    const normalizedHash: number = getStableVehicleFraction(vehicleId);
    return (
        minimumDelaySeconds +
        (maximumDelaySeconds - minimumDelaySeconds) * normalizedHash
    );
}

function getStableVehicleFraction(vehicleId: VehicleId): number {
    let hash: number = 0;

    for (const character of vehicleId) {
        hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
    }

    hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
    hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
    hash = (hash ^ (hash >>> 16)) >>> 0;
    return hash / 0xffffffff;
}

function getPreferredFollowingGap(vehicle: Vehicle): number {
    return (
        vehicle.minimumFollowingGap +
        MAX_FOLLOWING_GAP_VARIATION * getStableVehicleFraction(vehicle.id)
    );
}

function applyReactionDelay(
    vehicle: Vehicle,
    leader: VehicleLeader | null,
    runtime: VehicleRuntime,
    fixedStepSeconds: number,
): number {
    if (leader === null) {
        return calculateTargetSpeed(vehicle, leader);
    }

    const leaderStartedMoving: boolean =
        leader.runtime.currentVehicle.speed > DISTANCE_EPSILON &&
        leader.runtime.previousVehicle.speed <= DISTANCE_EPSILON;

    if (
        leaderStartedMoving &&
        runtime.reactionDelayRemainingSeconds <= DISTANCE_EPSILON
    ) {
        runtime.reactionDelayRemainingSeconds =
            runtime.dynamics.reactionDelaySeconds;
    }

    if (runtime.reactionDelayRemainingSeconds > DISTANCE_EPSILON) {
        runtime.reactionDelayRemainingSeconds = Math.max(
            0,
            runtime.reactionDelayRemainingSeconds - fixedStepSeconds,
        );
        return vehicle.speed;
    }

    return calculateTargetSpeed(vehicle, leader);
}

function calculateVehicleStepPlan(
    runtime: VehicleRuntime,
    vehicles: ReadonlyMap<VehicleId, VehicleRuntime>,
    fixedStepSeconds: number,
    plans: Map<VehicleId, VehicleStepPlan>,
    visitingVehicleIds: Set<VehicleId>,
    junctionStopDistances: ReadonlyMap<VehicleId, number>,
): VehicleStepPlan {
    const vehicleId: VehicleId = runtime.currentVehicle.id;
    const existingPlan: VehicleStepPlan | undefined = plans.get(vehicleId);

    if (existingPlan !== undefined) {
        return existingPlan;
    }

    if (visitingVehicleIds.has(vehicleId)) {
        return { nextSpeed: 0, travelDistance: 0 };
    }

    visitingVehicleIds.add(vehicleId);

    const leader: VehicleLeader | null = findLeader(runtime, vehicles);
    const targetSpeed: number = applyReactionDelay(
        runtime.currentVehicle,
        leader,
        runtime,
        fixedStepSeconds,
    );
    const junctionTargetSpeed: number = calculateJunctionTargetSpeed(
        runtime.currentVehicle,
        junctionStopDistances.get(vehicleId),
    );
    const nextSpeed: number = calculateNextSpeed(
        runtime.currentVehicle,
        Math.min(targetSpeed, junctionTargetSpeed),
        fixedStepSeconds,
    );
    const requestedDistance: number = calculateTravelDistance(
        runtime.currentVehicle.speed,
        nextSpeed,
        fixedStepSeconds,
    );
    const followingPlan: VehicleStepPlan = createSafeStepPlan(
        runtime,
        leader,
        requestedDistance,
        nextSpeed,
        fixedStepSeconds,
        vehicles,
        plans,
        visitingVehicleIds,
        junctionStopDistances,
    );
    const junctionStopDistance: number | undefined =
        junctionStopDistances.get(vehicleId);
    const plan: VehicleStepPlan =
        junctionStopDistance === undefined
            ? followingPlan
            : limitVehicleStepToDistance(
                  runtime.currentVehicle,
                  followingPlan.travelDistance,
                  followingPlan.nextSpeed,
                  junctionStopDistance,
                  fixedStepSeconds,
              );

    visitingVehicleIds.delete(vehicleId);
    plans.set(vehicleId, plan);
    return plan;
}

function createSafeStepPlan(
    runtime: VehicleRuntime,
    leader: VehicleLeader | null,
    requestedDistance: number,
    nextSpeed: number,
    fixedStepSeconds: number,
    vehicles: ReadonlyMap<VehicleId, VehicleRuntime>,
    plans: Map<VehicleId, VehicleStepPlan>,
    visitingVehicleIds: Set<VehicleId>,
    junctionStopDistances: ReadonlyMap<VehicleId, number>,
): VehicleStepPlan {
    if (leader === null) {
        return { nextSpeed, travelDistance: requestedDistance };
    }

    const leaderPlan: VehicleStepPlan =
        leader.runtime.currentVehicle.movementState === 'running'
            ? calculateVehicleStepPlan(
                  leader.runtime,
                  vehicles,
                  fixedStepSeconds,
                  plans,
                  visitingVehicleIds,
                  junctionStopDistances,
              )
            : { nextSpeed: 0, travelDistance: 0 };
    const availableDistance: number = Math.max(
        leader.distance +
            leaderPlan.travelDistance -
            getRequiredVehicleCenterDistance(
                runtime.currentVehicle,
                leader.runtime.currentVehicle,
            ),
        0,
    );

    return limitVehicleStepToDistance(
        runtime.currentVehicle,
        requestedDistance,
        nextSpeed,
        availableDistance,
        fixedStepSeconds,
    );
}

function findLeader(
    follower: VehicleRuntime,
    vehicles: ReadonlyMap<VehicleId, VehicleRuntime>,
): VehicleLeader | null {
    let closestLeader: VehicleLeader | null = null;

    for (const candidate of vehicles.values()) {
        if (
            candidate.currentVehicle.id === follower.currentVehicle.id ||
            candidate.currentVehicle.movementState === 'unavailable' ||
            candidate.currentVehicle.movementState === 'completed'
        ) {
            continue;
        }

        const distance: number | null = getDistanceToVehicleAhead(
            follower,
            candidate,
        );

        if (
            distance === null ||
            (closestLeader !== null && distance >= closestLeader.distance)
        ) {
            continue;
        }

        closestLeader = { distance, runtime: candidate };
    }

    return closestLeader;
}

function getDistanceToVehicleAhead(
    follower: VehicleRuntime,
    candidate: VehicleRuntime,
): number | null {
    const followerPath: VehicleRoutePath | undefined =
        follower.routePaths[follower.routeStepIndex];
    const candidatePath = candidate.currentVehicle.path;

    if (followerPath === undefined || candidatePath === null) {
        return null;
    }

    const candidatePathIndex: number = follower.routePaths.findIndex(
        (path, index) =>
            index >= follower.routeStepIndex &&
            path.step.id === candidatePath.id &&
            path.step.kind === candidatePath.kind,
    );

    if (candidatePathIndex < follower.routeStepIndex) {
        return null;
    }

    // Progress counts from the start of the route path, which is mid-lane for
    // a route that starts inside a lane. Compare absolute lane distances.
    if (candidatePathIndex === follower.routeStepIndex) {
        const distance: number =
            getAbsoluteLaneProgress(candidate) -
            getAbsoluteLaneProgress(follower);

        return distance >= -DISTANCE_EPSILON ? Math.max(distance, 0) : null;
    }

    let distance: number =
        followerPath.metrics.length - follower.currentVehicle.progress;

    for (
        let index: number = follower.routeStepIndex + 1;
        index < candidatePathIndex;
        index += 1
    ) {
        distance += follower.routePaths[index].metrics.length;
    }

    // Later paths of the follower always start at the beginning of the lane.
    return distance + getAbsoluteLaneProgress(candidate);
}

/**
 * Returns the lane distance where the current route path of a vehicle starts.
 *
 * Only the first path of a route that starts inside a lane is trimmed at its
 * start; every later lane path starts at the beginning of the lane.
 */
function getLaneStartOffset(runtime: VehicleRuntime): number {
    const currentPath: VehicleRoutePath | undefined =
        runtime.routePaths[runtime.routeStepIndex];

    return runtime.routeStepIndex === 0 &&
        currentPath?.step.kind === 'lane' &&
        runtime.route?.start?.laneId === currentPath.step.id
        ? runtime.route.start.distance
        : 0;
}

/** Returns the distance of a vehicle from the start of its current lane or connection. */
function getAbsoluteLaneProgress(runtime: VehicleRuntime): number {
    return runtime.currentVehicle.progress + getLaneStartOffset(runtime);
}

/** Returns whether the tail of a vehicle that just left a connection is still in the junction. */
function isTailInJunctionExit(vehicle: Vehicle): boolean {
    return vehicle.progress < vehicle.length * JUNCTION_EXIT_CLEARANCE_FRACTION;
}

function calculateTargetSpeed(
    vehicle: Vehicle,
    leader: VehicleLeader | null,
): number {
    if (leader === null) {
        return vehicle.desiredSpeed;
    }

    const availableGap: number =
        leader.distance -
        (vehicle.length + leader.runtime.currentVehicle.length) / 2;
    const stoppingGap: number =
        availableGap - getPreferredFollowingGap(vehicle);

    if (stoppingGap <= 0) {
        return 0;
    }

    const safeSpeedSquared: number =
        leader.runtime.currentVehicle.speed ** 2 +
        2 * vehicle.comfortableBrakingDeceleration * stoppingGap;

    return Math.min(
        vehicle.desiredSpeed,
        Math.sqrt(Math.max(safeSpeedSquared, 0)),
    );
}

function calculateJunctionTargetSpeed(
    vehicle: Vehicle,
    stopDistance: number | undefined,
): number {
    if (stopDistance === undefined) {
        return vehicle.desiredSpeed;
    }

    const brakingDistance: number = Math.max(
        stopDistance - getPreferredFollowingGap(vehicle),
        0,
    );

    return Math.min(
        vehicle.desiredSpeed,
        Math.sqrt(
            Math.max(
                2 * vehicle.comfortableBrakingDeceleration * brakingDistance,
                0,
            ),
        ),
    );
}

function calculateNextSpeed(
    vehicle: Vehicle,
    targetSpeed: number,
    fixedStepSeconds: number,
): number {
    return targetSpeed >= vehicle.speed
        ? Math.min(
              targetSpeed,
              vehicle.speed + vehicle.maximumAcceleration * fixedStepSeconds,
          )
        : Math.max(
              targetSpeed,
              vehicle.speed -
                  vehicle.comfortableBrakingDeceleration * fixedStepSeconds,
          );
}

function calculateTravelDistance(
    currentSpeed: number,
    nextSpeed: number,
    fixedStepSeconds: number,
): number {
    return Math.max(0, ((currentSpeed + nextSpeed) / 2) * fixedStepSeconds);
}

function limitVehicleStepToDistance(
    vehicle: Vehicle,
    requestedDistance: number,
    nextSpeed: number,
    availableDistance: number,
    fixedStepSeconds: number,
): VehicleStepPlan {
    if (requestedDistance <= availableDistance + DISTANCE_EPSILON) {
        return { nextSpeed, travelDistance: requestedDistance };
    }

    const maximumAverageSpeed: number = availableDistance / fixedStepSeconds;
    const limitedSpeed: number = Math.min(
        nextSpeed,
        Math.max(0, 2 * maximumAverageSpeed - vehicle.speed),
    );

    return {
        nextSpeed: limitedSpeed,
        travelDistance: Math.min(
            availableDistance,
            calculateTravelDistance(
                vehicle.speed,
                limitedSpeed,
                fixedStepSeconds,
            ),
        ),
    };
}

function getRequiredVehicleCenterDistance(
    follower: Vehicle,
    leader: Vehicle,
): number {
    return (
        (follower.length + leader.length) / 2 +
        getPreferredFollowingGap(follower)
    );
}

function findSafePhysicalStepPlan(
    runtime: VehicleRuntime,
    originalPlan: VehicleStepPlan,
    orderedRuntimes: readonly VehicleRuntime[],
    resolvedPlans: ReadonlyMap<VehicleId, VehicleStepPlan>,
    fixedStepSeconds: number,
): PhysicalStepPlanResolution {
    const blockerIds: Set<VehicleId> = new Set();

    if (originalPlan.travelDistance <= DISTANCE_EPSILON) {
        return { blockerIds, plan: originalPlan };
    }

    const hasCollision = (travelDistance: number): boolean => {
        const candidateMotion: readonly VehicleFootprint[] =
            createVehicleMotionSamples(
                runtime,
                travelDistance,
                originalPlan.nextSpeed,
            );

        for (const otherRuntime of orderedRuntimes) {
            if (otherRuntime.currentVehicle.id === runtime.currentVehicle.id) {
                continue;
            }

            const otherPlan: VehicleStepPlan =
                resolvedPlans.get(otherRuntime.currentVehicle.id) ??
                createStationaryStepPlan();
            const otherMotion: readonly VehicleFootprint[] =
                createVehicleMotionSamples(
                    otherRuntime,
                    otherPlan.travelDistance,
                    otherPlan.nextSpeed,
                );

            if (areVehicleMotionsOverlapping(candidateMotion, otherMotion)) {
                blockerIds.add(otherRuntime.currentVehicle.id);
                return true;
            }
        }

        return false;
    };

    if (!hasCollision(originalPlan.travelDistance)) {
        return { blockerIds, plan: originalPlan };
    }

    if (hasCollision(0)) {
        return { blockerIds, plan: createStationaryStepPlan() };
    }

    let safeDistance: number = 0;
    let unsafeDistance: number = originalPlan.travelDistance;

    for (let iteration: number = 0; iteration < 16; iteration += 1) {
        const candidateDistance: number = (safeDistance + unsafeDistance) / 2;

        if (hasCollision(candidateDistance)) {
            unsafeDistance = candidateDistance;
        } else {
            safeDistance = candidateDistance;
        }
    }

    return {
        blockerIds,
        plan: limitVehicleStepToDistance(
            runtime.currentVehicle,
            originalPlan.travelDistance,
            originalPlan.nextSpeed,
            safeDistance,
            fixedStepSeconds,
        ),
    };
}

function createVehicleMotionSamples(
    runtime: VehicleRuntime,
    travelDistance: number,
    nextSpeed: number,
): readonly VehicleFootprint[] {
    const sampleCount: number = Math.max(
        1,
        Math.ceil(
            travelDistance /
                Math.max(runtime.currentVehicle.length * 0.2, 0.05),
        ),
    );
    const footprints: VehicleFootprint[] = [];

    for (let index: number = 0; index <= sampleCount; index += 1) {
        const vehicle: Vehicle = previewVehicleAfterDistance(
            runtime,
            (travelDistance * index) / sampleCount,
            nextSpeed,
        );
        const footprint: VehicleFootprint | null =
            createVehicleFootprint(vehicle);

        if (footprint !== null) {
            footprints.push(footprint);
        }
    }

    return footprints;
}

function previewVehicleAfterDistance(
    runtime: VehicleRuntime,
    distance: number,
    nextSpeed: number,
): Vehicle {
    let remainingDistance: number = distance;
    let pathIndex: number = runtime.routeStepIndex;
    let nextVehicle: Vehicle = runtime.currentVehicle;

    while (remainingDistance > DISTANCE_EPSILON) {
        const currentPath: VehicleRoutePath | undefined =
            runtime.routePaths[pathIndex];

        if (currentPath === undefined) {
            return completeVehicle(nextVehicle);
        }

        const distanceToPathEnd: number = Math.max(
            currentPath.metrics.length - nextVehicle.progress,
            0,
        );

        if (distanceToPathEnd <= DISTANCE_EPSILON) {
            pathIndex += 1;
            const nextPath: VehicleRoutePath | undefined =
                runtime.routePaths[pathIndex];

            if (nextPath === undefined) {
                return completeVehicle(nextVehicle);
            }

            nextVehicle = createVehicleOnPath(
                nextVehicle.id,
                nextPath,
                0,
                'running',
                nextSpeed,
                runtime.dynamics,
                nextVehicle.vehicleTypeId,
            );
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

    return updateVehicleSpeed(nextVehicle, nextSpeed);
}

function createStationaryStepPlan(): VehicleStepPlan {
    return { nextSpeed: 0, travelDistance: 0 };
}

function compareVehicleRuntimes(
    first: VehicleRuntime,
    second: VehicleRuntime,
): number {
    return first.currentVehicle.id.localeCompare(second.currentVehicle.id);
}

function interpolateVehicle(
    runtime: VehicleRuntime,
    interpolationProgress: number,
): Vehicle {
    const currentVehicle: Vehicle = runtime.currentVehicle;
    const previousVehicle: Vehicle = runtime.previousVehicle;

    if (
        currentVehicle.position === null ||
        previousVehicle.position === null ||
        currentVehicle.movementState !== 'running'
    ) {
        return currentVehicle;
    }

    return Object.freeze({
        ...currentVehicle,
        headingRadians: interpolateHeading(
            previousVehicle.headingRadians,
            currentVehicle.headingRadians,
            interpolationProgress,
        ),
        position: Object.freeze({
            x:
                previousVehicle.position.x +
                (currentVehicle.position.x - previousVehicle.position.x) *
                    interpolationProgress,
            z:
                previousVehicle.position.z +
                (currentVehicle.position.z - previousVehicle.position.z) *
                    interpolationProgress,
        }),
    });
}

function createUnavailableVehicle(
    vehicleId: VehicleId,
    vehicleTypeId: VehicleTypeId,
    dynamics: VehicleDynamics,
): Vehicle {
    return Object.freeze({
        comfortableBrakingDeceleration: dynamics.comfortableBrakingDeceleration,
        desiredSpeed: 0,
        headingRadians: 0,
        id: vehicleId,
        length: dynamics.length,
        width: dynamics.width,
        maximumAcceleration: dynamics.maximumAcceleration,
        minimumFollowingGap: dynamics.minimumFollowingGap,
        movementState: 'unavailable',
        path: null,
        position: null,
        progress: 0,
        speed: 0,
        vehicleTypeId,
    });
}

function clampInitialSpeed(initialSpeed: number, desiredSpeed: number): number {
    return Math.max(0, Math.min(initialSpeed, desiredSpeed));
}

function completeVehicle(vehicle: Vehicle): Vehicle {
    return Object.freeze({
        ...vehicle,
        movementState: 'completed',
        speed: 0,
    });
}

function updateVehicleSpeed(vehicle: Vehicle, speed: number): Vehicle {
    return Object.freeze({ ...vehicle, speed: Math.max(speed, 0) });
}

function interpolateHeading(
    previousHeading: number,
    currentHeading: number,
    progress: number,
): number {
    const difference: number = Math.atan2(
        Math.sin(currentHeading - previousHeading),
        Math.cos(currentHeading - previousHeading),
    );

    return previousHeading + difference * progress;
}
