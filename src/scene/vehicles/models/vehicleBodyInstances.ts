import {
    BufferGeometry,
    Color,
    Float32BufferAttribute,
    Group,
    MeshBasicMaterial,
    Sphere,
    type Camera,
    type Material,
    type MeshLambertMaterial,
    type Object3D,
} from 'three';
import { advanceDetailFade, type DetailFade } from '#/scene/lod/detailFade';
import {
    selectDetailLevel,
    VEHICLE_DETAIL_LIMITS,
    type DetailLevel,
} from '#/scene/lod/detailLevels';
import {
    createFadeBatch,
    createFadeMaterial,
    type FadeBatch,
} from '#/scene/lod/fadeBatch';
import {
    createInstanceBatch,
    createShadowBatch,
    type InstanceBatch,
} from '#/scene/lod/instanceBatch';
import {
    canCastShadow,
    createLodView,
    getPixelsPerUnit,
    updateLodView,
    type LodView,
} from '#/scene/lod/lodView';
import { EMERGENCY_VEHICLE_MODELS } from '#/scene/vehicles/models/emergencyVehicleModels';
import {
    VEHICLE_GROUND_Y,
    createVehicleBodyGeometry,
} from '#/scene/vehicles/models/vehicleBodyGeometry';
import { createVehicleBodyMaterial } from '#/scene/vehicles/models/vehicleBodyMaterial';
import type { VehicleDetailLevel } from '#/scene/vehicles/models/vehicleBodyShell';
import {
    VEHICLE_BODY_STYLES,
    type VehicleBodyStyle,
    type VehicleBodyStyleId,
} from '#/scene/vehicles/models/vehicleBodyStyles';
import {
    createVehicleSignalLampGeometries,
    createVehicleSignalLampMaterials,
    VEHICLE_LAMP_IDS,
    type VehicleLampId,
    type VehicleLampParts,
    type VehicleLampState,
    type VehicleSignalLampGeometries,
    type VehicleSignalLampMaterials,
} from '#/scene/vehicles/models/vehicleSignalLamps';
import { vehiclePaintColors } from '#/shared/theme/colors';
import {
    VEHICLE_TYPES,
    type VehicleTypeDefinition,
    type VehicleTypeId,
} from '#/traffic/vehicles/vehicleTypes';

/** Largest number of detailed vehicles. It limits the cost of a dense jam. */
export const MAXIMUM_DETAILED_VEHICLES: number = 100;
/** Radius around a vehicle for the visibility test. */
const VISIBILITY_RADIUS: number = 1.1;

/** Extent of the contact shadow beyond the footprint. */
const CONTACT_SHADOW_MARGIN: number = 0.045;
const CONTACT_SHADOW_OPACITY: number = 0.5;
/** Distance of the contact shadow from the road. It clears the markings. */
const CONTACT_SHADOW_HEIGHT: number = 0.0135;
const CONTACT_SHADOW_CORNER_SEGMENTS: number = 4;

/** Selects the look of one vehicle. */
export interface VehicleAppearance {
    readonly paintIndex: number;
    readonly styleIndex: number;
    readonly vehicleTypeId: VehicleTypeId;
}

/** Contains the batches of one body style. */
export interface VehicleStyleInstances {
    readonly bodies: Readonly<Record<DetailLevel, InstanceBatch>>;
    /** Contains the bodies whose level is changing. */
    readonly fadingBodies: Readonly<Record<DetailLevel, FadeBatch>>;
    readonly id: VehicleBodyStyleId;
    readonly lamps: VehicleLampParts<InstanceBatch>;
    readonly shadows: {
        readonly far: InstanceBatch;
        readonly near: InstanceBatch;
    };
}

/** Draws all vehicles of a pool with a few instanced draw calls. */
export interface VehicleBodyInstances {
    readonly batches: readonly Omit<InstanceBatch, 'add'>[];
    readonly contactShadows: Readonly<Record<VehicleTypeId, InstanceBatch>>;
    readonly group: Group;
    readonly styles: Readonly<
        Record<VehicleTypeId, readonly VehicleStyleInstances[]>
    >;
    readonly view: LodView;
}

/** Contains one vehicle to draw in the current frame. */
export interface DrawnVehicle {
    readonly appearance: VehicleAppearance;
    /** Keeps the detail level of the previous frame. */
    detail: DetailFade;
    /** Places the vehicle in the pool. */
    readonly group: Object3D;
    readonly lampState: VehicleLampState;
}

