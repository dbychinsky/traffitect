import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import type {
    Vehicle,
    VehicleId,
    VehicleMovementState,
    VehicleRoute,
} from './vehicleModel';
import { resolveVehicleRoutePaths, type VehicleRoutePath } from './routePaths';
import {
    JunctionCoordinator,
    type JunctionVehicleState,
} from './junctionCoordinator';
import { sampleVehiclePath } from './vehiclePath';

const DEFAULT_FIXED_STEP_SECONDS: number = 1 / 60;
const DEFAULT_VEHICLE_SPEED: number = 2;
const DEFAULT_COMFORTABLE_BRAKING_DECELERATION: number = 3.5;
const DEFAULT_MAXIMUM_ACCELERATION: number = 1.2;
const DEFAULT_MINIMUM_FOLLOWING_GAP: number = 0.4;
const DEFAULT_VEHICLE_LENGTH: number = 0.48;
const DEFAULT_MINIMUM_REACTION_DELAY_SECONDS: number = 0.4;
const DEFAULT_MAXIMUM_REACTION_DELAY_SECONDS: number = 1.1;
const MAX_FOLLOWING_GAP_VARIATION: number = 0.24;
const DISTANCE_EPSILON: number = 0.000001;
const JUNCTION_STOP_LINE_DISTANCE: number = 0.3;

/** Configures deterministic movement for a vehicle simulation instance. */
export interface VehicleSimulationOptions {
    readonly comfortableBrakingDeceleration?: number;
    readonly maximumAcceleration?: number;
    readonly minimumFollowingGap?: number;
    readonly minimumReactionDelaySeconds?: number;
    readonly maximumReactionDelaySeconds?: number;
    readonly fixedStepSeconds?: number;
    readonly speed?: number;
    readonly vehicleLength?: number;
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
    private readonly vehicleLength: number;
    private readonly defaultRoute: VehicleRoute | null;
    private readonly completedVehicles: Map<VehicleId, Vehicle> = new Map();
    private readonly vehicles: Map<VehicleId, VehicleRuntime> = new Map();
    private readonly graph: LaneGraph;
    private readonly junctionCoordinator: JunctionCoordinator;
    private stoppedLeaderId: VehicleId | null = null;

    constructor(
        graph: LaneGraph,
        route: VehicleRoute | null = null,
        options: VehicleSimulationOptions = {},
    ) {
        this.fixedStepSeconds =
            options.fixedStepSeconds ?? DEFAULT_FIXED_STEP_SECONDS;
        this.speed = options.speed ?? DEFAULT_VEHICLE_SPEED;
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
        this.vehicleLength = options.vehicleLength ?? DEFAULT_VEHICLE_LENGTH;
        this.defaultRoute = route;
        this.graph = graph;
        this.junctionCoordinator = new JunctionCoordinator(graph);
    }

