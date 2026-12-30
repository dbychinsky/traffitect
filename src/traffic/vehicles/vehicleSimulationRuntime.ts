import type { EmergencyDrive } from '#/traffic/emergency/emergencyDrive';
import {
    applyLateralPosition,
    type LateralPosition,
} from '#/traffic/emergency/lateralPosition';
import {
    DEFAULT_VEHICLE_LENGTH,
    DEFAULT_VEHICLE_WIDTH,
    type Vehicle,
    type VehicleId,
    type VehicleMovementState,
    type VehicleRoute,
} from '#/traffic/vehicles/vehicleModel';
import { adaptToSpeedLimit } from '#/traffic/vehicles/vehicleDrivers';
import {
    getVehicleTypeDefinition,
    type VehicleTypeDefinition,
    type DriverAggression,
    type VehicleTypeId,
} from '#/traffic/vehicles/vehicleTypes';
import { type VehicleRoutePath } from '#/traffic/vehicles/routePaths';
import type { LaneConnectionId } from '#/traffic/lanes/laneGraph';
import {
    sampleVehiclePath,
    type VehiclePathSample,
    type VehiclePathMetrics,
} from '#/traffic/vehicles/vehiclePath';
import type { VehicleSimulationOptions } from '#/traffic/vehicles/vehicleSimulationTypes';
import type { LaneChangeDirection } from '#/traffic/lanes/laneAdjacency';
import { DISTANCE_EPSILON } from '#/traffic/vehicles/vehicleSimulationConstants';
import type { RoadPoint } from '#/roads/model';

/**
 * Stores one explicitly requested experimental lane change.
 */
export interface VehicleLaneChange {
    readonly sourceLaneId: string;
    readonly targetLaneId: string;
    readonly direction: LaneChangeDirection;
    readonly metrics: VehiclePathMetrics;
    phase: 'signaling' | 'executing';
    signalRemainingSeconds: number;
    readonly sourceStartProgress: number;
    readonly sourceDistance: number;
    readonly continuation: VehicleRoute;
    readonly continuationPaths: readonly VehicleRoutePath[];
    /** Holds the vehicle on the target lane if the destination is unreachable. */
    readonly continuationShouldPause?: boolean;
    progress: number;
}

/**
 * Describes how far a travel distance carries a lane change along its trajectory.
 */
export interface LaneChangeAdvance {
    /**
     * Whether the vehicle reaches the trajectory end and joins the target path.
     */
    readonly completes: boolean;
    /**
     * Distance consumed on the lateral trajectory.
     */
    readonly trajectoryDistance: number;
    /**
     * Distance left to drive on the target path after completion.
     */
    readonly continuationDistance: number;
}

/**
 * Splits one step's travel distance between a trajectory and its continuation.
 *
 * Planning previews and execution share this rule. A step that reaches the
 * trajectory end, within the distance tolerance, belongs to the target path.
 */
export function resolveLaneChangeAdvance(
    maneuver: Pick<VehicleLaneChange, 'metrics' | 'progress'>,
    distance: number,
): LaneChangeAdvance {
    const remaining: number = Math.max(
        maneuver.metrics.length - maneuver.progress,
        0,
    );
    if (distance < remaining - DISTANCE_EPSILON) {
        return {
            completes: false,
            trajectoryDistance: distance,
            continuationDistance: 0,
        };
    }

    return {
        completes: true,
        trajectoryDistance: remaining,
        continuationDistance: Math.max(distance - remaining, 0),
    };
}

