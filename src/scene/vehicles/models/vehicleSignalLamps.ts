import {
    BoxGeometry,
    Group,
    Mesh,
    MeshBasicMaterial,
    type BufferGeometry,
} from 'three';
import { VEHICLE_LIGHT_Y } from '#/scene/vehicles/models/vehicleBodyGeometry';
import { sceneColors } from '#/shared/theme/colors';
import {
    isHeadlightFlashLit,
    isLeftTurnLampLit,
    isRightTurnLampLit,
    type VehicleSignalState,
} from '#/traffic/vehicles/signals/vehicleSignals';
import type { VehicleTypeDefinition } from '#/traffic/vehicles/vehicleTypes';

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
 * Contains the materials that all pooled lamps share.
 */
/**
 * Stores the signal lamp geometries of one vehicle type.
 */
export interface VehicleSignalLampGeometries {
    readonly brake: BufferGeometry;
    readonly headlightFlash: BufferGeometry;
    readonly turn: BufferGeometry;
}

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
 * Creates the signal lamp geometries of one vehicle type.
 */
export function createVehicleSignalLampGeometries(
    definition: VehicleTypeDefinition,
): VehicleSignalLampGeometries {
    return {
        brake: new BoxGeometry(
            definition.length * 0.05,
            definition.height * 0.14,
            definition.width * 0.18,
        ),
        headlightFlash: new BoxGeometry(
            definition.length * 0.06,
            definition.height * 0.16,
            definition.width * 0.24,
        ),
        turn: new BoxGeometry(
            definition.length * 0.06,
            definition.height * 0.14,
            definition.width * 0.14,
        ),
    };
}

/**
 * Adds hidden turn signal and brake lamps to a vehicle model.
 *
 * The local X axis points forward and the local Z axis points to the right of
 * the vehicle, as for the rest of the model. The geometries depend only on the
 * vehicle type, so every model of the same type shares them.
 */
export function addVehicleSignalLamps(
    model: Group,
    definition: VehicleTypeDefinition,
    materials: VehicleSignalLampMaterials,
    geometries: VehicleSignalLampGeometries,
): VehicleSignalLamps {
    const turnGeometry: BufferGeometry = geometries.turn;
    const brakeGeometry: BufferGeometry = geometries.brake;
    const headlightFlashGeometry: BufferGeometry = geometries.headlightFlash;
    const frontX: number = definition.length * 0.46;
    const rearX: number = -definition.length * 0.46;
    const sideZ: number = definition.width * 0.4;
    const brakeZ: number = definition.width * 0.18;
    const headlightFlashX: number = definition.length * 0.465;
    const headlightFlashZ: number = definition.width * 0.2;
    const lamps: VehicleSignalLamps = {
        brake: [
            createLamp(brakeGeometry, materials.brake, rearX - 0.003, -brakeZ),
            createLamp(brakeGeometry, materials.brake, rearX - 0.003, brakeZ),
        ],
        headlightFlash: [
            createLamp(
                headlightFlashGeometry,
                materials.headlightFlash,
                headlightFlashX,
                -headlightFlashZ,
            ),
            createLamp(
                headlightFlashGeometry,
                materials.headlightFlash,
                headlightFlashX,
                headlightFlashZ,
            ),
        ],
        frontLeft: createLamp(
            turnGeometry,
            materials.turnSignal,
            frontX,
            -sideZ,
        ),
        frontRight: createLamp(
            turnGeometry,
            materials.turnSignal,
            frontX,
            sideZ,
        ),
        rearLeft: createLamp(turnGeometry, materials.turnSignal, rearX, -sideZ),
        rearRight: createLamp(turnGeometry, materials.turnSignal, rearX, sideZ),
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
    x: number,
    z: number,
): Mesh {
    const lamp: Mesh = new Mesh(geometry, material);

    lamp.name = 'vehicle-signal-lamp';
    lamp.position.set(x, VEHICLE_LIGHT_Y, z);
    lamp.visible = false;
    // Vehicle lamps must not block road construction pointer input.
    lamp.raycast = (): void => undefined;

    return lamp;
}
