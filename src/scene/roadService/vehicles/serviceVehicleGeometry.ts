import {
    BoxGeometry,
    Color,
    CylinderGeometry,
    Float32BufferAttribute,
    MeshStandardMaterial,
    type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sceneColors } from '#/shared/theme/colors';

/**
 * Names the vehicles of the road service.
 */
export type ServiceVehicleKind =
    | 'aerial-platform'
    | 'dump-truck'
    | 'line-marker'
    | 'road-roller'
    | 'service-car';

/** Lists all road service vehicles. */
export const SERVICE_VEHICLE_KINDS: readonly ServiceVehicleKind[] =
    Object.freeze([
        'service-car',
        'dump-truck',
        'road-roller',
        'line-marker',
        'aerial-platform',
    ]);

type Vector = readonly [x: number, y: number, z: number];

const ORANGE: string = sceneColors.depotAccent;
const LIGHT: string = sceneColors.serviceVehicleLight;
const DARK: string = sceneColors.serviceVehicleDark;
const METAL: string = sceneColors.depotDoor;
const GLASS: string = sceneColors.background;
const BEACON: string = sceneColors.serviceVehicleBeacon;

const WHEEL_SEGMENTS: number = 10;
const DRUM_SEGMENTS: number = 16;

const geometries: Map<ServiceVehicleKind, BufferGeometry> = new Map();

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
 * Material shared by all road service vehicles. Colours come from vertices.
 */
export const serviceVehicleMaterial: MeshStandardMaterial =
    new MeshStandardMaterial({ roughness: 0.65, vertexColors: true });

/**
 * Returns the shared geometry of a vehicle.
 *
 * The front faces positive x, as for ordinary vehicles. The origin is on the
 * road surface below the centre. One geometry with one material is ready for
 * an `InstancedMesh`. Do not dispose or change it.
 */
export function getServiceVehicleGeometry(
    kind: ServiceVehicleKind,
): BufferGeometry {
    const existing: BufferGeometry | undefined = geometries.get(kind);
    if (existing !== undefined) return existing;

    const parts: readonly BufferGeometry[] = PART_FACTORIES[kind]();
    const geometry: BufferGeometry = mergeGeometries([...parts]);
    parts.forEach((part) => part.dispose());
    geometry.computeBoundingSphere();
    geometries.set(kind, geometry);

    return geometry;
}

function createServiceCarParts(): readonly BufferGeometry[] {
    return [
        ...wheels([-0.24, 0.24], 0.055, 0.335),
        box(LIGHT, [0.76, 0.1, 0.32], [0, 0.09, 0]),
        box(ORANGE, [0.765, 0.03, 0.325], [0, 0.085, 0]),
        // A tall cabin with a cargo area separates it from an ordinary sedan.
        box(LIGHT, [0.46, 0.1, 0.28], [-0.12, 0.19, 0]),
        box(GLASS, [0.47, 0.055, 0.24], [-0.12, 0.195, 0]),
        box(GLASS, [0.3, 0.055, 0.285], [-0.06, 0.195, 0]),
        box(ORANGE, [0.18, 0.012, 0.26], [0.27, 0.144, 0]),
        ...beacon([-0.04, 0.24, 0], 0.16),
        ...lights(0.38, 0.12, 0.32),
        ...tailLights(-0.38, 0.12, 0.32),
    ];
}

function createDumpTruckParts(): readonly BufferGeometry[] {
    return [
        ...wheels([-0.36, -0.22, 0.32], 0.06, 0.35),
        box(DARK, [0.98, 0.05, 0.22], [0, 0.09, 0]),
        ...truckCabin(0.36),
        ...tailLights(-0.49, 0.095, 0.3),
        // The open body slopes up at the tailgate.
        box(ORANGE, [0.62, 0.03, 0.36], [-0.17, 0.14, 0]),
        box(ORANGE, [0.62, 0.15, 0.025], [-0.17, 0.21, 0.1725]),
        box(ORANGE, [0.62, 0.15, 0.025], [-0.17, 0.21, -0.1725]),
        box(ORANGE, [0.025, 0.21, 0.36], [0.14, 0.24, 0]),
        box(ORANGE, [0.025, 0.13, 0.36], [-0.48, 0.2, 0], 0.2),
        ...[-0.36, -0.17, 0.02].flatMap((x) => [
            box(LIGHT, [0.025, 0.15, 0.012], [x, 0.21, 0.186]),
            box(LIGHT, [0.025, 0.15, 0.012], [x, 0.21, -0.186]),
        ]),
        box(METAL, [0.58, 0.06, 0.32], [-0.17, 0.185, 0]),
    ];
}