export interface VehicleRuntime {
    laneChange: VehicleLaneChange | null;
    /** Lane centerline to match before resuming a vehicle held by a road edit. */
    waitingLaneGeometry: readonly RoadPoint[] | null;
    overtaking: VehicleOvertaking | null;
    /** Simulated delay before the driver considers overtaking again. */
    overtakingRetrySeconds: number;
    /** Number of times the driver refused to pass a slower vehicle. */
    overtakingRefusalCount?: number;
    /** Vehicle that the driver decided to pass as soon as it is possible. */
    overtakingTargetId?: VehicleId;
    /** Simulated delay before another discretionary lane change is considered. */
    discretionaryLaneChangeCooldownSeconds: number;
    mandatoryTurnIntent: VehicleRoute | null;
    isAutomaticMandatoryTurnIntent: boolean;
    autonomousIntentRouteStepIndex: number;
    mandatoryTurnRetrySeconds: number;
    /**
     * Connections this driver already gave up on while looking for a detour.
     */
    readonly avoidedConnectionIds: Set<string>;
    dynamics: VehicleDynamics;
    /** Present on a vehicle that serves an emergency call. */
    emergency?: EmergencyDrive;
    /** Highest speed while the driver lets an emergency vehicle pass. */
    emergencySpeedLimit?: number;
    /** The driver moves to the edge of the road for an emergency vehicle. */
    isMakingRoom?: boolean;
    /** Speed at the end of the departure hold. */
    departureSpeed?: number;
    /** The driver lets an emergency vehicle onto the road. */
    isHeldForExit?: boolean;
    /** Standing emergency vehicle that the driver passes on the left. */
    passedEmergencyId?: VehicleId;
    /** Lateral position before the current step. */
    lateralBeforeStep?: LateralPosition;
    /**
     * Connection for which the vehicle has completed its required full stop.
     */
    completedStopConnectionId: LaneConnectionId | null;
    /**
     * Elapsed simulated seconds of an active courtesy headlight sequence.
     */
    headlightFlashElapsedSeconds: number | null;
    /**
     * Elapsed simulated seconds of an active gratitude hazard sequence.
     */
    gratitudeHazardFlashElapsedSeconds: number | null;
    /**
     * Defers gratitude until no directional turn signal remains required.
     */
    isGratitudePending: boolean;
    /** Time in which the vehicle still moves from its parking space to the lane. */
    departureHoldSeconds: number;
    /** The vehicle must not turn off the road at the end of its route yet. */
    isArrivalHeld?: boolean;
    /** Time in which its body still blocks the lane after it turned off. */
    turnOffSeconds?: number;
    reactionDelayRemainingSeconds: number;
    route: VehicleRoute | null;
    routePaths: readonly VehicleRoutePath[];
    /**
     * Consecutive simulated seconds the vehicle stood still while running.
     */
    standstillSeconds: number;
    currentVehicle: Vehicle;
    previousVehicle: Vehicle;
    routeStepIndex: number;
    speedBeforeUserPause: number | null;
}

/**
 * Tracks one discretionary pass to prevent repeated lane switching.
 */
export interface VehicleOvertaking {
    readonly leaderId: VehicleId;
    readonly sourceLaneId: string;
    readonly passingLaneId: string;
    phase: 'passing' | 'returning' | 'cooldown';
    retrySeconds: number;
}

export interface VehicleDynamics {
    /** Without it, any vehicle passes slower ones with a fixed advantage. */
    readonly aggression?: DriverAggression;
    /**
     * Speed at the end of the route of a vehicle that turns off the road there.
     * Without it, the vehicle leaves the map at its driving speed.
     */
    readonly arrivalSpeed?: number;
    readonly comfortableBrakingDeceleration: number;
    readonly desiredSpeed: number;
    readonly headwaySeconds?: number;
    /** Position beside the centre of the lane. */
    readonly lateral?: LateralPosition;
    readonly length: number;
    readonly maximumAcceleration: number;
    readonly minimumFollowingGap: number;
    readonly normalDesiredSpeed: number;
    readonly reactionDelaySeconds: number;
    readonly width: number;
}

export interface VehicleDimensions {
    readonly length: number;
    readonly width: number;
}

export function getVehicleTypeDimensions(
    vehicleTypeId: VehicleTypeId,
): VehicleDimensions {
    const definition: VehicleTypeDefinition =
        getVehicleTypeDefinition(vehicleTypeId);

    return { length: definition.length, width: definition.width };
}

