import type { BufferGeometry } from 'three';
import type { ServiceVehicleKind } from '#/roadService/serviceVehicles';
import { createLodModel, type LodModel } from '#/scene/lod/lodModel';
import {
    assembleModel,
    blob,
    block,
    box,
    cylinder,
    hull,
    wheels,
    type Vector,
} from '#/scene/models/modelParts';
import { sceneColors } from '#/shared/theme/colors';

const ORANGE: string = sceneColors.depotAccent;
const LIGHT: string = sceneColors.serviceVehicleLight;
const DARK: string = sceneColors.serviceVehicleDark;
const METAL: string = sceneColors.serviceMetal;
const GLASS: string = sceneColors.vehicleGlass;
const BEACON: string = sceneColors.serviceVehicleBeacon;
const CARGO: string = sceneColors.serviceCargo;
const WHEEL_COLORS = {
    hub: sceneColors.vehicleHub,
    tyre: sceneColors.vehicleTyre,
} as const;

const ROUND_SEGMENTS: number = 10;
const DRUM_SEGMENTS: number = 20;

const models: Map<ServiceVehicleKind, LodModel> = new Map();

const PART_FACTORIES: Readonly<
    Record<ServiceVehicleKind, () => readonly BufferGeometry[]>
> = {
    'aerial-platform': createAerialPlatformParts,
    'dump-truck': createDumpTruckParts,
    'line-marker': createLineMarkerParts,
    'road-roller': createRoadRollerParts,
    'service-car': createServiceCarParts,
};

/**
 * Returns the shared detailed geometry of a vehicle.
 *
 * The front faces positive x, as for ordinary vehicles. The origin is on the
 * road surface below the centre. One geometry with `miniatureMaterial` is
 * ready for an `InstancedMesh`. Do not dispose or change it.
 */
export function getServiceVehicleGeometry(
    kind: ServiceVehicleKind,
): BufferGeometry {
    return getServiceVehicleModel(kind).levels[0];
}

/** Returns the shared model of a vehicle with all of its detail levels. */
export function getServiceVehicleModel(kind: ServiceVehicleKind): LodModel {
    const existing: LodModel | undefined = models.get(kind);
    if (existing !== undefined) return existing;

    const model: LodModel = createLodModel(kind, () =>
        assembleModel(PART_FACTORIES[kind]()),
    );
    models.set(kind, model);

    return model;
}

/** Creates a compact van with a ladder on its roof rack. */
function createServiceCarParts(): readonly BufferGeometry[] {
    return [
        ...wheels(WHEEL_COLORS, [-0.235, 0.235], 0.058, 0.325),
        block(LIGHT, [0.75, 0.095, 0.31], [0, 0.095, 0]),
        block(DARK, [0.765, 0.03, 0.29], [0, 0.058, 0]),
        box(ORANGE, [0.62, 0.034, 0.314], [-0.03, 0.1, 0]),
        // The short bonnet and the tall cargo area form the silhouette of a van.
        hull(
            ORANGE,
            { maxX: 0.355, minX: 0.14, width: 0.29, y: 0.13 },
            { maxX: 0.33, minX: 0.14, width: 0.26, y: 0.158 },
        ),
        hull(
            GLASS,
            { maxX: 0.25, minX: -0.35, width: 0.292, y: 0.135 },
            { maxX: 0.12, minX: -0.335, width: 0.25, y: 0.225 },
        ),
        hull(
            LIGHT,
            { maxX: -0.07, minX: -0.362, width: 0.304, y: 0.13 },
            { maxX: -0.07, minX: -0.348, width: 0.262, y: 0.23 },
        ),
        hull(
            LIGHT,
            { maxX: 0.135, minX: -0.352, width: 0.268, y: 0.22 },
            { maxX: 0.115, minX: -0.342, width: 0.246, y: 0.25 },
        ),
        ...[-0.06, 0.06].map((z) =>
            box(ORANGE, [0.32, 0.012, 0.014], [-0.17, 0.268, z]),
        ),
        ...[-0.29, -0.21, -0.13, -0.05].map((x) =>
            box(ORANGE, [0.014, 0.01, 0.12], [x, 0.268, 0]),
        ),
        ...beacon([0.055, 0.248, 0], 0.17),
        ...lights(0.376, 0.105, 0.3),
        ...tailLights(-0.376, 0.105, 0.3),
    ];
}

