import type { VehicleId } from '#/traffic/vehicles/vehicleModel';
import type { VehicleLaneChange } from '#/traffic/vehicles/vehicleSimulationRuntime';

/**
 * Provides the runtime fields that determine a reservation.
 */
export interface LaneChangeReservationSource {
    readonly currentVehicle: { readonly id: VehicleId };
    readonly laneChange: Pick<
        VehicleLaneChange,
        'sourceLaneId' | 'targetLaneId' | 'phase'
    > | null;
}

/**
 * Describes the lanes held by one active lane change.
 *
 * This checkpoint reserves both involved lanes in full. It does not reserve a
 * longitudinal gap, so vehicles that are not changing lanes are unaffected.
 */
export interface LaneChangeReservation {
    readonly vehicleId: VehicleId;
    readonly laneIds: readonly [sourceLaneId: string, targetLaneId: string];
    readonly phase: 'signaling' | 'executing';
}

/**
 * Derives the reservations of all active lane changes.
 *
 * A reservation exists exactly as long as its vehicle's maneuver, from an
 * accepted request until cancellation, rejection, completion, route
 * invalidation, removal, or reset. Deriving it from the maneuver keeps a
 * second copy of that lifetime from becoming stale or duplicated.
 * The result is ordered by vehicle ID, independent of insertion order.
 */
export function collectLaneChangeReservations(
    runtimes: Iterable<LaneChangeReservationSource>,
): readonly LaneChangeReservation[] {
    const reservations: LaneChangeReservation[] = [];
    for (const runtime of runtimes) {
        const maneuver = runtime.laneChange;
        if (maneuver === null) {
            continue;
        }
        reservations.push({
            vehicleId: runtime.currentVehicle.id,
            laneIds: [maneuver.sourceLaneId, maneuver.targetLaneId],
            phase: maneuver.phase,
        });
    }
    return reservations.sort((first, second) =>
        first.vehicleId.localeCompare(second.vehicleId),
    );
}

/**
 * Finds a reservation of another vehicle that shares any of the lanes.
 */
export function findLaneChangeReservationConflict(
    reservations: readonly LaneChangeReservation[],
    vehicleId: VehicleId,
    laneIds: readonly string[],
): LaneChangeReservation | null {
    return (
        reservations.find(
            (reservation) =>
                reservation.vehicleId !== vehicleId &&
                reservation.laneIds.some((laneId) => laneIds.includes(laneId)),
        ) ?? null
    );
}