    /** Creates or replaces one vehicle on a validated route. */
    spawn(
        vehicleId: VehicleId,
        route: VehicleRoute | undefined = this.defaultRoute ?? undefined,
        initialDistance: number = 0,
        initialSpeed: number = this.speed,
        desiredSpeed: number = this.speed,
    ): Vehicle | null {
        const routePaths: readonly VehicleRoutePath[] =
            route === undefined
                ? []
                : resolveVehicleRoutePaths(this.graph, route);
        const runtime: VehicleRuntime = createVehicleRuntime(
            vehicleId,
            route,
            routePaths,
            this.createVehicleDynamics(vehicleId, desiredSpeed),
            initialDistance,
            initialSpeed,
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
            this.stoppedLeaderId = null;
            return;
        }

        this.vehicles.delete(vehicleId);
        this.completedVehicles.delete(vehicleId);
        if (this.stoppedLeaderId === vehicleId) {
            this.stoppedLeaderId = null;
        }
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
        const progress: number =
            this.accumulatedSeconds / this.fixedStepSeconds;

        return Object.freeze(
            [...this.vehicles.values()]
                .map((runtime) => interpolateVehicle(runtime, progress))
                .filter((vehicle) => vehicle.movementState !== 'unavailable'),
        );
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
    ): VehicleDynamics {
        const normalDesiredSpeed: number = Math.max(desiredSpeed, 0);

        return {
            comfortableBrakingDeceleration: this.comfortableBrakingDeceleration,
            desiredSpeed: normalDesiredSpeed,
            length: this.vehicleLength,
            maximumAcceleration: this.maximumAcceleration,
            minimumFollowingGap: this.minimumFollowingGap,
            normalDesiredSpeed,
            reactionDelaySeconds: calculateReactionDelay(
                vehicleId,
                this.minimumReactionDelaySeconds,
                this.maximumReactionDelaySeconds,
            ),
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

        const completedVehicleIds: VehicleId[] = [];

        for (const runtime of this.vehicles.values()) {
            const plan: VehicleStepPlan | undefined = plans.get(
                runtime.currentVehicle.id,
            );

            if (plan === undefined) {
                continue;
            }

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

        for (const vehicleId of completedVehicleIds) {
            this.vehicles.delete(vehicleId);
        }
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

        const yieldingVehicleIds: ReadonlySet<string> =
            this.junctionCoordinator.getYieldingVehicleIds(junctionVehicles);
        const stopDistances: Map<VehicleId, number> = new Map();

        for (const runtime of this.vehicles.values()) {
            const vehicle: Vehicle = runtime.currentVehicle;

            if (!yieldingVehicleIds.has(vehicle.id)) {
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
    dynamics: VehicleDynamics;
    reactionDelayRemainingSeconds: number;
    readonly route: VehicleRoute | null;
    readonly routePaths: readonly VehicleRoutePath[];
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
}

interface VehicleLeader {
    readonly distance: number;
    readonly runtime: VehicleRuntime;
}

interface VehicleStepPlan {
    readonly nextSpeed: number;
    readonly travelDistance: number;
}

function createVehicleOnPath(
    vehicleId: VehicleId,
    path: VehicleRoutePath,
    progress: number,
    movementState: VehicleMovementState,
    speed: number,
    dynamics: VehicleDynamics,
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
): VehicleRuntime {
    if (route === undefined || routePaths.length === 0) {
        const unavailableVehicle: Vehicle = createUnavailableVehicle(vehicleId);

        return {
            currentVehicle: unavailableVehicle,
            dynamics,
            reactionDelayRemainingSeconds: 0,
            previousVehicle: unavailableVehicle,
            route: null,
            routePaths: Object.freeze([]),
            routeStepIndex: 0,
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
    );

    return {
        currentVehicle: initialVehicle,
        dynamics,
        reactionDelayRemainingSeconds: 0,
        previousVehicle: initialVehicle,
        route,
        routePaths,
        routeStepIndex: initialLocation.pathIndex,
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

    if (currentPath?.step.kind === 'connection') {
        return {
            connectionId: currentPath.step.id,
            id: vehicle.id,
            isInConnection: true,
        };
    }

    if (vehicle.movementState !== 'running') {
        return null;
    }

    const nextPath: VehicleRoutePath | undefined =
        runtime.routePaths[runtime.routeStepIndex + 1];

    return currentPath?.step.kind === 'lane' &&
        nextPath?.step.kind === 'connection'
        ? {
              connectionId: nextPath.step.id,
              id: vehicle.id,
              isInConnection: false,
          }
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

    if (candidatePathIndex === follower.routeStepIndex) {
        const distance: number =
            candidate.currentVehicle.progress -
            follower.currentVehicle.progress;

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

    return distance + candidate.currentVehicle.progress;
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

function createUnavailableVehicle(vehicleId: VehicleId): Vehicle {
    return Object.freeze({
        comfortableBrakingDeceleration: 0,
        desiredSpeed: 0,
        headingRadians: 0,
        id: vehicleId,
        length: 0,
        maximumAcceleration: 0,
        minimumFollowingGap: 0,
        movementState: 'unavailable',
        path: null,
        position: null,
        progress: 0,
        speed: 0,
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
