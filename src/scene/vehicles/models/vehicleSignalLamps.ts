import { Group, Mesh, MeshBasicMaterial, type BufferGeometry } from 'three';
import {
    BODY_WIDTH,
    VEHICLE_GROUND_Y,
    getSideRange,
} from '#/scene/vehicles/models/vehicleBodyGeometry';
import type { VehicleBodyStyle } from '#/scene/vehicles/models/vehicleBodyStyles';
import { createLightPatch } from '#/scene/vehicles/models/vehicleLightGeometry';
import { sceneColors } from '#/shared/theme/colors';
import {
    isHeadlightFlashLit,
    isLeftTurnLampLit,
    isRightTurnLampLit,
    type VehicleSignalState,
} from '#/traffic/vehicles/signals/vehicleSignals';
import type { VehicleTypeDefinition } from '#/traffic/vehicles/vehicleTypes';

/** The left side comes first; right is positive on the local Z axis. */
const SIDES: readonly number[] = [-1, 1];

/**
 * Contains the switchable lamp meshes of one vehicle model.
 */
export interface VehicleSignalLamps {
    readonly brake: readonly Mesh[];
    readonly frontLeft: Mesh;
    readonly frontRight: Mesh;
    /**
     * Bright lamps over the headlights, shown while the headlights flash.
     */
    readonly headlightFlash: readonly Mesh[];
    readonly rearLeft: Mesh;
    readonly rearRight: Mesh;
}

/**
 * Stores the signal lamp geometries of one body style.
 */
export interface VehicleSignalLampGeometries {
    readonly brake: readonly BufferGeometry[];
    readonly frontLeft: BufferGeometry;
    readonly frontRight: BufferGeometry;
    readonly headlightFlash: readonly BufferGeometry[];
    readonly rearLeft: BufferGeometry;
    readonly rearRight: BufferGeometry;
}

/**
 * Contains the materials that all pooled lamps share.
 */
export interface VehicleSignalLampMaterials {
    readonly brake: MeshBasicMaterial;
    readonly headlightFlash: MeshBasicMaterial;
    readonly turnSignal: MeshBasicMaterial;
}

/**
 * Creates the shared lamp materials from the scene colour tokens.
 */
export function createVehicleSignalLampMaterials(): VehicleSignalLampMaterials {
    return {
        brake: new MeshBasicMaterial({ color: sceneColors.vehicleBrakeLight }),
        headlightFlash: new MeshBasicMaterial({
            color: sceneColors.vehicleHeadlightFlash,
        }),
        turnSignal: new MeshBasicMaterial({
            color: sceneColors.vehicleTurnSignal,
        }),
    };
}

/**
 * Creates lamps that follow the nose and the tail of one body style.
 *
 * Lit lamps continue over the shoulder, so they are visible from above.
 */
export function createVehicleSignalLampGeometries(
    style: VehicleBodyStyle,
    { length, width }: VehicleTypeDefinition,
): VehicleSignalLampGeometries {
    const createLampGeometry = (
        end: 'front' | 'rear',
        side: number,
        inner: number,
        outer: number,
    ): BufferGeometry => {
        const { belt }: { readonly belt: number } =
            style.sections[end === 'front' ? 0 : style.sections.length - 1];

        return createLightPatch(style, length, (width * BODY_WIDTH) / 2, {
            ...getSideRange(side, inner, outer),
            color: sceneColors.vehicleFront,
            coversShoulder: true,
            end,
            lowerY: belt - 0.026,
            offset: 0.0045,
            upperY: belt,
        }).translate(0, VEHICLE_GROUND_Y, 0);
    };

    return {
        brake: SIDES.map((side) => createLampGeometry('rear', side, 0.2, 0.62)),
        frontLeft: createLampGeometry('front', -1, 0.68, 0.96),
        frontRight: createLampGeometry('front', 1, 0.68, 0.96),
        headlightFlash: SIDES.map((side) =>
            createLampGeometry('front', side, 0.24, 0.66),
        ),
        rearLeft: createLampGeometry('rear', -1, 0.64, 0.96),
        rearRight: createLampGeometry('rear', 1, 0.64, 0.96),
    };
}