/** Creates a three-axle truck with a loaded body. */
function createDumpTruckParts(): readonly BufferGeometry[] {
    return [
        ...wheels(WHEEL_COLORS, [-0.36, -0.225, 0.32], 0.064, 0.35),
        block(DARK, [0.98, 0.045, 0.22], [0, 0.095, 0]),
        ...truckCabin(0.365),
        ...tailLights(-0.488, 0.1, 0.3),
        // The sides of the body lean outwards around a heap of sand.
        hull(
            ORANGE,
            { maxX: 0.13, minX: -0.45, width: 0.28, y: 0.13 },
            { maxX: 0.15, minX: -0.48, width: 0.33, y: 0.17 },
        ),
        ...[-1, 1].map((side) =>
            block(ORANGE, [0.63, 0.12, 0.028], [-0.165, 0.22, side * 0.166]),
        ),
        block(ORANGE, [0.03, 0.155, 0.36], [0.142, 0.238, 0]),
        block(ORANGE, [0.028, 0.115, 0.36], [-0.482, 0.215, 0], 0.16),
        block(ORANGE, [0.13, 0.02, 0.3], [0.2, 0.318, 0]),
        ...[-0.36, -0.165, 0.03].flatMap((x) =>
            [-1, 1].map((side) =>
                block(LIGHT, [0.026, 0.115, 0.012], [x, 0.215, side * 0.184]),
            ),
        ),
        blob(CARGO, [0.6, 0.17, 0.32], [-0.17, 0.215, 0]),
        blob(CARGO, [0.32, 0.15, 0.24], [-0.24, 0.245, 0.01]),
    ];
}

/** Creates a tandem roller with a canopy above an open seat. */
function createRoadRollerParts(): readonly BufferGeometry[] {
    return [
        ...[-0.2, 0.2].flatMap((x) => [
            cylinder(METAL, 0.108, 0.27, [x, 0.108, 0], DRUM_SEGMENTS),
            cylinder(DARK, 0.034, 0.284, [x, 0.108, 0], ROUND_SEGMENTS),
            // Frames hold the drum from both sides.
            ...[-0.15, 0.15].map((z) =>
                block(ORANGE, [0.075, 0.13, 0.02], [x, 0.155, z]),
            ),
        ]),
        hull(
            ORANGE,
            { maxX: 0.31, minX: 0.07, width: 0.31, y: 0.205 },
            { maxX: 0.27, minX: 0.07, width: 0.27, y: 0.285 },
        ),
        hull(
            ORANGE,
            { maxX: -0.08, minX: -0.31, width: 0.31, y: 0.205 },
            { maxX: -0.08, minX: -0.29, width: 0.28, y: 0.258 },
        ),
        block(DARK, [0.22, 0.09, 0.22], [0, 0.17, 0]),
        box(DARK, [0.012, 0.035, 0.18], [0.302, 0.243, 0]),
        block(DARK, [0.085, 0.03, 0.12], [-0.09, 0.275, 0]),
        block(DARK, [0.025, 0.085, 0.12], [-0.135, 0.315, 0], 0.12),
        box(DARK, [0.014, 0.08, 0.014], [0.05, 0.31, 0], 0.35),
        cylinder(DARK, 0.034, 0.01, [0.035, 0.348, 0], ROUND_SEGMENTS, 'y'),
        ...[-0.125, 0.125].flatMap((z) => [
            box(LIGHT, [0.016, 0.18, 0.016], [0.1, 0.36, z]),
            box(LIGHT, [0.016, 0.2, 0.016], [-0.16, 0.35, z]),
        ]),
        block(LIGHT, [0.36, 0.028, 0.31], [-0.03, 0.458, 0]),
        ...beacon([-0.03, 0.47, 0], 0.09),
        ...lights(0.312, 0.232, 0.29),
    ];
}

/** Creates a line-marking truck with paint tanks and an arrow board. */
function createLineMarkerParts(): readonly BufferGeometry[] {
    return [
        ...wheels(WHEEL_COLORS, [-0.25, 0.28], 0.06, 0.325),
        block(DARK, [0.84, 0.045, 0.22], [0, 0.09, 0]),
        ...truckCabin(0.3, 0.325),
        ...tailLights(-0.42, 0.128, 0.31),
        block(ORANGE, [0.56, 0.045, 0.33], [-0.14, 0.135, 0]),
        // Paint tanks for white and yellow lines.
        ...(
            [
                [LIGHT, 0.08],
                [sceneColors.serviceVehiclePaint, -0.08],
            ] as const
        ).flatMap(([color, z]) => [
            cylinder(color, 0.068, 0.12, [0.07, 0.215, z], DRUM_SEGMENTS, 'y'),
            cylinder(
                color,
                0.068,
                0.025,
                [0.07, 0.287, z],
                DRUM_SEGMENTS,
                'y',
                0.035,
            ),
            cylinder(METAL, 0.02, 0.016, [0.07, 0.306, z], ROUND_SEGMENTS, 'y'),
        ]),
        block(METAL, [0.15, 0.085, 0.26], [-0.1, 0.198, 0]),
        box(DARK, [0.1, 0.006, 0.18], [-0.1, 0.242, 0]),
        // The operator sits at the back above the spray carriage.
        block(DARK, [0.075, 0.03, 0.1], [-0.25, 0.175, 0]),
        block(DARK, [0.022, 0.08, 0.1], [-0.29, 0.21, 0]),
        box(METAL, [0.03, 0.03, 0.4], [-0.44, 0.095, 0]),
        ...[-0.18, 0.18].flatMap((z) => [
            block(ORANGE, [0.065, 0.07, 0.05], [-0.44, 0.065, z]),
            cylinder(DARK, 0.022, 0.02, [-0.475, 0.022, z], ROUND_SEGMENTS),
        ]),
        // An arrow board warns following traffic.
        ...[-0.1, 0.1].map((z) =>
            box(METAL, [0.014, 0.16, 0.014], [-0.385, 0.23, z]),
        ),
        block(DARK, [0.024, 0.13, 0.27], [-0.395, 0.325, 0]),
        ...(
            [
                [-0.095, 0],
                [-0.045, 0],
                [0.005, 0],
                [0.055, 0],
                [0.02, 0.035],
                [0.02, -0.035],
            ] as const
        ).map(([z, y]) =>
            box(BEACON, [0.008, 0.022, 0.022], [-0.41, 0.325 + y, z]),
        ),
    ];
}

