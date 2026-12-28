import {
    BufferGeometry,
    Color,
    DynamicDrawUsage,
    Float32BufferAttribute,
    Frustum,
    Group,
    InstancedMesh,
    Matrix4,
    MeshBasicMaterial,
    MeshLambertMaterial,
    Sphere,
    Vector3,
    type Camera,
    type Object3D,
} from 'three';
import {
    VEHICLE_GROUND_Y,
    createVehicleBodyGeometry,
} from '#/scene/vehicles/models/vehicleBodyGeometry';
import { createVehicleBodyMaterial } from '#/scene/vehicles/models/vehicleBodyMaterial';
import {
    VEHICLE_BODY_STYLES,
    type VehicleBodyStyleId,
} from '#/scene/vehicles/models/vehicleBodyStyles';
import { vehiclePaintColors } from '#/shared/theme/colors';
import {
    VEHICLE_TYPES,
    type VehicleTypeDefinition,
    type VehicleTypeId,
} from '#/traffic/vehicles/vehicleTypes';

/** Camera distance up to which a vehicle shows all of its details. */
export const NEAR_DETAIL_DISTANCE: number = 17;
/** Largest number of detailed vehicles. It limits the cost of a dense jam. */
export const MAXIMUM_DETAILED_VEHICLES: number = 100;
/** Radius around a vehicle for the visibility test. */
const VISIBILITY_RADIUS: number = 0.8;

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

/** Contains the instanced meshes of one body style. */
export interface VehicleStyleInstances {
    readonly far: InstancedMesh;
    readonly id: VehicleBodyStyleId;
    readonly near: InstancedMesh;
    /**
     * Simple bodies that only cast the shadows of the detailed ones. They keep
     * the shadow pass cheap.
     */
    readonly nearShadow: InstancedMesh;
}

/** Draws all vehicle bodies of a pool with a few instanced draw calls. */
export interface VehicleBodyInstances {
    readonly contactShadows: Readonly<Record<VehicleTypeId, InstancedMesh>>;
    readonly group: Group;
    readonly styles: Readonly<
        Record<VehicleTypeId, readonly VehicleStyleInstances[]>
    >;
}

/** Contains one vehicle to draw in the current frame. */
export interface DrawnVehicle {
    readonly appearance: VehicleAppearance;
    readonly model: Object3D;
}

const PAINTS: readonly Color[] = vehiclePaintColors.map(
    (paint) => new Color(paint),
);

/** Creates empty instanced meshes for a number of vehicles. */
export function createVehicleBodyInstances(
    capacity: number,
): VehicleBodyInstances {
    const bodyMaterial: MeshLambertMaterial = createVehicleBodyMaterial();
    const shadowMaterial: MeshBasicMaterial = new MeshBasicMaterial({
        colorWrite: false,
        depthWrite: false,
    });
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
    const addMesh = (
        name: string,
        geometry: BufferGeometry,
        material: MeshBasicMaterial | MeshLambertMaterial,
        castShadow: boolean,
    ): InstancedMesh => {
        const mesh: InstancedMesh = new InstancedMesh(
            geometry,
            material,
            Math.max(capacity, 1),
        );
        mesh.name = name;
        mesh.castShadow = castShadow;
        mesh.count = 0;
        // The instances spread over the whole map.
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        // Vehicles must not block road construction pointer input.
        mesh.raycast = (): void => undefined;
        group.add(mesh);

        return mesh;
    };
    const createStyles = (
        definition: VehicleTypeDefinition,
    ): readonly VehicleStyleInstances[] =>
        VEHICLE_BODY_STYLES[definition.id].map((style) => {
            const near: BufferGeometry = createVehicleBodyGeometry(
                style,
                definition,
                'near',
            );
            const far: BufferGeometry = createVehicleBodyGeometry(
                style,
                definition,
                'far',
            );
            const instances: VehicleStyleInstances = {
                far: addMesh(`${style.id}-far`, far, bodyMaterial, true),
                id: style.id,
                near: addMesh(`${style.id}-near`, near, bodyMaterial, false),
                nearShadow: addMesh(
                    `${style.id}-near-shadow`,
                    far,
                    shadowMaterial,
                    true,
                ),
            };
            // An instance colour must exist before the first render, because it
            // is a part of the shader program.
            instances.far.setColorAt(0, PAINTS[0]);
            instances.near.setColorAt(0, PAINTS[0]);

            return instances;
        });
    const createContactShadow = (
        definition: VehicleTypeDefinition,
    ): InstancedMesh =>
        addMesh(
            `${definition.id}-contact-shadow`,
            createContactShadowGeometry(definition),
            contactMaterial,
            false,
        );

    return {
        contactShadows: {
            hatchback: createContactShadow(VEHICLE_TYPES.hatchback),
            sedan: createContactShadow(VEHICLE_TYPES.sedan),
        },
        group,
        styles: {
            hatchback: createStyles(VEHICLE_TYPES.hatchback),
            sedan: createStyles(VEHICLE_TYPES.sedan),
        },
    };
}