/**
 * Adds hidden turn signal and brake lamps to a vehicle model.
 *
 * The local X axis points forward and the local Z axis points to the right of
 * the vehicle, as for the rest of the model. Every model with the same body
 * style shares the geometries.
 */
export function addVehicleSignalLamps(
    model: Group,
    materials: VehicleSignalLampMaterials,
    geometries: VehicleSignalLampGeometries,
): VehicleSignalLamps {
    const { brake, headlightFlash, turnSignal } = materials;
    const lamps: VehicleSignalLamps = {
        brake: geometries.brake.map((item) => createLamp(item, brake)),
        frontLeft: createLamp(geometries.frontLeft, turnSignal),
        frontRight: createLamp(geometries.frontRight, turnSignal),
        headlightFlash: geometries.headlightFlash.map((item) =>
            createLamp(item, headlightFlash),
        ),
        rearLeft: createLamp(geometries.rearLeft, turnSignal),
        rearRight: createLamp(geometries.rearRight, turnSignal),
    };

    model.add(
        lamps.frontLeft,
        lamps.frontRight,
        lamps.rearLeft,
        lamps.rearRight,
        ...lamps.brake,
        ...lamps.headlightFlash,
    );

    return lamps;
}

/**
 * Fits the lamps of one vehicle model to another body style.
 */
export function setVehicleSignalLampGeometries(
    lamps: VehicleSignalLamps,
    geometries: VehicleSignalLampGeometries,
): void {
    lamps.frontLeft.geometry = geometries.frontLeft;
    lamps.frontRight.geometry = geometries.frontRight;
    lamps.rearLeft.geometry = geometries.rearLeft;
    lamps.rearRight.geometry = geometries.rearRight;
    for (let index: number = 0; index < SIDES.length; index += 1) {
        lamps.brake[index].geometry = geometries.brake[index];
        lamps.headlightFlash[index].geometry = geometries.headlightFlash[index];
    }
}

/**
 * Switches the lamps of one vehicle model to match its signals at a time.
 */
export function applyVehicleSignalLamps(
    lamps: VehicleSignalLamps,
    signals: VehicleSignalState,
    timeSeconds: number,
): void {
    const isLeftLit: boolean = isLeftTurnLampLit(signals, timeSeconds);
    const isRightLit: boolean = isRightTurnLampLit(signals, timeSeconds);

    lamps.frontLeft.visible = isLeftLit;
    lamps.rearLeft.visible = isLeftLit;
    lamps.frontRight.visible = isRightLit;
    lamps.rearRight.visible = isRightLit;

    for (const lamp of lamps.brake) {
        lamp.visible = signals.brakeLights;
    }

    const isHeadlightFlashOn: boolean = isHeadlightFlashLit(
        signals,
        timeSeconds,
    );

    for (const lamp of lamps.headlightFlash) {
        lamp.visible = isHeadlightFlashOn;
    }
}

/**
 * Switches every lamp of one vehicle model off.
 */
export function turnVehicleSignalLampsOff(lamps: VehicleSignalLamps): void {
    lamps.frontLeft.visible = false;
    lamps.frontRight.visible = false;
    lamps.rearLeft.visible = false;
    lamps.rearRight.visible = false;

    for (const lamp of lamps.brake) {
        lamp.visible = false;
    }

    for (const lamp of lamps.headlightFlash) {
        lamp.visible = false;
    }
}

function createLamp(
    geometry: BufferGeometry,
    material: MeshBasicMaterial,
): Mesh {
    const lamp: Mesh = new Mesh(geometry, material);

    lamp.name = 'vehicle-signal-lamp';
    lamp.visible = false;
    // Vehicle lamps must not block road construction pointer input.
    lamp.raycast = (): void => undefined;

    return lamp;
}