export function createLegacyVehicleDimensions(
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

export interface VehicleLeader {
    readonly distance: number;
    readonly runtime: VehicleRuntime;
}

export interface VehicleStepPlan {
    readonly nextSpeed: number;
    readonly travelDistance: number;
}

export interface PhysicalStepPlanResolution {
    readonly blockerIds: ReadonlySet<VehicleId>;
    readonly plan: VehicleStepPlan;
}

/**
 * Returns the free-driving speed of a vehicle on one path of its route.
 *
 * Only a vehicle with a driver follows the speed limit.
 */
export function getPathDesiredSpeed(
    { aggression, desiredSpeed }: VehicleDynamics,
    { speedLimit }: VehicleRoutePath,
): number {
    return aggression === undefined ||
        speedLimit === undefined ||
        !Number.isFinite(speedLimit) ||
        desiredSpeed <= 0
        ? desiredSpeed
        : adaptToSpeedLimit(desiredSpeed, speedLimit);
}

export function createVehicleOnPath(
    vehicleId: VehicleId,
    path: VehicleRoutePath,
    progress: number,
    movementState: VehicleMovementState,
    speed: number,
    dynamics: VehicleDynamics,
    vehicleTypeId: VehicleTypeId,
): Vehicle {
    const center: VehiclePathSample = sampleVehiclePath(path.metrics, progress);
    const sample: VehiclePathSample =
        dynamics.lateral === undefined
            ? center
            : applyLateralPosition(center, dynamics.lateral);

    return Object.freeze({
        comfortableBrakingDeceleration: dynamics.comfortableBrakingDeceleration,
        desiredSpeed: getPathDesiredSpeed(dynamics, path),
        headingRadians: sample.headingRadians,
        headwaySeconds: dynamics.headwaySeconds,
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

export function setVehicleDesiredSpeed(
    runtime: VehicleRuntime,
    desiredSpeed: number,
    shouldUpdateNormalSpeed: boolean,
): void {
    runtime.dynamics = {
        ...runtime.dynamics,
        desiredSpeed,
        normalDesiredSpeed: shouldUpdateNormalSpeed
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

export function createVehicleRuntime(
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
            laneChange: null,
            waitingLaneGeometry: null,
            overtaking: null,
            overtakingRetrySeconds: 0,
            discretionaryLaneChangeCooldownSeconds: 0,
            mandatoryTurnIntent: null,
            isAutomaticMandatoryTurnIntent: false,
            autonomousIntentRouteStepIndex: -1,
            mandatoryTurnRetrySeconds: 0,
            avoidedConnectionIds: new Set(),
            completedStopConnectionId: null,
            currentVehicle: unavailableVehicle,
            dynamics,
            gratitudeHazardFlashElapsedSeconds: null,
            headlightFlashElapsedSeconds: null,
            isGratitudePending: false,
            departureHoldSeconds: 0,
            reactionDelayRemainingSeconds: 0,
            previousVehicle: unavailableVehicle,
            route: null,
            routePaths: Object.freeze([]),
            routeStepIndex: 0,
            speedBeforeUserPause: null,
            standstillSeconds: 0,
        };
    }

    const initialLocation: VehiclePathLocation = findInitialPathLocation(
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
        laneChange: null,
        waitingLaneGeometry: null,
        overtaking: null,
        overtakingRetrySeconds: 0,
        discretionaryLaneChangeCooldownSeconds: 0,
        mandatoryTurnIntent: null,
        isAutomaticMandatoryTurnIntent: false,
        autonomousIntentRouteStepIndex: -1,
        mandatoryTurnRetrySeconds: 0,
        avoidedConnectionIds: new Set(),
        completedStopConnectionId: null,
        currentVehicle: initialVehicle,
        dynamics,
        gratitudeHazardFlashElapsedSeconds: null,
        headlightFlashElapsedSeconds: null,
        isGratitudePending: false,
        departureHoldSeconds: 0,
        reactionDelayRemainingSeconds: 0,
        previousVehicle: initialVehicle,
        route,
        routePaths,
        routeStepIndex: initialLocation.pathIndex,
        speedBeforeUserPause: null,
        standstillSeconds: 0,
    };
}

/**
 * Creates an immutable vehicle state for a route that cannot be used.
 */
export function createUnavailableVehicle(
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

/**
 * Clamps a spawn speed to the vehicle's desired speed range.
 */
export function clampInitialSpeed(
    initialSpeed: number,
    desiredSpeed: number,
): number {
    return Math.max(0, Math.min(initialSpeed, desiredSpeed));
}

export interface VehiclePathLocation {
    readonly pathIndex: number;
    readonly progress: number;
}

export function findInitialPathLocation(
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

export function isActiveVehicle(runtime: VehicleRuntime): boolean {
    return (
        runtime.currentVehicle.movementState === 'running' ||
        runtime.currentVehicle.movementState === 'paused'
    );
}

export function isVehicleRouteShared(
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

export function getVehicleRouteDistance(runtime: VehicleRuntime): number {
    let routeDistance: number = runtime.currentVehicle.progress;

    for (let index: number = 0; index < runtime.routeStepIndex; index += 1) {
        routeDistance += runtime.routePaths[index].metrics.length;
    }

    return routeDistance;
}
