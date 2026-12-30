import { DoubleSide, MeshBasicMaterial, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EMERGENCY_VEHICLE_MODELS } from '#/scene/vehicles/models/emergencyVehicleModels';
import {
    createEndPatcher,
    sideRange,
} from '#/scene/vehicles/models/vehicleBodyDetails';
import { VEHICLE_FINISHES } from '#/scene/vehicles/models/vehicleBodyFinishes';
import {
    VEHICLE_GROUND_Y,
    createVehicleBodyShell,
} from '#/scene/vehicles/models/vehicleBodyGeometry';
import {
    type BodyEnd,
    type VehicleBodyShell,
} from '#/scene/vehicles/models/vehicleBodyShell';
import type { VehicleBodyStyle } from '#/scene/vehicles/models/vehicleBodyStyles';
import {
    createSurfaceBuilder,
    type SurfaceBuilder,
} from '#/scene/vehicles/models/vehicleBodySurface';
import { sceneColors } from '#/shared/theme/colors';
import {
    isBeaconLit,
    isHeadlightFlashLit,
    isLeftTurnLampLit,
    isRightTurnLampLit,
    type VehicleSignalState,
} from '#/traffic/vehicles/signals/vehicleSignals';
import type { VehicleTypeDefinition } from '#/traffic/vehicles/vehicleTypes';

/** The left side comes first; right is positive on the local Z axis. */
const SIDES: readonly number[] = [-1, 1];

/** Names the lamps of a vehicle that switch together. */
export type VehicleLampId = OrdinaryLampId | BeaconLampId;

/** Every vehicle has these lamps. */
export type OrdinaryLampId = 'brake' | 'headlightFlash' | 'left' | 'right';

/** Only emergency vehicles have beacons. */
export type BeaconLampId = 'beaconLeft' | 'beaconRight' | 'beaconWhite';

export const VEHICLE_LAMP_IDS: readonly VehicleLampId[] = [
    'beaconLeft',
    'beaconRight',
    'beaconWhite',
    'brake',
    'headlightFlash',
    'left',
    'right',
];

/** Tells which lamps of one vehicle are lit. */
export type VehicleLampState = Readonly<Record<VehicleLampId, boolean>>;

/** Contains one value for each group of lamps of a body style. */
export type VehicleLampParts<Part> = Readonly<
    Record<OrdinaryLampId, Part> & Partial<Record<BeaconLampId, Part>>
>;

export type VehicleSignalLampGeometries = VehicleLampParts<BufferGeometry>;

export const VEHICLE_LAMPS_OFF: VehicleLampState = Object.freeze({
    beaconLeft: false,
    beaconRight: false,
    beaconWhite: false,
    brake: false,
    headlightFlash: false,
    left: false,
    right: false,
});

/**
 * Contains the materials that all pooled lamps share.
 */
export type VehicleSignalLampMaterials = Readonly<
    Record<VehicleLampId, MeshBasicMaterial>
>;

/**
 * Creates the shared lamp materials from the scene colour tokens.
 */
export function createVehicleSignalLampMaterials(): VehicleSignalLampMaterials {
    const turnSignal: MeshBasicMaterial = new MeshBasicMaterial({
        color: sceneColors.vehicleTurnSignal,
    });

    // The vertices contain the colours of the beacons.
    const beacon: MeshBasicMaterial = new MeshBasicMaterial({
        depthWrite: false,
        side: DoubleSide,
        transparent: true,
        vertexColors: true,
    });

    return {
        beaconLeft: beacon,
        beaconRight: beacon,
        beaconWhite: beacon,
        brake: new MeshBasicMaterial({ color: sceneColors.vehicleBrakeLight }),
        headlightFlash: new MeshBasicMaterial({
            color: sceneColors.vehicleHeadlightFlash,
        }),
        left: turnSignal,
        right: turnSignal,
    };
}

/** Distance of a lit lamp from the body. It covers the unlit lamp. */
const LIT_LAMP_OFFSET: number = 0.0062;

/** Contains an area on an end: shares of the half width and of the height. */
interface LampArea {
    readonly heights: readonly [low: number, high: number];
    readonly range: readonly [inner: number, outer: number];
}

/**
 * Creates lamps that follow the nose and the tail of one body style.
 *
 * Lit lamps continue over the shoulder, so they are visible from above.
 */
export function createVehicleSignalLampGeometries(
    style: VehicleBodyStyle,
    definition: VehicleTypeDefinition,
): VehicleSignalLampGeometries {
    const shell: VehicleBodyShell = createVehicleBodyShell(style, definition);
    const createLampGeometry = (
        end: BodyEnd,
        side: number,
        { heights, range }: LampArea,
    ): BufferGeometry => {
        const surface: SurfaceBuilder = createSurfaceBuilder();
        createEndPatcher(surface, shell, end)(
            VEHICLE_FINISHES.headlight,
            sideRange(side, ...range),
            heights,
            LIT_LAMP_OFFSET,
            { isSwept: end === 'front' || !isVan },
        );

        return surface.build().translate(0, VEHICLE_GROUND_Y, 0);
    };
    const isVan: boolean = style.id === 'van';
    const front: LampArea['heights'] = [0.62, 1.4];
    const rear: LampArea['heights'] = isVan ? [0.42, 1.2] : [0.6, 1.2];
    const turnFront: LampArea = { heights: front, range: [0.76, 0.975] };
    const flash: LampArea = { heights: front, range: [0.5, 0.74] };
    const brake: LampArea = {
        heights: rear,
        range: isVan ? [0.74, 0.86] : [0.44, 0.74],
    };
    const turnRear: LampArea = {
        heights: rear,
        range: [isVan ? 0.87 : 0.76, 0.98],
    };

    const createTurnLamps = (side: number): BufferGeometry =>
        mergeGeometries([
            createLampGeometry('front', side, turnFront),
            createLampGeometry('rear', side, turnRear),
        ]);

    return {
        ...createBeaconLamps(style),
        brake: mergeGeometries(
            SIDES.map((side) => createLampGeometry('rear', side, brake)),
        ),
        headlightFlash: mergeGeometries(
            SIDES.map((side) => createLampGeometry('front', side, flash)),
        ),
        left: createTurnLamps(-1),
        right: createTurnLamps(1),
    };
}

function createBeaconLamps({
    id,
}: VehicleBodyStyle): Partial<Record<BeaconLampId, BufferGeometry>> {
    const beacons = EMERGENCY_VEHICLE_MODELS[id]?.createBeacons();

    return beacons === undefined
        ? {}
        : {
              beaconLeft: beacons.left,
              beaconRight: beacons.right,
              beaconWhite: beacons.white,
          };
}

/** Returns the lamps that match the signals of a vehicle at a time. */
export function getVehicleLampState(
    signals: VehicleSignalState,
    timeSeconds: number,
): VehicleLampState {
    return {
        beaconLeft: isBeaconLit(signals, 'left', timeSeconds),
        beaconRight: isBeaconLit(signals, 'right', timeSeconds),
        beaconWhite: isBeaconLit(signals, 'white', timeSeconds),
        brake: signals.brakeLights,
        headlightFlash: isHeadlightFlashLit(signals, timeSeconds),
        left: isLeftTurnLampLit(signals, timeSeconds),
        right: isRightTurnLampLit(signals, timeSeconds),
    };
}