/**
 * Writes the vehicles of one frame into the instanced meshes.
 *
 * The nearest visible vehicles use the detailed geometry.
 */
export function drawVehicleBodies(
    instances: VehicleBodyInstances,
    vehicles: Iterable<DrawnVehicle>,
    camera: Camera,
): void {
    const meshes: readonly InstancedMesh[] = Object.values(
        instances.styles,
    ).flatMap((styles) =>
        styles.flatMap(({ far, near, nearShadow }) => [far, near, nearShadow]),
    );
    const contactShadows: readonly InstancedMesh[] = Object.values(
        instances.contactShadows,
    );
    for (const mesh of [...meshes, ...contactShadows]) mesh.count = 0;

    // The pool may be moved, for example in the fixture scenes.
    instances.group.updateWorldMatrix(true, false);
    camera.updateWorldMatrix(true, false);
    const eye: Vector3 = instances.group.worldToLocal(
        new Vector3().setFromMatrixPosition(camera.matrixWorld),
    );
    const view: Frustum = new Frustum().setFromProjectionMatrix(
        new Matrix4()
            .copy(camera.matrixWorld)
            .invert()
            .premultiply(camera.projectionMatrix)
            .multiply(instances.group.matrixWorld),
    );
    const bounds: Sphere = new Sphere(new Vector3(), VISIBILITY_RADIUS);

    const closeVehicles: { distance: number; vehicle: DrawnVehicle }[] = [];
    const drawFar = ({ appearance, model }: DrawnVehicle): void =>
        addInstance(
            instances.styles[appearance.vehicleTypeId][appearance.styleIndex]
                .far,
            model.matrix,
            PAINTS[appearance.paintIndex],
        );

    for (const vehicle of vehicles) {
        const { appearance, model } = vehicle;
        model.updateMatrix();
        addInstance(
            instances.contactShadows[appearance.vehicleTypeId],
            model.matrix,
        );
        const distance: number = model.position.distanceTo(eye);
        bounds.center.copy(model.position);
        if (distance < NEAR_DETAIL_DISTANCE && view.intersectsSphere(bounds)) {
            closeVehicles.push({ distance, vehicle });
        } else {
            drawFar(vehicle);
        }
    }

    closeVehicles.sort((a, b) => a.distance - b.distance);
    closeVehicles.forEach(({ vehicle }, index) => {
        if (index >= MAXIMUM_DETAILED_VEHICLES) {
            drawFar(vehicle);
            return;
        }

        const { appearance, model } = vehicle;
        const { near, nearShadow } =
            instances.styles[appearance.vehicleTypeId][appearance.styleIndex];
        addInstance(near, model.matrix, PAINTS[appearance.paintIndex]);
        addInstance(nearShadow, model.matrix);
    });

    for (const mesh of [...meshes, ...contactShadows]) {
        mesh.visible = mesh.count > 0;
        mesh.instanceMatrix.needsUpdate = mesh.visible;
        if (mesh.instanceColor !== null) {
            mesh.instanceColor.needsUpdate = mesh.visible;
        }
    }
}

function addInstance(
    mesh: InstancedMesh,
    matrix: Matrix4,
    paint?: Color,
): void {
    mesh.setMatrixAt(mesh.count, matrix);
    if (paint !== undefined) mesh.setColorAt(mesh.count, paint);
    mesh.count += 1;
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