/** Creates a truck with a folded boom and a bucket above its cabin. */
function createAerialPlatformParts(): readonly BufferGeometry[] {
    return [
        ...wheels(WHEEL_COLORS, [-0.34, 0.36], 0.064, 0.35),
        block(DARK, [1.08, 0.045, 0.22], [0, 0.095, 0]),
        ...truckCabin(0.41),
        ...tailLights(-0.538, 0.1, 0.3),
        block(ORANGE, [0.74, 0.085, 0.36], [-0.17, 0.158, 0]),
        box(LIGHT, [0.66, 0.02, 0.364], [-0.17, 0.158, 0]),
        // Tool boxes and folded stabilisers.
        ...[-1, 1].flatMap((side) => [
            block(LIGHT, [0.26, 0.05, 0.075], [0.04, 0.222, side * 0.135]),
            block(METAL, [0.045, 0.11, 0.022], [0.14, 0.125, side * 0.184]),
            block(METAL, [0.045, 0.11, 0.022], [-0.49, 0.125, side * 0.184]),
        ]),
        cylinder(DARK, 0.095, 0.045, [-0.3, 0.22, 0], DRUM_SEGMENTS, 'y'),
        block(ORANGE, [0.12, 0.15, 0.1], [-0.3, 0.31, 0]),
        // The boom rises over the cabin, with the bucket in front of it.
        block(LIGHT, [0.84, 0.06, 0.06], [0.09, 0.42, 0], 0.13),
        block(METAL, [0.2, 0.036, 0.036], [0.57, 0.482, 0], 0.13),
        block(DARK, [0.13, 0.06, 0.09], [-0.36, 0.37, 0], 0.13),
        block(ORANGE, [0.135, 0.018, 0.21], [0.68, 0.42, 0]),
        ...[-0.098, 0.098].map((z) =>
            block(ORANGE, [0.135, 0.095, 0.014], [0.68, 0.468, z]),
        ),
        ...[0.62, 0.74].map((x) =>
            block(ORANGE, [0.014, 0.095, 0.21], [x, 0.468, 0]),
        ),
    ];
}

/** Creates the rounded cabin, beacon, and lamps shared by the trucks. */
function truckCabin(x: number, width: number = 0.355): BufferGeometry[] {
    return [
        block(ORANGE, [0.245, 0.06, width], [x, 0.135, 0]),
        box(DARK, [0.012, 0.03, width * 0.5], [x + 0.122, 0.135, 0]),
        block(LIGHT, [0.24, 0.07, width - 0.005], [x, 0.185, 0]),
        hull(
            GLASS,
            { maxX: x + 0.115, minX: x - 0.11, width: width - 0.02, y: 0.205 },
            { maxX: x + 0.075, minX: x - 0.105, width: width - 0.05, y: 0.29 },
        ),
        hull(
            LIGHT,
            { maxX: x - 0.035, minX: x - 0.12, width: width - 0.005, y: 0.2 },
            { maxX: x - 0.035, minX: x - 0.112, width: width - 0.035, y: 0.29 },
        ),
        hull(
            LIGHT,
            { maxX: x + 0.088, minX: x - 0.118, width: width - 0.025, y: 0.28 },
            { maxX: x + 0.07, minX: x - 0.11, width: width - 0.055, y: 0.315 },
        ),
        ...[-1, 1].map((side) =>
            box(
                DARK,
                [0.014, 0.05, 0.016],
                [x + 0.1, 0.23, side * (width / 2 + 0.008)],
            ),
        ),
        ...beacon([x - 0.03, 0.313, 0], width * 0.5),
        ...lights(x + 0.123, 0.135, width),
    ];
}

/** Creates an orange beacon on a dark bar across the roof. */
function beacon([x, y, z]: Vector, barWidth: number): BufferGeometry[] {
    return [
        box(DARK, [0.05, 0.012, barWidth], [x, y + 0.006, z]),
        cylinder(
            BEACON,
            0.028,
            0.036,
            [x, y + 0.03, z],
            ROUND_SEGMENTS,
            'y',
            0.021,
        ),
    ];
}

function lights(
    x: number,
    y: number,
    width: number,
    color: string = sceneColors.vehicleFront,
): BufferGeometry[] {
    return [-1, 1].map((side) =>
        box(color, [0.016, 0.034, 0.06], [x, y, side * (width / 2 - 0.05)]),
    );
}

function tailLights(x: number, y: number, width: number): BufferGeometry[] {
    return lights(x, y, width, sceneColors.vehicleRear);
}
