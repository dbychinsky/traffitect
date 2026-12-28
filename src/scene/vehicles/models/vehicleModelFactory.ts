import {
    BoxGeometry,
    Group,
    Mesh,
    MeshStandardMaterial,
    type BufferGeometry,
    type Intersection,
    type Material,
    type Raycaster,
} from 'three';
import { sceneColors } from '#/shared/theme/colors';
import {
    addVehicleSignalLamps,
    applyVehicleSignalLamps,
    createVehicleSignalLampGeometries,
    createVehicleSignalLampMaterials,
    turnVehicleSignalLampsOff,
    type VehicleSignalLampGeometries,
    type VehicleSignalLampMaterials,
    type VehicleSignalLamps,
} from '#/scene/vehicles/models/vehicleSignalLamps';
import type { VehicleSignalState } from '#/traffic/vehicles/signals/vehicleSignals';
import {
    getVehicleTypeDefinition,
    type PassengerVehicleTypeId,
    type VehicleTypeDefinition,
} from '#/traffic/vehicles/vehicleTypes';

/**
 * Contains the two reusable model groups assigned to one pooled vehicle slot.
 */
export interface VehicleModelSlot {
    readonly group: Group;
    readonly hatchback: Group;
    /**
     * Switchable turn signal and brake lamps of each model.
     */
    readonly lamps: Readonly<
        Record<PassengerVehicleTypeId, VehicleSignalLamps>
    >;
    readonly sedan: Group;
}

/**
 * Contains all static model groups used by the vehicle renderer.
 */
export interface VehicleModelPool {
    readonly slots: readonly VehicleModelSlot[];
}

interface VehicleModelMaterials {
    readonly hatchbackBody: MeshStandardMaterial;
    readonly sedanBody: MeshStandardMaterial;
    readonly cabin: MeshStandardMaterial;
    readonly headlight: MeshStandardMaterial;
    readonly taillight: MeshStandardMaterial;
}

interface VehicleModelGeometries {
    readonly body: BufferGeometry;
    readonly bodyPosition: VehicleModelPosition;
    readonly cabin: BufferGeometry;
    readonly cabinPosition: VehicleModelPosition;
    readonly detail: BufferGeometry;
    readonly hoodPosition: VehicleModelPosition;
    readonly light: BufferGeometry;
    readonly frontLightPosition: VehicleModelPosition;
    readonly rearLightPosition: VehicleModelPosition;
    readonly trunkPosition: VehicleModelPosition;
    readonly window: BufferGeometry;
    readonly windowPosition: VehicleModelPosition;
}

type VehicleModelPosition = readonly [number, number, number];

/**
 * Creates a static pool of reusable hatchback and sedan model groups.
 */
export function createVehicleModelPool(slotCount: number): VehicleModelPool {
    const materials: VehicleModelMaterials = createVehicleModelMaterials();
    const lampMaterials: VehicleSignalLampMaterials =
        createVehicleSignalLampMaterials();
    const hatchbackDefinition: VehicleTypeDefinition =
        getVehicleTypeDefinition('hatchback');
    const sedanDefinition: VehicleTypeDefinition =
        getVehicleTypeDefinition('sedan');
    const hatchbackGeometries: VehicleModelGeometries =
        createHatchbackGeometries(hatchbackDefinition);
    const sedanGeometries: VehicleModelGeometries =
        createSedanGeometries(sedanDefinition);
    const lampGeometries: Readonly<
        Record<PassengerVehicleTypeId, VehicleSignalLampGeometries>
    > = {
        hatchback: createVehicleSignalLampGeometries(hatchbackDefinition),
        sedan: createVehicleSignalLampGeometries(sedanDefinition),
    };
    const slots: readonly VehicleModelSlot[] = Array.from(
        { length: Math.max(slotCount, 0) },
        () =>
            createVehicleModelSlot(
                hatchbackGeometries,
                sedanGeometries,
                materials,
                lampMaterials,
                lampGeometries,
            ),
    );

    return Object.freeze({ slots: Object.freeze(slots) });
}

