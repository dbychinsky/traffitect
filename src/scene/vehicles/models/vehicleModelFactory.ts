import { Group, type Camera } from 'three';
import {
    createVehicleBodyInstances,
    drawVehicleBodies,
    type DrawnVehicle,
    type VehicleAppearance,
    type VehicleBodyInstances,
} from '#/scene/vehicles/models/vehicleBodyInstances';
import { VEHICLE_BODY_STYLES } from '#/scene/vehicles/models/vehicleBodyStyles';
import {
    getVehicleLampState,
    VEHICLE_LAMPS_OFF,
    type VehicleLampState,
} from '#/scene/vehicles/models/vehicleSignalLamps';
import { vehiclePaintColors } from '#/shared/theme/colors';
import type { VehicleSignalState } from '#/traffic/vehicles/signals/vehicleSignals';
import {
    DEFAULT_VEHICLE_TYPE_ID,
    type VehicleTypeId,
} from '#/traffic/vehicles/vehicleTypes';

/**
 * Contains the reusable position and look of one pooled vehicle.
 *
 * The body and the lamps are instances in `VehicleModelPool.bodies`.
 */
export interface VehicleModelSlot extends DrawnVehicle {
    /** Look of the shown vehicle. */
    appearance: VehicleAppearance;
    /** Places the vehicle. A hidden group belongs to an unused slot. */
    readonly group: Group;
    lampState: VehicleLampState;
    vehicleId: string;
}

/**
 * Contains everything that the vehicle renderer draws.
 */
export interface VehicleModelPool {
    readonly bodies: VehicleBodyInstances;
    /** Contains all batches. Add it to the scene once. */
    readonly group: Group;
    readonly slots: readonly VehicleModelSlot[];
}

/**
 * Creates a static pool of reusable vehicle models.
 */
export function createVehicleModelPool(slotCount: number): VehicleModelPool {
    const slots: readonly VehicleModelSlot[] = Array.from(
        { length: Math.max(slotCount, 0) },
        createVehicleModelSlot,
    );
    const bodies: VehicleBodyInstances = createVehicleBodyInstances(
        slots.length,
    );
    const group: Group = new Group();
    group.name = 'vehicle-models';
    group.add(bodies.group);

    return Object.freeze({ bodies, group, slots: Object.freeze(slots) });
}

/**
 * Shows one registered vehicle type in a pooled model slot.
 *
 * The body style and the paint follow from the vehicle id. A vehicle therefore
 * keeps its appearance when it moves to another slot.
 */
export function setVehicleModelType(
    slot: VehicleModelSlot,
    vehicleTypeId: VehicleTypeId,
    vehicleId: string = '',
): void {
    slot.appearance = getVehicleAppearance(vehicleTypeId, vehicleId);
    if (slot.vehicleId !== vehicleId) {
        // The detail of another vehicle says nothing about this one.
        slot.detailLevel = null;
        slot.vehicleId = vehicleId;
    }
    slot.group.visible = true;
}

/** Returns the look that belongs to a vehicle id. */
export function getVehicleAppearance(
    vehicleTypeId: VehicleTypeId,
    vehicleId: string,
): VehicleAppearance {
    const paintCount: number = vehiclePaintColors.length;
    const bodyIndex: number = getVehicleBodyIndex(
        vehicleId,
        VEHICLE_BODY_STYLES[vehicleTypeId].length * paintCount,
    );

    return {
        paintIndex: bodyIndex % paintCount,
        styleIndex: Math.floor(bodyIndex / paintCount),
        vehicleTypeId,
    };
}

/**
 * Returns a stable body number for a vehicle id.
 */
export function getVehicleBodyIndex(
    vehicleId: string,
    bodyCount: number,
): number {
    let hash: number = 0x811c9dc5;
    for (let index: number = 0; index < vehicleId.length; index += 1) {
        hash = Math.imul(hash ^ vehicleId.charCodeAt(index), 0x01000193);
    }

    return ((hash ^ (hash >>> 15)) >>> 0) % bodyCount;
}

/**
 * Hides a pooled model slot without removing its reusable resources.
 */
export function hideVehicleModel(slot: VehicleModelSlot): void {
    slot.group.visible = false;
    slot.lampState = VEHICLE_LAMPS_OFF;
}

/**
 * Switches the lamps of the shown vehicle of a slot.
 */
export function setVehicleModelSignals(
    slot: VehicleModelSlot,
    signals: VehicleSignalState,
    timeSeconds: number,
): void {
    slot.lampState = getVehicleLampState(signals, timeSeconds);
}

/**
 * Draws the bodies of all shown slots at their current positions.
 *
 * Call it once per frame, after the slots have been updated.
 */
export function drawVehicleModels(
    { bodies, slots }: VehicleModelPool,
    camera: Camera,
    viewportHeight: number,
): void {
    drawVehicleBodies(
        bodies,
        slots.filter(({ group }) => group.visible),
        camera,
        viewportHeight,
    );
}

function createVehicleModelSlot(): VehicleModelSlot {
    const group: Group = new Group();
    group.name = 'vehicle-model-slot';
    group.visible = false;

    return {
        appearance: getVehicleAppearance(DEFAULT_VEHICLE_TYPE_ID, ''),
        detailLevel: null,
        group,
        lampState: VEHICLE_LAMPS_OFF,
        vehicleId: '',
    };
}