const bounds: Sphere = new Sphere();

const PAINTS: readonly Color[] = vehiclePaintColors.map(
    (paint) => new Color(paint),
);

/** The livery already contains the colours of an emergency vehicle. */
const LIVERY_PAINT: Color = new Color(1, 1, 1);

/** Returns the colour that a vehicle multiplies its painted surfaces by. */
export function getVehiclePaint(
    vehicleTypeId: VehicleTypeId,
    paintIndex: number,
): Color {
    return VEHICLE_TYPES[vehicleTypeId].category === 'emergency-vehicle'
        ? LIVERY_PAINT
        : PAINTS[paintIndex];
}

const GEOMETRY_LEVELS: Readonly<Record<DetailLevel, VehicleDetailLevel>> = {
    0: 'near',
    1: 'far',
    2: 'minimal',
};

/** Creates empty batches for a number of vehicles. */
export function createVehicleBodyInstances(
    capacity: number,
): VehicleBodyInstances {
    const material: MeshLambertMaterial = createVehicleBodyMaterial();
    const simpleMaterial: MeshLambertMaterial =
        createVehicleBodyMaterial('simple');
    const fadeMaterial: Material = createFadeMaterial(material);
    const simpleFadeMaterial: Material = createFadeMaterial(simpleMaterial);
    const lampMaterials: VehicleSignalLampMaterials =
        createVehicleSignalLampMaterials();
    const contactMaterial: MeshBasicMaterial = new MeshBasicMaterial({
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        transparent: true,
        vertexColors: true,
    });
    const group: Group = new Group();
    group.name = 'vehicle-bodies';
    const batches: Omit<InstanceBatch, 'add'>[] = [];
    const add = <Batch extends InstanceBatch | FadeBatch>(
        batch: Batch,
    ): Batch => {
        batches.push(batch);
        group.add(batch.mesh);

        return batch;
    };
    const createStyle = (
        style: VehicleBodyStyle,
        definition: VehicleTypeDefinition,
    ): VehicleStyleInstances => {
        const { id } = style;
        const createGeometry = (level: DetailLevel): BufferGeometry =>
            EMERGENCY_VEHICLE_MODELS[id]?.createBody(level) ??
            createVehicleBodyGeometry(
                style,
                definition,
                GEOMETRY_LEVELS[level],
            );
        const reduced: BufferGeometry = createGeometry(1);
        const minimal: BufferGeometry = createGeometry(2);
        const createBody = (
            geometry: BufferGeometry,
            level: DetailLevel,
        ): InstanceBatch => {
            const batch: InstanceBatch = add(
                createInstanceBatch(
                    geometry,
                    level === 0 ? material : simpleMaterial,
                    capacity,
                    { name: `${id}-${GEOMETRY_LEVELS[level]}` },
                ),
            );
            // An instance colour must exist before the first render, because
            // it is a part of the shader program.
            batch.mesh.setColorAt(0, PAINTS[0]);

            return batch;
        };
        const createFadingBody = (
            geometry: BufferGeometry,
            level: DetailLevel,
        ): FadeBatch => {
            const batch: FadeBatch = add(
                createFadeBatch(
                    geometry,
                    level === 0 ? fadeMaterial : simpleFadeMaterial,
                    capacity,
                    { name: `${id}-${GEOMETRY_LEVELS[level]}-fade` },
                ),
            );
            batch.mesh.setColorAt(0, PAINTS[0]);

            return batch;
        };
        const detailed: BufferGeometry = createGeometry(0);
        const lampGeometries: VehicleSignalLampGeometries =
            createVehicleSignalLampGeometries(style, definition);
        const createLamp = (
            lamp: VehicleLampId,
            geometry: BufferGeometry,
        ): InstanceBatch =>
            add(
                createInstanceBatch(geometry, lampMaterials[lamp], capacity, {
                    name: `${id}-${lamp}`,
                }),
            );
        const { beaconLeft, beaconRight, beaconWhite } = lampGeometries;

        return {
            bodies: {
                0: createBody(detailed, 0),
                1: createBody(reduced, 1),
                2: createBody(minimal, 2),
            },
            fadingBodies: {
                0: createFadingBody(detailed, 0),
                1: createFadingBody(reduced, 1),
                2: createFadingBody(minimal, 2),
            },
            id,
            lamps: {
                ...(beaconLeft && {
                    beaconLeft: createLamp('beaconLeft', beaconLeft),
                }),
                ...(beaconRight && {
                    beaconRight: createLamp('beaconRight', beaconRight),
                }),
                ...(beaconWhite && {
                    beaconWhite: createLamp('beaconWhite', beaconWhite),
                }),
                brake: createLamp('brake', lampGeometries.brake),
                headlightFlash: createLamp(
                    'headlightFlash',
                    lampGeometries.headlightFlash,
                ),
                left: createLamp('left', lampGeometries.left),
                right: createLamp('right', lampGeometries.right),
            },
            shadows: {
                far: add(
                    createShadowBatch(minimal, capacity, `${id}-far-shadow`),
                ),
                near: add(
                    createShadowBatch(reduced, capacity, `${id}-near-shadow`),
                ),
            },
        };
    };
    const createStyles = (
        definition: VehicleTypeDefinition,
    ): readonly VehicleStyleInstances[] =>
        VEHICLE_BODY_STYLES[definition.id].map((style) =>
            createStyle(style, definition),
        );
    const createContactShadow = (
        definition: VehicleTypeDefinition,
    ): InstanceBatch =>
        add(
            createInstanceBatch(
                createContactShadowGeometry(definition),
                contactMaterial,
                capacity,
                { name: `${definition.id}-contact-shadow` },
            ),
        );

    return {
        batches,
        contactShadows: mapVehicleTypes(createContactShadow),
        group,
        styles: mapVehicleTypes(createStyles),
        view: createLodView(),
    };
}