/**
 * Shows one registered vehicle type in a pooled model slot.
 */
export function setVehicleModelType(
    slot: VehicleModelSlot,
    vehicleTypeId: PassengerVehicleTypeId,
): void {
    slot.group.visible = true;
    slot.hatchback.visible = vehicleTypeId === 'hatchback';
    slot.sedan.visible = vehicleTypeId === 'sedan';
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
    vehicleTypeId: PassengerVehicleTypeId,
    signals: VehicleSignalState,
    timeSeconds: number,
): void {
    applyVehicleSignalLamps(slot.lamps[vehicleTypeId], signals, timeSeconds);
}

function createVehicleModelSlot(
    hatchbackGeometries: VehicleModelGeometries,
    sedanGeometries: VehicleModelGeometries,
    materials: VehicleModelMaterials,
    lampMaterials: VehicleSignalLampMaterials,
    lampGeometries: Readonly<
        Record<PassengerVehicleTypeId, VehicleSignalLampGeometries>
    >,
): VehicleModelSlot {
    const hatchback: Group = createHatchbackModel(
        hatchbackGeometries,
        materials,
    );
    const sedan: Group = createSedanModel(sedanGeometries, materials);
    const group: Group = new Group();

    group.name = 'vehicle-model-slot';
    group.visible = false;
    group.add(hatchback, sedan);

    const lamps: Readonly<Record<PassengerVehicleTypeId, VehicleSignalLamps>> =
        {
            hatchback: addVehicleSignalLamps(
                hatchback,
                getVehicleTypeDefinition('hatchback'),
                lampMaterials,
                lampGeometries.hatchback,
            ),
            sedan: addVehicleSignalLamps(
                sedan,
                getVehicleTypeDefinition('sedan'),
                lampMaterials,
                lampGeometries.sedan,
            ),
        };

    return Object.freeze({ group, hatchback, lamps, sedan });
}

function createHatchbackModel(
    geometries: VehicleModelGeometries,
    materials: VehicleModelMaterials,
): Group {
    const model: Group = new Group();

    model.name = 'hatchback-model';
    model.visible = false;
    model.add(
        createMesh(
            geometries.body,
            materials.hatchbackBody,
            'hatchback-body',
            geometries.bodyPosition,
        ),
        createMesh(
            geometries.cabin,
            materials.hatchbackBody,
            'hatchback-cabin',
            geometries.cabinPosition,
        ),
        createMesh(
            geometries.window,
            materials.cabin,
            'hatchback-window',
            geometries.windowPosition,
        ),
        createMesh(
            geometries.light,
            materials.headlight,
            'hatchback-headlights',
            geometries.frontLightPosition,
        ),
        createMesh(
            geometries.light,
            materials.taillight,
            'hatchback-taillights',
            geometries.rearLightPosition,
        ),
    );

    return model;
}

function createSedanModel(
    geometries: VehicleModelGeometries,
    materials: VehicleModelMaterials,
): Group {
    const model: Group = new Group();

    model.name = 'sedan-model';
    model.visible = false;
    model.add(
        createMesh(
            geometries.body,
            materials.sedanBody,
            'sedan-body',
            geometries.bodyPosition,
        ),
        createMesh(
            geometries.detail,
            materials.sedanBody,
            'sedan-hood',
            geometries.hoodPosition,
        ),
        createMesh(
            geometries.detail,
            materials.sedanBody,
            'sedan-trunk',
            geometries.trunkPosition,
        ),
        createMesh(
            geometries.cabin,
            materials.sedanBody,
            'sedan-cabin',
            geometries.cabinPosition,
        ),
        createMesh(
            geometries.window,
            materials.cabin,
            'sedan-window',
            geometries.windowPosition,
        ),
        createMesh(
            geometries.light,
            materials.headlight,
            'sedan-headlights',
            geometries.frontLightPosition,
        ),
        createMesh(
            geometries.light,
            materials.taillight,
            'sedan-taillights',
            geometries.rearLightPosition,
        ),
    );

    return model;
}

