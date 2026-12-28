import type { Camera } from 'three';
import {
    drawVehicleModels,
    hideVehicleModel,
    setVehicleModelSignals,
    setVehicleModelType,
    type VehicleModelPool,
    type VehicleModelSlot,
} from '#/scene/vehicles/models/vehicleModelFactory';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';
import {
    SIGNALS_OFF,
    type VehicleSignalState,
} from '#/traffic/vehicles/signals/vehicleSignals';

const VEHICLE_ELEVATION: number = 0.16;

/**
 * Places the pooled vehicle models on the latest vehicle snapshots and hides
 * unused slots. The height of the viewport in pixels selects the detail.
 */
export function updateVehicleMeshes(
    pool: VehicleModelPool,
    vehicles: readonly Vehicle[],
    signals: ReadonlyMap<string, VehicleSignalState>,
    timeSeconds: number,
    camera: Camera,
    viewportHeight: number,
): void {
    const { slots } = pool;
    for (let index: number = 0; index < slots.length; index += 1) {
        updateVehicleMesh(
            slots[index],
            vehicles[index] ?? null,
            signals,
            timeSeconds,
        );
    }
    drawVehicleModels(pool, camera, viewportHeight);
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
        vehicle.movementState === 'unavailable'
    ) {
        hideVehicleModel(slot);
        return;
    }

    setVehicleModelType(slot, vehicle.vehicleTypeId, vehicle.id);
    slot.group.position.set(
        vehicle.position.x,
        VEHICLE_ELEVATION,
        vehicle.position.z,
    );
    slot.group.rotation.y = -vehicle.headingRadians;
    setVehicleModelSignals(
        slot,
        signals.get(vehicle.id) ?? SIGNALS_OFF,
        timeSeconds,
    );
}