/** Creates one value for every vehicle type. */
function mapVehicleTypes<Value>(
    create: (definition: VehicleTypeDefinition) => Value,
): Readonly<Record<VehicleTypeId, Value>> {
    const { ambulance, bus, coupe, hatchback, minivan, sedan, truck } =
        VEHICLE_TYPES;
    const fireEngine = VEHICLE_TYPES['fire-engine'];
    const ladderTruck = VEHICLE_TYPES['ladder-truck'];
    const policeSedan = VEHICLE_TYPES['police-sedan'];
    const policeSuv = VEHICLE_TYPES['police-suv'];

    return {
        ambulance: create(ambulance),
        bus: create(bus),
        coupe: create(coupe),
        'fire-engine': create(fireEngine),
        hatchback: create(hatchback),
        'ladder-truck': create(ladderTruck),
        minivan: create(minivan),
        'police-sedan': create(policeSedan),
        'police-suv': create(policeSuv),
        sedan: create(sedan),
        truck: create(truck),
    };
}

/**
 * Writes the vehicles of one frame into the batches.
 *
 * The size on the screen selects the detail of each vehicle. When too many
 * vehicles are close, only the nearest ones are detailed.
 */
export function drawVehicleBodies(
    instances: VehicleBodyInstances,
    vehicles: Iterable<DrawnVehicle>,
    camera: Camera,
    viewportHeight: number,
    deltaSeconds: number,
): void {
    const { batches, group, view } = instances;
    for (const batch of batches) batch.reset();
    updateLodView(view, camera, viewportHeight);
    // The pool may be moved, for example in the fixture scenes.
    group.updateWorldMatrix(true, false);
    bounds.radius = VISIBILITY_RADIUS;

    const closeVehicles: { distance: number; vehicle: DrawnVehicle }[] = [];
    for (const vehicle of vehicles) {
        const { appearance, group: model } = vehicle;
        model.updateMatrix();
        bounds.center.copy(model.position).applyMatrix4(group.matrixWorld);
        const { detail } = vehicle;
        const isVisible: boolean = view.frustum.intersectsSphere(bounds);
        const level: DetailLevel = advanceDetailFade(
            detail,
            selectDetailLevel(
                getPixelsPerUnit(view, bounds.center),
                VEHICLE_DETAIL_LIMITS,
                detail.level,
            ),
            deltaSeconds,
            isVisible,
        );
        // A vehicle outside the view can still cast a visible shadow.
        if (canCastShadow(view, bounds)) {
            const { shadows } = getStyle(instances, appearance);
            (level === 2 ? shadows.far : shadows.near).add(model.matrix);
        }
        if (!isVisible) continue;

        drawLamps(instances, vehicle, level);
        if (level < 2) {
            instances.contactShadows[appearance.vehicleTypeId].add(
                model.matrix,
            );
        }
        if (level === 0 || detail.previous === 0) {
            closeVehicles.push({
                distance: view.eye.distanceTo(bounds.center),
                vehicle,
            });
        } else {
            drawBody(instances, vehicle);
        }
    }

    closeVehicles.sort((a, b) => a.distance - b.distance);
    closeVehicles.forEach(({ vehicle }, index) =>
        drawBody(instances, vehicle, index >= MAXIMUM_DETAILED_VEHICLES),
    );
    for (const batch of batches) batch.commit();
}

