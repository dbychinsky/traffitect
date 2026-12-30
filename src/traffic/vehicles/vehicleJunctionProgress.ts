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
    getRequiredVehicleStopClearance,
} from '#/traffic/vehicles/vehicleMotionPlanning';

/** A tail that stands this long in a junction exit claims it no longer. */
const STANDING_TAIL_SECONDS: number = 12;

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
        isTailInJunctionExit(vehicle) &&
        // A queue that stays for long would keep the others waiting for good,
        // although they can pass its tail.
        runtime.standstillSeconds < STANDING_TAIL_SECONDS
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
 * Reports whether a receiving lane can accept a vehicle and who prevents it.
 */
export interface ReceivingLaneCheck {
    /**
     * Vehicle that occupies the entry of the receiving lane or of a short lane
     * behind it. It is null when there is room or when no vehicle is to blame.
     */
    readonly blocker: VehicleRuntime | null;
    readonly hasCapacity: boolean;
}

/**
 * Returns how far before the lane end a vehicle waits for a connection, or null
 * when the connection needs no admission and the vehicle can queue on it.
 */
export type GetWaitingDistance = (connectionId: string) => number | null;

const getDefaultWaitingDistance: GetWaitingDistance = () =>
    JUNCTION_STOP_LINE_DISTANCE;
const HAS_CAPACITY: ReceivingLaneCheck = { blocker: null, hasCapacity: true };
const MAXIMUM_SHORT_LANE_LOOKAHEAD: number = 3;
/**
 * A receiving lane shorter than this many vehicle lengths with gaps is too
 * short to hold a queue, so the lane behind it must have room as well.
 * One vehicle fits, plus some spare distance.
 */
const SHORT_LANE_QUEUE_VEHICLES: number = 1.2;

/**
 * Checks whether a receiving lane can accept the approaching vehicle body.
 *
 * A lane that cannot hold a queue of vehicles lets the vehicle spill into the
 * next junction. The vehicle then needs room in the lane behind it as well, so
 * a ring of short lanes cannot fill up with vehicles that wait for each other.
 */
export function hasReceivingLaneCapacity(
    approachingRuntime: VehicleRuntime,
    targetLaneId: string,
    vehicles: ReadonlyMap<VehicleId, VehicleRuntime>,
): boolean {
    return checkReceivingLane(approachingRuntime, targetLaneId, vehicles)
        .hasCapacity;
}

/**
 * Checks receiving capacity and returns the vehicle that blocks entry.
 */
export function checkReceivingLane(
    approachingRuntime: VehicleRuntime,
    targetLaneId: string,
    vehicles: ReadonlyMap<VehicleId, VehicleRuntime>,
    getWaitingDistance: GetWaitingDistance = getDefaultWaitingDistance,
    laneOffset: number = 2,
    lookahead: number = 0,
): ReceivingLaneCheck {
    const targetPath: VehicleRoutePath | undefined =
        approachingRuntime.routePaths[
            approachingRuntime.routeStepIndex + laneOffset
        ];

    if (targetPath === undefined || targetPath.step.kind !== 'lane') {
        return { blocker: null, hasCapacity: false };
    }

    const approachingVehicle: Vehicle = approachingRuntime.currentVehicle;
    const approachingConnectionId: string | null = getConnectionIdBefore(
        approachingRuntime,
        laneOffset,
    );
    const followingGap: number = getPreferredFollowingGap(approachingVehicle);
    const minimumEntryClearance: number =
        approachingVehicle.length / 2 + followingGap;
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
            candidateRuntime.currentVehicle.path?.kind === 'connection' &&
            candidateRuntime.currentVehicle.speed > DISTANCE_EPSILON
        ) {
            continue;
        }

        if (
            candidateMovementConnectionId !== null &&
            candidateRuntime.currentVehicle.path?.kind === 'connection'
        ) {
            return { blocker: candidateRuntime, hasCapacity: false };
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

    if (
        nearestLaneVehicle !== null &&
        nearestLaneProgress <
            Math.max(
                minimumEntryClearance,
                getRequiredVehicleCenterDistance(
                    approachingVehicle,
                    nearestLaneVehicle.currentVehicle,
                ),
            )
    ) {
        return { blocker: nearestLaneVehicle, hasCapacity: false };
    }

    const tailBlocker: VehicleRuntime | null = findTailClearanceBlocker(
        approachingVehicle,
        targetPath,
        vehicles,
        getWaitingDistance,
    );

    if (tailBlocker !== null) {
        return { blocker: tailBlocker, hasCapacity: false };
    }

    return checkLaneBehindShortLane(
        approachingRuntime,
        vehicles,
        getWaitingDistance,
        targetPath,
        laneOffset,
        lookahead,
        SHORT_LANE_QUEUE_VEHICLES * (approachingVehicle.length + followingGap),
    );
}

