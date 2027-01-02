import { DoubleSide, MeshBasicMaterial, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EMERGENCY_VEHICLE_MODELS } from '#/scene/vehicles/models/emergencyVehicleModels';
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
    createEndPatcher,
    sideRange,
} from '#/scene/vehicles/models/vehicleEndPatches';
import { isSwept } from '#/scene/vehicles/models/vehicleFaceDetails';
import {
    VEHICLE_FACES,
    type FaceArea,
    type VehicleFace,
} from '#/scene/vehicles/models/vehicleFaces';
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

/** Lit lamps continue over the shoulder up to this height. */
const LIT_LAMP_TOP: number = 1.3;
/** Divides the outer turn signals from the lamps inside them. */
const TURN_LAMP_INNER: number = 0.77;
const TURN_LAMP_OUTER: number = 0.975;
/** Upright tail lamps are narrow, so both lit lamps stand side by side. */
const TALL_LAMP_RANGE: FaceArea['range'] = [0.74, 0.86];

/** Returns the areas of the lit lamps of a face on one side. */
function getLitAreas({
    headlight,
    tail,
}: VehicleFace): Readonly<
    Record<'brake' | 'flash' | 'turnFront' | 'turnRear', FaceArea>
> {
    const isTall: boolean = tail.shape === 'tall';
    const rearLow: number = Math.min(
        tail.brake.heights[0],
        tail.turn.heights[0],
    );
    const over = (low: number, range: FaceArea['range']): FaceArea => ({
        heights: [low, LIT_LAMP_TOP],
        range,
    });
    const [inner, outer] = headlight.range;
    const { heights, range } = headlight.indicator;

    return {
        brake: over(rearLow, isTall ? TALL_LAMP_RANGE : tail.brake.range),
        flash: {
            heights: headlight.heights,
            range: [inner, Math.min(outer, TURN_LAMP_INNER - 0.01)],
        },
        turnFront: over(heights[0], [
            Math.max(range[0], TURN_LAMP_INNER),
            TURN_LAMP_OUTER,
        ]),
        turnRear: over(rearLow, [
            isTall ? TALL_LAMP_RANGE[1] + 0.01 : tail.turn.range[0],
            TURN_LAMP_OUTER,
        ]),
    };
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
    const face: VehicleFace = VEHICLE_FACES[style.id];
    const { brake, flash, turnFront, turnRear } = getLitAreas(face);
    const createLampGeometry = (
        end: BodyEnd,
        side: number,
        { heights, range }: FaceArea,
    ): BufferGeometry => {
        const surface: SurfaceBuilder = createSurfaceBuilder();
        createEndPatcher(surface, shell, end)(
            VEHICLE_FINISHES.headlight,
            sideRange(side, ...range),
            heights,
            LIT_LAMP_OFFSET,
            {
                isSwept:
                    end === 'front'
                        ? isSwept(face.headlight)
                        : face.tail.shape === 'swept',
            },
        );

        return surface.build().translate(0, VEHICLE_GROUND_Y, 0);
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