function getStyle(
    { styles }: VehicleBodyInstances,
    { styleIndex, vehicleTypeId }: VehicleAppearance,
): VehicleStyleInstances {
    return styles[vehicleTypeId][styleIndex];
}

function drawBody(
    instances: VehicleBodyInstances,
    { appearance, detail, group }: DrawnVehicle,
    isReduced: boolean = false,
): void {
    const { bodies, fadingBodies } = getStyle(instances, appearance);
    const paint: Color = getVehiclePaint(
        appearance.vehicleTypeId,
        appearance.paintIndex,
    );
    const level: DetailLevel = detail.level ?? 0;
    if (isReduced) {
        bodies[1].add(group.matrix, paint);
    } else if (detail.previous === null) {
        bodies[level].add(group.matrix, paint);
    } else {
        const { previous, progress } = detail;
        fadingBodies[level].add(group.matrix, progress, 'in', paint);
        fadingBodies[previous].add(group.matrix, progress, 'out', paint);
    }
}

function drawLamps(
    instances: VehicleBodyInstances,
    { appearance, group, lampState }: DrawnVehicle,
    level: DetailLevel,
): void {
    const { lamps } = getStyle(instances, appearance);
    for (const id of VEHICLE_LAMP_IDS) {
        // On the whole map, only these lights are large enough to see.
        if (
            lampState[id] &&
            (level < 2 || id === 'brake' || id.startsWith('beacon'))
        ) {
            lamps[id]?.add(group.matrix);
        }
    }
}

/**
 * Creates a dark rounded area that fades out around the footprint.
 *
 * It grounds the vehicle where the sun shadow is thin or hidden.
 */
function createContactShadowGeometry({
    length,
    width,
}: VehicleTypeDefinition): BufferGeometry {
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const y: number = VEHICLE_GROUND_Y + CONTACT_SHADOW_HEIGHT;
    // From the dark middle to the transparent border.
    const rings: readonly (readonly [inset: number, opacity: number])[] = [
        [0.05, 1],
        [0.012, 0.72],
        [-CONTACT_SHADOW_MARGIN * 0.4, 0.24],
        [-CONTACT_SHADOW_MARGIN, 0],
    ];
    const count: number = (CONTACT_SHADOW_CORNER_SEGMENTS + 1) * 4;
    positions.push(0, y, 0);
    colors.push(0, 0, 0, CONTACT_SHADOW_OPACITY);

    rings.forEach(([inset, opacity], ring) => {
        const radius: number = 0.07 - inset * 0.8;
        const halfX: number = length / 2 - inset - radius;
        const halfZ: number = width / 2 - inset - radius;
        for (let index: number = 0; index < count; index += 1) {
            const corner: number = Math.floor(
                index / (CONTACT_SHADOW_CORNER_SEGMENTS + 1),
            );
            const step: number = index % (CONTACT_SHADOW_CORNER_SEGMENTS + 1);
            const angle: number =
                ((corner + step / CONTACT_SHADOW_CORNER_SEGMENTS) * Math.PI) /
                2;
            const signX: number = corner === 0 || corner === 3 ? 1 : -1;
            const signZ: number = corner < 2 ? 1 : -1;
            positions.push(
                signX * halfX + Math.cos(angle) * radius,
                y,
                signZ * halfZ + Math.sin(angle) * radius,
            );
            colors.push(0, 0, 0, opacity * CONTACT_SHADOW_OPACITY);

            const next: number = (index + 1) % count;
            const start: number = 1 + ring * count;
            if (ring === 0) {
                indices.push(0, start + next, start + index);
            } else {
                const inner: number = start - count;
                indices.push(
                    inner + index,
                    inner + next,
                    start + index,
                    inner + next,
                    start + next,
                    start + index,
                );
            }
        }
    });

    const geometry: BufferGeometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 4));
    geometry.setIndex(indices);

    return geometry;
}
