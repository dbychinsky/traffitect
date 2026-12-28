import type { VehicleRoutePath } from '#/traffic/vehicles/routePaths';
import {
    checkReceivingLane,
    getApproachingTargetLaneId,
    type GetWaitingDistance,
    type ReceivingLaneCheck,
} from '#/traffic/vehicles/vehicleJunctionProgress';
import type { VehicleId } from '#/traffic/vehicles/vehicleModel';
import { getAbsoluteLaneProgress } from '#/traffic/vehicles/vehicleRouteProgress';
import { STANDSTILL_SPEED } from '#/traffic/vehicles/vehicleSimulationConstants';
import type { VehicleRuntime } from '#/traffic/vehicles/vehicleSimulationRuntime';

/**
 * Returns the first vehicle of every occupied lane.
 */
export function findLaneLeaders(
    vehicles: Iterable<VehicleRuntime>,
): ReadonlyMap<string, VehicleRuntime> {
    const leadersByLane: Map<string, VehicleRuntime> = new Map();

    for (const runtime of vehicles) {
        const step: VehicleRoutePath['step'] | undefined =
            runtime.routePaths[runtime.routeStepIndex]?.step;
        if (step?.kind !== 'lane') {
            continue;
        }

        const leader: VehicleRuntime | undefined = leadersByLane.get(step.id);
        if (
            leader === undefined ||
            getAbsoluteLaneProgress(runtime) > getAbsoluteLaneProgress(leader)
        ) {
            leadersByLane.set(step.id, runtime);
        }
    }

    return leadersByLane;
}

/**
 * Finds the vehicles that have to move together to release a ring of full
 * lanes.
 *
 * In such a ring the first vehicle of every lane waits for room on the next
 * lane, so no vehicle could ever move again. When the first vehicles enter
 * their junctions at the same time, every queue moves up and makes the room
 * that the vehicle behind it needs.
 *
 * A vehicle is left out while another one stands in a junction on its way to
 * the same lane, because the place there is already taken.
 */
export function findLaneRingLeaders(
    vehicles: ReadonlyMap<VehicleId, VehicleRuntime>,
    getWaitingDistance: GetWaitingDistance,
): readonly VehicleRuntime[] {
    const leadersByLane: ReadonlyMap<string, VehicleRuntime> = findLaneLeaders(
        vehicles.values(),
    );
    const reservedLaneIds: Set<string> = new Set();

    for (const runtime of vehicles.values()) {
        const receivingLaneId: string | undefined =
            runtime.routePaths[runtime.routeStepIndex + 1]?.step.id;
        if (
            runtime.currentVehicle.path?.kind === 'connection' &&
            receivingLaneId !== undefined
        ) {
            reservedLaneIds.add(receivingLaneId);
        }
    }

    const nextLaneByLane: Map<string, string> = new Map();

    for (const [laneId, leader] of leadersByLane) {
        const receivingLaneId: string | null =
            getApproachingTargetLaneId(leader);
        if (receivingLaneId === null || !isStanding(leader)) {
            continue;
        }

        const check: ReceivingLaneCheck = checkReceivingLane(
            leader,
            receivingLaneId,
            vehicles,
            getWaitingDistance,
        );
        if (
            !check.hasCapacity &&
            (check.blocker === null || isStanding(check.blocker))
        ) {
            nextLaneByLane.set(laneId, receivingLaneId);
        }
    }

    return [...leadersByLane]
        .filter(([laneId]) => isLaneInRing(laneId, nextLaneByLane))
        .filter(
            ([laneId]) =>
                !reservedLaneIds.has(nextLaneByLane.get(laneId) ?? laneId),
        )
        .map(([, leader]) => leader);
}

/**
 * Returns whether following the waiting vehicles leads back to the same lane.
 */
function isLaneInRing(
    laneId: string,
    nextLaneByLane: ReadonlyMap<string, string>,
): boolean {
    const visitedLaneIds: Set<string> = new Set();
    let nextLaneId: string | undefined = nextLaneByLane.get(laneId);

    while (nextLaneId !== undefined && !visitedLaneIds.has(nextLaneId)) {
        if (nextLaneId === laneId) {
            return true;
        }
        visitedLaneIds.add(nextLaneId);
        nextLaneId = nextLaneByLane.get(nextLaneId);
    }

    return false;
}

function isStanding(runtime: VehicleRuntime): boolean {
    return (
        runtime.currentVehicle.movementState === 'running' &&
        runtime.currentVehicle.speed <= STANDSTILL_SPEED
    );
}
