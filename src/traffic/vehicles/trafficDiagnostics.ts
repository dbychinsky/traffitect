import type {
    TrafficDeadlockGroup,
    TrafficSimulationDiagnostics,
    VehicleBlockingState,
} from '#/traffic/vehicles/vehicleSimulationTypes';
import { type VehicleRuntime } from '#/traffic/vehicles/vehicleSimulationRuntime';
import { type Vehicle, type VehicleId } from '#/traffic/vehicles/vehicleModel';
import {
    checkReceivingLane,
    type GetWaitingDistance,
    getApproachingTargetLaneId,
} from '#/traffic/vehicles/vehicleJunctionProgress';
import {
    type GridlockGroup,
    type VehicleBlockingDependency,
    type VehicleBlockingReason,
} from '#/traffic/vehicles/vehicleGridlock';
import { STANDSTILL_SPEED } from '#/traffic/vehicles/vehicleSimulationConstants';

/**
 * Creates the diagnostics of a simulation without vehicles.
 */
export function createEmptyTrafficDiagnostics(): TrafficSimulationDiagnostics {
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

/**
 * Summarizes moving, waiting, blocked, and deadlocked vehicles.
 */
export function createTrafficDiagnostics(
    vehicles: ReadonlyMap<VehicleId, VehicleRuntime>,
    dependenciesByVehicleId: ReadonlyMap<
        VehicleId,
        readonly VehicleBlockingDependency[]
    >,
    deadlockGroups: readonly TrafficDeadlockGroup[],
    courtesy: TrafficSimulationDiagnostics['courtesy'],
    deadlockRecoveryAttempts: number,
    resolvedDeadlocks: number,
    getWaitingDistance: GetWaitingDistance,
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
            isBlockedByReceivingLane(runtime, vehicles, getWaitingDistance)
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

/**
 * Identifies a deadlock by its ordered members.
 */
export function getDeadlockGroupKey(group: GridlockGroup): string {
    return group.vehicleIds.join('|');
}

/**
 * Records why one vehicle waits for another.
 */
export function addBlockingDependency(
    dependencies: Map<string, VehicleBlockingDependency>,
    blockerId: VehicleId,
    reason: VehicleBlockingReason,
): void {
    dependencies.set(`${blockerId}|${reason}`, { blockerId, reason });
}

function isBlockedByReceivingLane(
    runtime: VehicleRuntime,
    vehicles: ReadonlyMap<VehicleId, VehicleRuntime>,
    getWaitingDistance: GetWaitingDistance,
): boolean {
    const targetLaneId: string | null = getApproachingTargetLaneId(runtime);

    return (
        targetLaneId !== null &&
        !checkReceivingLane(runtime, targetLaneId, vehicles, getWaitingDistance)
            .hasCapacity
    );
}