function createHatchbackGeometries(
    definition: VehicleTypeDefinition,
): VehicleModelGeometries {
    const cabinLength: number = definition.length * 0.55;
    const cabinWidth: number = definition.width * 0.78;

    return {
        body: new BoxGeometry(
            definition.length * 0.94,
            definition.height * 0.55,
            definition.width * 0.95,
        ),
        bodyPosition: [0, -definition.height * 0.225, 0],
        cabin: new BoxGeometry(
            cabinLength,
            definition.height * 0.45,
            cabinWidth,
        ),
        cabinPosition: [
            -definition.length * 0.085,
            definition.height * 0.275,
            0,
        ],
        detail: new BoxGeometry(0.01, 0.01, 0.01),
        hoodPosition: [0, 0, 0],
        light: new BoxGeometry(
            definition.length * 0.05,
            definition.height * 0.12,
            definition.width * 0.2,
        ),
        frontLightPosition: [definition.length * 0.43, 0, 0],
        rearLightPosition: [-definition.length * 0.43, 0, 0],
        trunkPosition: [0, 0, 0],
        window: new BoxGeometry(
            cabinLength * 0.78,
            definition.height * 0.16,
            cabinWidth * 0.8,
        ),
        windowPosition: [
            -definition.length * 0.085,
            definition.height * 0.3,
            0,
        ],
    };
}

function createSedanGeometries(
    definition: VehicleTypeDefinition,
): VehicleModelGeometries {
    const cabinLength: number = definition.length * 0.42;
    const cabinWidth: number = definition.width * 0.78;

    return {
        body: new BoxGeometry(
            definition.length * 0.94,
            definition.height * 0.55,
            definition.width * 0.95,
        ),
        bodyPosition: [0, -definition.height * 0.225, 0],
        cabin: new BoxGeometry(
            cabinLength,
            definition.height * 0.45,
            cabinWidth,
        ),
        cabinPosition: [
            -definition.length * 0.03,
            definition.height * 0.275,
            0,
        ],
        detail: new BoxGeometry(
            definition.length * 0.24,
            definition.height * 0.12,
            definition.width * 0.9,
        ),
        hoodPosition: [definition.length * 0.3, definition.height * 0.11, 0],
        light: new BoxGeometry(
            definition.length * 0.05,
            definition.height * 0.12,
            definition.width * 0.2,
        ),
        frontLightPosition: [definition.length * 0.43, 0, 0],
        rearLightPosition: [-definition.length * 0.43, 0, 0],
        trunkPosition: [-definition.length * 0.3, definition.height * 0.11, 0],
        window: new BoxGeometry(
            cabinLength * 0.78,
            definition.height * 0.16,
            cabinWidth * 0.8,
        ),
        windowPosition: [-definition.length * 0.03, definition.height * 0.3, 0],
    };
}

function createVehicleModelMaterials(): VehicleModelMaterials {
    return {
        cabin: new MeshStandardMaterial({
            color: sceneColors.background,
            roughness: 0.35,
        }),
        hatchbackBody: new MeshStandardMaterial({
            color: sceneColors.vehicleBody,
            roughness: 0.65,
        }),
        headlight: new MeshStandardMaterial({
            color: sceneColors.vehicleFront,
            roughness: 0.45,
        }),
        sedanBody: new MeshStandardMaterial({
            color: sceneColors.roadAngleSnap,
            roughness: 0.65,
        }),
        taillight: new MeshStandardMaterial({
            color: sceneColors.roadRemoval,
            roughness: 0.45,
        }),
    };
}

function createMesh(
    geometry: BufferGeometry,
    material: Material,
    name: string,
    position: VehicleModelPosition = [0, 0, 0],
): Mesh {
    const mesh: Mesh = new Mesh(geometry, material);

    mesh.name = name;
    mesh.position.set(...position);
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