function createRoadRollerParts(): readonly BufferGeometry[] {
    return [
        cylinder(METAL, 0.1, 0.27, [0.2, 0.1, 0], DRUM_SEGMENTS),
        cylinder(METAL, 0.1, 0.27, [-0.2, 0.1, 0], DRUM_SEGMENTS),
        // Frames hold both drums from the sides.
        ...[-0.147, 0.147].flatMap((z) => [
            box(DARK, [0.12, 0.045, 0.02], [0.2, 0.12, z]),
            box(DARK, [0.12, 0.045, 0.02], [-0.2, 0.12, z]),
        ]),
        box(ORANGE, [0.2, 0.09, 0.3], [0.19, 0.225, 0]),
        box(ORANGE, [0.2, 0.07, 0.3], [-0.19, 0.215, 0]),
        box(DARK, [0.2, 0.1, 0.22], [0, 0.15, 0]),
        box(DARK, [0.07, 0.03, 0.12], [-0.08, 0.265, 0]),
        box(DARK, [0.02, 0.08, 0.12], [-0.12, 0.31, 0]),
        box(DARK, [0.02, 0.09, 0.02], [0.06, 0.29, 0], 0.35),
        // Four posts and a roof.
        ...[-0.13, 0.13].flatMap((z) => [
            box(DARK, [0.014, 0.2, 0.014], [0.1, 0.35, z]),
            box(DARK, [0.014, 0.2, 0.014], [-0.16, 0.34, z]),
        ]),
        box(LIGHT, [0.34, 0.02, 0.3], [-0.03, 0.455, 0]),
        ...beacon([-0.03, 0.465, 0], 0.05),
        ...lights(0.29, 0.225, 0.26),
    ];
}

function createLineMarkerParts(): readonly BufferGeometry[] {
    return [
        ...wheels([-0.26, 0.28], 0.055, 0.32),
        box(DARK, [0.84, 0.05, 0.22], [0, 0.085, 0]),
        ...truckCabin(0.3, 0.32),
        ...tailLights(-0.42, 0.13, 0.32),
        box(ORANGE, [0.54, 0.04, 0.33], [-0.15, 0.13, 0]),
        // Paint tanks for white and yellow lines.
        cylinder(LIGHT, 0.065, 0.13, [0.03, 0.215, 0.08], DRUM_SEGMENTS, 'y'),
        cylinder(
            sceneColors.serviceVehiclePaint,
            0.065,
            0.13,
            [0.03, 0.215, -0.08],
            DRUM_SEGMENTS,
            'y',
        ),
        box(METAL, [0.14, 0.09, 0.26], [-0.14, 0.195, 0]),
        // The operator sits at the back above the spray carriage.
        box(DARK, [0.07, 0.03, 0.1], [-0.29, 0.18, 0]),
        box(DARK, [0.02, 0.09, 0.1], [-0.33, 0.21, 0]),
        box(METAL, [0.03, 0.03, 0.4], [-0.44, 0.09, 0]),
        ...[-0.18, 0.18].flatMap((z) => [
            box(ORANGE, [0.06, 0.07, 0.05], [-0.44, 0.06, z]),
            cylinder(DARK, 0.022, 0.02, [-0.475, 0.022, z], WHEEL_SEGMENTS),
        ]),
        // An arrow board warns following traffic.
        box(DARK, [0.02, 0.13, 0.24], [-0.4, 0.29, 0]),
        ...[-0.07, 0, 0.07].map((z) =>
            box(BEACON, [0.01, 0.03, 0.03], [-0.413, 0.3, z]),
        ),
    ];
}

