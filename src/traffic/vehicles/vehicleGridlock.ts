import type { VehicleId } from '#/traffic/vehicles/vehicleModel';
import {
    checkReceivingLane,
    getApproachingTargetLaneId,
} from '#/traffic/vehicles/vehicleJunctionProgress';
import { findLeader } from '#/traffic/vehicles/vehicleStepPlanning';
import type { VehicleRuntime } from '#/traffic/vehicles/vehicleSimulationRuntime';

/**
 * Tells whether the first vehicle waits for the second one because of junction
 * right of way.
 */
export type YieldRelation = (
    vehicle: VehicleRuntime,
    other: VehicleRuntime,
) => boolean;

/**
 * Finds the vehicle to remove so that a closed ring of waiting vehicles can
 * move again.
 *
 * Every vehicle that stood still for at least `minimumStandstillSeconds` waits
 * for its leader, for room in its receiving lane, or for a vehicle with right
 * of way. When the waits form a
 * cycle, no vehicle can move without outside help. The vehicle that waited
 * longest in the first cycle found is returned, with the lowest ID as a
 * tie-breaker, so the result is deterministic.
 */
export function findGridlockVictim(
    vehicles: ReadonlyMap<VehicleId, VehicleRuntime>,
    minimumStandstillSeconds: number,
    yieldsTo: YieldRelation,
): VehicleId | null {
    const stalledRuntimes: readonly VehicleRuntime[] = [...vehicles.values()]
        .filter(
            (runtime) =>
                runtime.currentVehicle.movementState === 'running' &&
                runtime.standstillSeconds >= minimumStandstillSeconds,
        )
        .sort((first, second) =>
            first.currentVehicle.id.localeCompare(second.currentVehicle.id),
        );

    if (stalledRuntimes.length < 2) {
        return null;
    }

    const stalledById: ReadonlyMap<VehicleId, VehicleRuntime> = new Map(
        stalledRuntimes.map((runtime) => [runtime.currentVehicle.id, runtime]),
    );
    const waitsFor: ReadonlyMap<VehicleId, readonly VehicleId[]> = new Map(
        stalledRuntimes.map((runtime) => [
            runtime.currentVehicle.id,
            findBlockingVehicleIds(
                runtime,
                vehicles,
                stalledRuntimes,
                yieldsTo,
            ),
        ]),
    );
    const cycle: readonly VehicleId[] | null = findFirstCycle(
        stalledRuntimes.map((runtime) => runtime.currentVehicle.id),
        waitsFor,
    );

    if (cycle === null) {
        return null;
    }

    return [...cycle].sort((first, second) => {
        const standstillDifference: number =
            (stalledById.get(second)?.standstillSeconds ?? 0) -
            (stalledById.get(first)?.standstillSeconds ?? 0);

        return standstillDifference !== 0
            ? standstillDifference
            : first.localeCompare(second);
    })[0];
}

function findBlockingVehicleIds(
    runtime: VehicleRuntime,
    vehicles: ReadonlyMap<VehicleId, VehicleRuntime>,
    stalledRuntimes: readonly VehicleRuntime[],
    yieldsTo: YieldRelation,
): readonly VehicleId[] {
    const stalledIds: ReadonlySet<VehicleId> = new Set(
        stalledRuntimes.map((candidate) => candidate.currentVehicle.id),
    );
    const blockingIds: Set<VehicleId> = new Set();
    const leader = findLeader(runtime, vehicles);
    const targetLaneId: string | null = getApproachingTargetLaneId(runtime);
    const blocker: VehicleRuntime | null =
        targetLaneId === null
            ? null
            : checkReceivingLane(runtime, targetLaneId, vehicles).blocker;

    for (const candidate of [leader?.runtime ?? null, blocker]) {
        if (candidate !== null && stalledIds.has(candidate.currentVehicle.id)) {
            blockingIds.add(candidate.currentVehicle.id);
        }
    }

    for (const other of stalledRuntimes) {
        if (
            other.currentVehicle.id !== runtime.currentVehicle.id &&
            yieldsTo(runtime, other)
        ) {
            blockingIds.add(other.currentVehicle.id);
        }
    }

    return [...blockingIds].sort();
}

function findFirstCycle(
    vehicleIds: readonly VehicleId[],
    waitsFor: ReadonlyMap<VehicleId, readonly VehicleId[]>,
): readonly VehicleId[] | null {
    const finished: Set<VehicleId> = new Set();
    const path: VehicleId[] = [];

    function visit(vehicleId: VehicleId): readonly VehicleId[] | null {
        const pathIndex: number = path.indexOf(vehicleId);

        if (pathIndex >= 0) {
            return path.slice(pathIndex);
        }

        if (finished.has(vehicleId)) {
            return null;
        }

        path.push(vehicleId);

        for (const blockerId of waitsFor.get(vehicleId) ?? []) {
            const cycle: readonly VehicleId[] | null = visit(blockerId);

            if (cycle !== null) {
                return cycle;
            }
        }

        path.pop();
        finished.add(vehicleId);

        return null;
    }

    for (const vehicleId of vehicleIds) {
        const cycle: readonly VehicleId[] | null = visit(vehicleId);

        if (cycle !== null) {
            return cycle;
        }
    }

    return null;
}
