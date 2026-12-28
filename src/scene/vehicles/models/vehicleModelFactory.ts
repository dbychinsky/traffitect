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
    addVehicleSignalLamps,
    applyVehicleSignalLamps,
    createVehicleSignalLampGeometries,
    createVehicleSignalLampMaterials,
    setVehicleSignalLampGeometries,
    turnVehicleSignalLampsOff,
    type VehicleSignalLampGeometries,
    type VehicleSignalLampMaterials,
    type VehicleSignalLamps,
} from '#/scene/vehicles/models/vehicleSignalLamps';
import { vehiclePaintColors } from '#/shared/theme/colors';
import type { VehicleSignalState } from '#/traffic/vehicles/signals/vehicleSignals';
import {
    DEFAULT_VEHICLE_TYPE_ID,
    getVehicleTypeDefinition,
    type VehicleTypeId,
} from '#/traffic/vehicles/vehicleTypes';

type VehicleLampGeometries = Readonly<
    Record<VehicleTypeId, readonly VehicleSignalLampGeometries[]>
>;

/**
 * Contains the reusable position, look, and lamps of one pooled vehicle.
 *
 * The body itself is an instance in `VehicleModelPool.bodies`.
 */
export interface VehicleModelSlot {
    /** Look of the shown vehicle. */
    appearance: VehicleAppearance;
    /** Places the vehicle and contains its lamps. */
    readonly group: Group;
    /** Signal lamps of each type in every body style, shared by all slots. */
    readonly lampGeometries: VehicleLampGeometries;
    /** Switchable turn signal, brake, and headlight lamps. */
    readonly lamps: VehicleSignalLamps;
}

/**
 * Contains everything that the vehicle renderer draws.
 */
export interface VehicleModelPool {
    readonly bodies: VehicleBodyInstances;
    /** Contains the bodies and all slots. Add it to the scene once. */
    readonly group: Group;
    readonly slots: readonly VehicleModelSlot[];
}

/**
 * Creates a static pool of reusable vehicle models.
 */
export function createVehicleModelPool(slotCount: number): VehicleModelPool {
    const lampMaterials: VehicleSignalLampMaterials =
        createVehicleSignalLampMaterials();
    const lampGeometries: VehicleLampGeometries = {
        hatchback: createLampGeometries('hatchback'),
        sedan: createLampGeometries('sedan'),
    };
    const slots: readonly VehicleModelSlot[] = Array.from(
        { length: Math.max(slotCount, 0) },
        () => createVehicleModelSlot(lampMaterials, lampGeometries),
    );
    const bodies: VehicleBodyInstances = createVehicleBodyInstances(
        slots.length,
    );
    const group: Group = new Group();
    group.name = 'vehicle-models';
    group.add(bodies.group, ...slots.map((slot) => slot.group));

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
    const appearance: VehicleAppearance = getVehicleAppearance(
        vehicleTypeId,
        vehicleId,
    );
    setVehicleSignalLampGeometries(
        slot.lamps,
        slot.lampGeometries[vehicleTypeId][appearance.styleIndex],
    );
    slot.appearance = appearance;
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
    turnVehicleSignalLampsOff(slot.lamps);
}

/**
 * Switches the lamps of the shown vehicle of a slot.
 */
export function setVehicleModelSignals(
    slot: VehicleModelSlot,
    signals: VehicleSignalState,
    timeSeconds: number,
): void {
    applyVehicleSignalLamps(slot.lamps, signals, timeSeconds);
}

/**
 * Draws the bodies of all shown slots at their current positions.
 *
 * Call it once per frame, after the slots have been updated.
 */
export function drawVehicleModels(
    { bodies, slots }: VehicleModelPool,
    camera: Camera,
): void {
    const shownVehicles: DrawnVehicle[] = [];
    for (const { appearance, group } of slots) {
        if (group.visible) shownVehicles.push({ appearance, model: group });
    }
    drawVehicleBodies(bodies, shownVehicles, camera);
}

function createVehicleModelSlot(
    lampMaterials: VehicleSignalLampMaterials,
    lampGeometries: VehicleLampGeometries,
): VehicleModelSlot {
    const group: Group = new Group();

    group.name = 'vehicle-model-slot';
    group.visible = false;

    return {
        appearance: getVehicleAppearance(DEFAULT_VEHICLE_TYPE_ID, ''),
        group,
        lampGeometries,
        lamps: addVehicleSignalLamps(
            group,
            lampMaterials,
            lampGeometries[DEFAULT_VEHICLE_TYPE_ID][0],
        ),
    };
}

function createLampGeometries(
    vehicleTypeId: VehicleTypeId,
): readonly VehicleSignalLampGeometries[] {
    return VEHICLE_BODY_STYLES[vehicleTypeId].map((style) =>
        createVehicleSignalLampGeometries(
            style,
            getVehicleTypeDefinition(vehicleTypeId),
        ),
    );
}