function createAerialPlatformParts(): readonly BufferGeometry[] {
    return [
        ...wheels([-0.34, 0.36], 0.06, 0.35),
        box(DARK, [1.08, 0.05, 0.22], [0, 0.09, 0]),
        ...truckCabin(0.4),
        ...tailLights(-0.54, 0.095, 0.3),
        box(ORANGE, [0.72, 0.09, 0.36], [-0.17, 0.155, 0]),
        box(LIGHT, [0.725, 0.02, 0.365], [-0.17, 0.155, 0]),
        // Folded stabilisers.
        ...[-0.185, 0.185].flatMap((z) => [
            box(METAL, [0.04, 0.1, 0.02], [0.12, 0.12, z]),
            box(METAL, [0.04, 0.1, 0.02], [-0.48, 0.12, z]),
        ]),
        cylinder(DARK, 0.09, 0.05, [-0.3, 0.225, 0], DRUM_SEGMENTS, 'y'),
        box(ORANGE, [0.1, 0.14, 0.09], [-0.3, 0.31, 0]),
        // The boom rises over the cabin, with the bucket in front of it.
        box(LIGHT, [0.86, 0.055, 0.055], [0.1, 0.42, 0], 0.13),
        box(METAL, [0.2, 0.035, 0.035], [0.57, 0.482, 0], 0.13),
        box(ORANGE, [0.13, 0.015, 0.2], [0.68, 0.42, 0]),
        ...[-0.095, 0.095].map((z) =>
            box(ORANGE, [0.13, 0.1, 0.012], [0.68, 0.47, z]),
        ),
        ...[0.62, 0.74].map((x) =>
            box(ORANGE, [0.012, 0.1, 0.2], [x, 0.47, 0]),
        ),
    ];
}

/** Creates the cabin, beacon, and lamps shared by the trucks. */
function truckCabin(x: number, width: number = 0.36): BufferGeometry[] {
    return [
        box(LIGHT, [0.24, 0.2, width], [x, 0.2, 0]),
        box(ORANGE, [0.245, 0.04, width + 0.005], [x, 0.13, 0]),
        box(GLASS, [0.02, 0.08, width * 0.86], [x + 0.115, 0.235, 0]),
        box(GLASS, [0.12, 0.07, width + 0.005], [x + 0.03, 0.24, 0]),
        ...beacon([x - 0.03, 0.3, 0], width * 0.5),
        ...lights(x + 0.12, 0.13, width),
    ];
}

/** Creates an orange beacon on a dark bar across the roof. */
function beacon([x, y, z]: Vector, barWidth: number): BufferGeometry[] {
    return [
        box(DARK, [0.05, 0.012, barWidth], [x, y + 0.006, z]),
        cylinder(BEACON, 0.026, 0.04, [x, y + 0.032, z], WHEEL_SEGMENTS, 'y'),
    ];
}

function lights(
    x: number,
    y: number,
    width: number,
    color: string = sceneColors.vehicleFront,
): BufferGeometry[] {
    return [-1, 1].map((side) =>
        box(color, [0.02, 0.03, 0.06], [x, y, side * (width / 2 - 0.045)]),
    );
}

function tailLights(x: number, y: number, width: number): BufferGeometry[] {
    return lights(x, y, width, sceneColors.roadRemoval);
}

function wheels(
    axles: readonly number[],
    radius: number,
    width: number,
): BufferGeometry[] {
    const thickness: number = 0.05;

    return axles.flatMap((x) =>
        [-1, 1].map((side) =>
            cylinder(
                DARK,
                radius,
                thickness,
                [x, radius, (side * (width - thickness)) / 2],
                WHEEL_SEGMENTS,
            ),
        ),
    );
}

/** Creates a box; a positive pitch raises its front. */
function box(
    color: string,
    size: Vector,
    center: Vector,
    pitchRadians: number = 0,
): BufferGeometry {
    return paint(
        new BoxGeometry(...size).rotateZ(pitchRadians).translate(...center),
        color,
    );
}

/** Creates a cylinder along the wheel axis by default, or upright. */
function cylinder(
    color: string,
    radius: number,
    length: number,
    center: Vector,
    segments: number,
    axis: 'y' | 'z' = 'z',
): BufferGeometry {
    const geometry: BufferGeometry = new CylinderGeometry(
        radius,
        radius,
        length,
        segments,
    );
    if (axis === 'z') geometry.rotateX(Math.PI / 2);

    return paint(geometry.translate(...center), color);
}

function paint(geometry: BufferGeometry, value: string): BufferGeometry {
    const { b, g, r }: Color = new Color(value);
    const vertexCount: number = geometry.getAttribute('position').count;

    geometry.deleteAttribute('uv');
    geometry.setAttribute(
        'color',
        new Float32BufferAttribute(
            Array.from({ length: vertexCount }, () => [r, g, b]).flat(),
            3,
        ),
    );

    return geometry;
}
