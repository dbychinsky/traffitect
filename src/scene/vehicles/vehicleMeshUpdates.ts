import {
    hideVehicleModel,
    setVehicleModelSignals,
    setVehicleModelType,
    type VehicleModelSlot,
} from '#/scene/vehicles/models/vehicleModelFactory';
import type { ServiceCarModel } from '#/scene/vehicles/models/serviceCarModel';
import {
    applyVehicleSignalLamps,
    turnVehicleSignalLampsOff,
} from '#/scene/vehicles/models/vehicleSignalLamps';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';
import {
    SIGNALS_OFF,
    type VehicleSignalState,
} from '#/traffic/vehicles/signals/vehicleSignals';

const VEHICLE_ELEVATION: number = 0.16;

/**
 * Places the pooled vehicle models on the latest vehicle snapshots and hides
 * unused slots.
 *
 * Road service vehicles have their own model and take no slot.
 */
export function updateVehicleMeshes(
    slots: readonly VehicleModelSlot[],
    vehicles: readonly Vehicle[],
    signals: ReadonlyMap<string, VehicleSignalState>,
    timeSeconds: number,
): void {
    let vehicleIndex: number = 0;
    for (const slot of slots) {
        while (vehicles[vehicleIndex]?.vehicleTypeId === 'service-car') {
            vehicleIndex += 1;
        }
        updateVehicleMesh(
            slot,
            vehicles[vehicleIndex] ?? null,
            signals,
            timeSeconds,
        );
        vehicleIndex += 1;
    }
}

/**
 * Places the model of the dispatched service car, or hides it.
 */
export function updateServiceCarMesh(
    { group, lamps }: ServiceCarModel,
    vehicle: Vehicle | null,
    signals: ReadonlyMap<string, VehicleSignalState>,
    getElevation: (vehicle: Vehicle) => number,
    timeSeconds: number,
): void {
    if (vehicle === null || vehicle.position === null) {
        group.visible = false;
        turnVehicleSignalLampsOff(lamps);
        return;
    }

    group.visible = true;
    group.position.set(
        vehicle.position.x,
        getElevation(vehicle),
        vehicle.position.z,
    );
    group.rotation.y = -vehicle.headingRadians;
    applyVehicleSignalLamps(
        lamps,
        signals.get(vehicle.id) ?? SIGNALS_OFF,
        timeSeconds,
    );
}

function updateVehicleMesh(
    slot: VehicleModelSlot,
    vehicle: Vehicle | null,
    signals: ReadonlyMap<string, VehicleSignalState>,
    timeSeconds: number,
): void {
    if (
        vehicle === null ||
        vehicle.position === null ||
        vehicle.vehicleTypeId === 'service-car' ||
        vehicle.movementState === 'unavailable'
    ) {
        hideVehicleModel(slot);
        return;
    }

    setVehicleModelType(slot, vehicle.vehicleTypeId);
    slot.group.position.set(
        vehicle.position.x,
        VEHICLE_ELEVATION,
        vehicle.position.z,
    );
    slot.group.rotation.y = -vehicle.headingRadians;
    setVehicleModelSignals(
        slot,
        vehicle.vehicleTypeId,
        signals.get(vehicle.id) ?? SIGNALS_OFF,
        timeSeconds,
    );
}
