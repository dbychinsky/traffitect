import {
    Group,
    Mesh,
    type BufferGeometry,
    type Intersection,
    type Raycaster,
} from 'three';
import { miniatureMaterial } from '#/scene/models/modelParts';
import { createVehicleBodyGeometries } from '#/scene/vehicles/models/vehicleBodyGeometry';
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
import type { VehicleSignalState } from '#/traffic/vehicles/signals/vehicleSignals';
import {
    getVehicleTypeDefinition,
    type VehicleTypeId,
} from '#/traffic/vehicles/vehicleTypes';

type VehicleBodyGeometries = Readonly<
    Record<VehicleTypeId, readonly BufferGeometry[]>
>;
type VehicleLampGeometries = Readonly<
    Record<VehicleTypeId, readonly VehicleSignalLampGeometries[]>
>;

/**
 * Contains the two reusable model groups assigned to one pooled vehicle slot.
 */
export interface VehicleModelSlot {
    readonly bodies: Readonly<Record<VehicleTypeId, Mesh>>;
    /** Bodies of each type: all paints of a style, then the next style. */
    readonly bodyGeometries: VehicleBodyGeometries;
    readonly group: Group;
    readonly hatchback: Group;
    /** Signal lamps of each type in every body style, shared by all slots. */
    readonly lampGeometries: VehicleLampGeometries;
    /**
     * Switchable turn signal and brake lamps of each model.
     */
    readonly lamps: Readonly<Record<VehicleTypeId, VehicleSignalLamps>>;
    readonly sedan: Group;
}

/**
 * Contains all static model groups used by the vehicle renderer.
 */
export interface VehicleModelPool {
    readonly slots: readonly VehicleModelSlot[];
}

/**
 * Creates a static pool of reusable hatchback and sedan model groups.
 */
export function createVehicleModelPool(slotCount: number): VehicleModelPool {
    const lampMaterials: VehicleSignalLampMaterials =
        createVehicleSignalLampMaterials();
    const bodyGeometries: VehicleBodyGeometries = {
        hatchback: createVehicleBodyGeometries(
            getVehicleTypeDefinition('hatchback'),
        ),
        sedan: createVehicleBodyGeometries(getVehicleTypeDefinition('sedan')),
    };
    const lampGeometries: VehicleLampGeometries = {
        hatchback: createLampGeometries('hatchback'),
        sedan: createLampGeometries('sedan'),
    };
    const slots: readonly VehicleModelSlot[] = Array.from(
        { length: Math.max(slotCount, 0) },
        () =>
            createVehicleModelSlot(
                bodyGeometries,
                lampMaterials,
                lampGeometries,
            ),
    );

    return Object.freeze({ slots: Object.freeze(slots) });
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
    const bodies: readonly BufferGeometry[] =
        slot.bodyGeometries[vehicleTypeId];
    const lamps: readonly VehicleSignalLampGeometries[] =
        slot.lampGeometries[vehicleTypeId];
    const bodyIndex: number = getVehicleBodyIndex(vehicleId, bodies.length);
    const styleIndex: number = Math.floor(
        (bodyIndex * lamps.length) / bodies.length,
    );

    slot.bodies[vehicleTypeId].geometry = bodies[bodyIndex];
    setVehicleSignalLampGeometries(
        slot.lamps[vehicleTypeId],
        lamps[styleIndex],
    );
    slot.group.visible = true;
    slot.hatchback.visible = vehicleTypeId === 'hatchback';
    slot.sedan.visible = vehicleTypeId === 'sedan';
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
    slot.hatchback.visible = false;
    slot.sedan.visible = false;
    turnVehicleSignalLampsOff(slot.lamps.hatchback);
    turnVehicleSignalLampsOff(slot.lamps.sedan);
}

/**
 * Switches the turn signal and brake lamps of the shown model of a slot.
 */
export function setVehicleModelSignals(
    slot: VehicleModelSlot,
    vehicleTypeId: VehicleTypeId,
    signals: VehicleSignalState,
    timeSeconds: number,
): void {
    applyVehicleSignalLamps(slot.lamps[vehicleTypeId], signals, timeSeconds);
}

function createVehicleModelSlot(
    bodyGeometries: VehicleBodyGeometries,
    lampMaterials: VehicleSignalLampMaterials,
    lampGeometries: VehicleLampGeometries,
): VehicleModelSlot {
    const bodies: Readonly<Record<VehicleTypeId, Mesh>> = {
        hatchback: createBody(bodyGeometries.hatchback[0], 'hatchback-body'),
        sedan: createBody(bodyGeometries.sedan[0], 'sedan-body'),
    };
    const hatchback: Group = createModel(bodies.hatchback, 'hatchback-model');
    const sedan: Group = createModel(bodies.sedan, 'sedan-model');
    const group: Group = new Group();

    group.name = 'vehicle-model-slot';
    group.visible = false;
    group.add(hatchback, sedan);

    const lamps: Readonly<Record<VehicleTypeId, VehicleSignalLamps>> = {
        hatchback: addVehicleSignalLamps(
            hatchback,
            lampMaterials,
            lampGeometries.hatchback[0],
        ),
        sedan: addVehicleSignalLamps(
            sedan,
            lampMaterials,
            lampGeometries.sedan[0],
        ),
    };

    return Object.freeze({
        bodies,
        bodyGeometries,
        group,
        hatchback,
        lampGeometries,
        lamps,
        sedan,
    });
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

function createModel(body: Mesh, name: string): Group {
    const model: Group = new Group();

    model.name = name;
    model.visible = false;
    model.add(body);

    return model;
}

function createBody(geometry: BufferGeometry, name: string): Mesh {
    const mesh: Mesh = new Mesh(geometry, miniatureMaterial);

    mesh.name = name;
    mesh.castShadow = true;
    mesh.raycast = ignoreVehicleRaycast;

    return mesh;
}

function ignoreVehicleRaycast(
    raycaster: Raycaster,
    intersections: Intersection[],
): void {
    void raycaster;
    void intersections;
}