/**
 * Finds the vehicle that would keep the approaching vehicle's tail in the
 * junction once the queue on the receiving lane has closed up.
 *
 * A moving vehicle ahead does not prove that there is room, because it may stop
 * at the end of a short lane. A tail left in the junction blocks crossing
 * movements, and two such tails on opposite lanes can block each other forever.
 */
function findTailClearanceBlocker(
    approachingVehicle: Vehicle,
    targetPath: VehicleRoutePath,
    vehicles: ReadonlyMap<VehicleId, VehicleRuntime>,
    getWaitingDistance: GetWaitingDistance,
): VehicleRuntime | null {
    const laneId: string = targetPath.step.id;
    const queue: { position: number; runtime: VehicleRuntime }[] = [];

    for (const runtime of vehicles.values()) {
        const vehicle: Vehicle = runtime.currentVehicle;

        if (vehicle.id === approachingVehicle.id) {
            continue;
        }

        if (vehicle.path?.kind === 'lane' && vehicle.path.id === laneId) {
            queue.push({ position: getAbsoluteLaneProgress(runtime), runtime });
        } else if (
            vehicle.path?.kind === 'connection' &&
            runtime.routePaths[runtime.routeStepIndex + 1]?.step.id === laneId
        ) {
            const connectionLength: number =
                runtime.routePaths[runtime.routeStepIndex].metrics.length;
            queue.push({
                position: vehicle.progress - connectionLength,
                runtime,
            });
        }
    }

    queue.sort((first, second) => second.position - first.position);

    let last: VehicleRuntime | null = null;
    let lastRestPosition: number = Number.POSITIVE_INFINITY;

    for (const { position, runtime } of queue) {
        const restPosition: number = Math.min(
            getFreeRestPosition(
                runtime,
                position,
                targetPath,
                getWaitingDistance,
            ),
            last === null
                ? Number.POSITIVE_INFINITY
                : lastRestPosition -
                      getRequiredVehicleCenterDistance(
                          runtime.currentVehicle,
                          last.currentVehicle,
                      ),
        );

        // A vehicle never moves back to make a queue fit.
        lastRestPosition = Math.max(position, restPosition);
        last = runtime;
    }

    return last !== null &&
        lastRestPosition -
            getRequiredVehicleCenterDistance(
                approachingVehicle,
                last.currentVehicle,
            ) <
            approachingVehicle.length * JUNCTION_EXIT_CLEARANCE_FRACTION
        ? last
        : null;
}

/**
 * Returns where a vehicle on or entering a lane comes to rest when no other
 * vehicle is ahead of it, or infinity when it can leave the lane.
 */
function getFreeRestPosition(
    runtime: VehicleRuntime,
    position: number,
    lanePath: VehicleRoutePath,
    getWaitingDistance: GetWaitingDistance,
): number {
    const vehicle: Vehicle = runtime.currentVehicle;

    if (vehicle.movementState !== 'running') {
        return position;
    }

    const laneStepIndex: number =
        runtime.routeStepIndex + (vehicle.path?.kind === 'connection' ? 1 : 0);
    const nextPath: VehicleRoutePath | undefined =
        runtime.routePaths[laneStepIndex + 1];
    const waitingDistance: number | null =
        nextPath?.step.kind === 'connection'
            ? getWaitingDistance(nextPath.step.id)
            : null;

    if (waitingDistance === null) {
        return vehicle.speed <= ONCOMING_MINIMUM_SPEED
            ? position
            : Number.POSITIVE_INFINITY;
    }

    return (
        lanePath.metrics.length -
        waitingDistance -
        getRequiredVehicleStopClearance(vehicle)
    );
}

function checkLaneBehindShortLane(
    approachingRuntime: VehicleRuntime,
    vehicles: ReadonlyMap<VehicleId, VehicleRuntime>,
    getWaitingDistance: GetWaitingDistance,
    targetPath: VehicleRoutePath,
    laneOffset: number,
    lookahead: number,
    queueStorageLength: number,
): ReceivingLaneCheck {
    const nextLanePath: VehicleRoutePath | undefined =
        approachingRuntime.routePaths[
            approachingRuntime.routeStepIndex + laneOffset + 2
        ];

    if (
        targetPath.metrics.length >= queueStorageLength ||
        lookahead >= MAXIMUM_SHORT_LANE_LOOKAHEAD ||
        approachingRuntime.routePaths[
            approachingRuntime.routeStepIndex + laneOffset + 1
        ]?.step.kind !== 'connection' ||
        nextLanePath?.step.kind !== 'lane'
    ) {
        return HAS_CAPACITY;
    }

    return checkReceivingLane(
        approachingRuntime,
        nextLanePath.step.id,
        vehicles,
        getWaitingDistance,
        laneOffset + 2,
        lookahead + 1,
    );
}

function getConnectionIdBefore(
    runtime: VehicleRuntime,
    laneOffset: number,
): string | null {
    const connectionPath: VehicleRoutePath | undefined =
        runtime.routePaths[runtime.routeStepIndex + laneOffset - 1];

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
