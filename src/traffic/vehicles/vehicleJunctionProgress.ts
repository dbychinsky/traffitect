import type { Vehicle, VehicleId } from '#/traffic/vehicles/vehicleModel';
import {
    ONCOMING_MINIMUM_SPEED,
    type JunctionVehicleState,
} from '#/traffic/vehicles/junctionCoordinator';
import { estimateTravelSeconds } from '#/traffic/vehicles/junctionTiming';
import {
    JUNCTION_COORDINATION_APPROACH_DISTANCE,
    JUNCTION_EXIT_CLEARANCE_FRACTION,
    JUNCTION_ONCOMING_HORIZON_SECONDS,
    JUNCTION_STOP_LINE_DISTANCE,
    DISTANCE_EPSILON,
} from '#/traffic/vehicles/vehicleSimulationConstants';
import type { VehicleRuntime } from '#/traffic/vehicles/vehicleSimulationRuntime';
import type { VehicleRoutePath } from '#/traffic/vehicles/routePaths';
import type { TrafficSignType } from '#/roads/trafficSigns';
import { getAbsoluteLaneProgress } from '#/traffic/vehicles/vehicleRouteProgress';
import {
    getPreferredFollowingGap,
    getRequiredVehicleCenterDistance,
} from '#/traffic/vehicles/vehicleMotionPlanning';

/**
 * Creates the coordinator view of one vehicle's current junction state.
 */
export function createJunctionVehicleState(
    runtime: VehicleRuntime,
    approachControl: TrafficSignType | null = null,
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
            approachControl,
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
            approachControl,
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
        return vehicle.speed > ONCOMING_MINIMUM_SPEED &&
            coordinationSeconds <= JUNCTION_ONCOMING_HORIZON_SECONDS
            ? {
                  approachControl,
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
        approachControl,
        approachDistance,
        approachLaneId: currentPath.step.id,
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
        hasCompletedStop:
            runtime.completedStopConnectionId === nextPath.step.id,
        receivingLaneId:
            receivingPath?.step.kind === 'lane'
                ? receivingPath.step.id
                : undefined,
        speed: vehicle.speed,
    };
}

/**
 * Returns the receiving lane for an approaching connection, if present.
 */
export function getApproachingTargetLaneId(
    runtime: VehicleRuntime,
): string | null {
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

/**
 * Checks whether a receiving lane can accept the approaching vehicle body.
 */
export function hasReceivingLaneCapacity(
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

/**
 * Returns whether the tail of a vehicle that just left a connection is still
 * in the junction.
 */
export function isTailInJunctionExit(vehicle: Vehicle): boolean {
    return vehicle.progress < vehicle.length * JUNCTION_EXIT_CLEARANCE_FRACTION;
}
