import { Matrix4, type BufferGeometry } from 'three';
import { assembleModel, block, box, cylinder } from '#/scene/models/modelParts';
import { sceneColors } from '#/shared/theme/colors';

/**
 * Names the portable objects of a road work zone.
 */
export type WorkZoneObjectKind =
    'road-work-sign' | 'striped-barricade' | 'traffic-cone' | 'warning-beacon';

const ORANGE: string = sceneColors.serviceVehicleBeacon;
const WHITE: string = sceneColors.serviceVehicleLight;
const DARK: string = sceneColors.serviceVehicleDark;

const ROUND_SEGMENTS: number = 12;
const STRIPE_COUNT: number = 8;
const STRIPE_WIDTH: number = 0.05;
/** Centre of the diamond face of the sign above the ground. */
const SIGN_CENTER_Y: number = 0.27;

/** Centre of the beacon lens above the ground. */
export const BEACON_LENS_Y: number = 0.062;
export const BEACON_LENS_RADIUS: number = 0.026;
export const BEACON_LENS_HEIGHT: number = 0.044;

const geometries: Map<WorkZoneObjectKind, BufferGeometry> = new Map();

const PART_FACTORIES: Readonly<
    Record<WorkZoneObjectKind, () => readonly BufferGeometry[]>
> = {
    'road-work-sign': createRoadWorkSignParts,
    'striped-barricade': createStripedBarricadeParts,
    'traffic-cone': createTrafficConeParts,
    'warning-beacon': createWarningBeaconParts,
};

/**
 * Returns the shared geometry of a work zone object.
 *
 * The front faces positive x, as for vehicles. The origin is on the ground
 * below the centre. Colours come from vertices, so one geometry with
 * `miniatureMaterial` is ready for an `InstancedMesh`. Do not dispose or
 * change it.
 */
export function getWorkZoneObjectGeometry(
    kind: WorkZoneObjectKind,
): BufferGeometry {
    const existing: BufferGeometry | undefined = geometries.get(kind);
    if (existing !== undefined) return existing;

    const geometry: BufferGeometry = createWorkZoneObjectGeometry(kind);
    geometries.set(kind, geometry);

    return geometry;
}

/** Creates a new geometry, for a model that contains the object as a part. */
export function createWorkZoneObjectGeometry(
    kind: WorkZoneObjectKind,
): BufferGeometry {
    return assembleModel(PART_FACTORIES[kind]());
}

function createTrafficConeParts(): readonly BufferGeometry[] {
    return [
        block(ORANGE, [0.13, 0.02, 0.13], [0, 0.01, 0]),
        coneRing(ORANGE, 0.02, 0.07, 0.05, 0.037),
        coneRing(WHITE, 0.07, 0.115, 0.037, 0.026),
        coneRing(ORANGE, 0.115, 0.178, 0.026, 0.013),
    ];
}

function createStripedBarricadeParts(): readonly BufferGeometry[] {
    const legZ: number = (STRIPE_COUNT * STRIPE_WIDTH) / 2 - 0.05;

    return [
        // Two A-frames carry the rails.
        ...[-legZ, legZ].flatMap((z) =>
            [-1, 1].map((side) =>
                box(
                    WHITE,
                    [0.014, 0.2, 0.02],
                    [side * 0.028, 0.098, z],
                    side * 0.28,
                ),
            ),
        ),
        ...stripedRail(0.165),
        ...stripedRail(0.085),
    ];
}

/** Creates an orange diamond with a black border and a digging worker. */
function createRoadWorkSignParts(): readonly BufferGeometry[] {
    return [
        diamond(DARK, 0.2, 0.01, 0.012),
        diamond(ORANGE, 0.182, 0.01, 0.016),
        ...[
            // Head, back, legs, arms, shovel, and a heap of earth.
            symbol(0.024, 0.024, -0.012, 0.047, 0.4),
            symbol(0.022, 0.056, -0.002, 0.01, -0.5),
            symbol(0.014, 0.052, 0.006, -0.036, 0.2),
            symbol(0.014, 0.052, 0.028, -0.034, -0.3),
            symbol(0.012, 0.048, -0.026, 0.008, 0.9),
            symbol(0.008, 0.088, -0.036, -0.016, 0.5),
            symbol(0.042, 0.016, -0.05, -0.052, 0),
        ],
        // Portable stand.
        box(DARK, [0.012, 0.16, 0.014], [0, 0.09, 0]),
        box(DARK, [0.2, 0.012, 0.016], [0, 0.01, 0]),
        box(DARK, [0.016, 0.012, 0.24], [0, 0.01, 0]),
    ];
}

function createWarningBeaconParts(): readonly BufferGeometry[] {
    return [
        block(DARK, [0.075, 0.034, 0.075], [0, 0.017, 0]),
        cylinder(
            ORANGE,
            BEACON_LENS_RADIUS,
            BEACON_LENS_HEIGHT,
            [0, BEACON_LENS_Y - 0.004, 0],
            ROUND_SEGMENTS,
            'y',
        ),
        cylinder(DARK, 0.014, 0.006, [0, 0.083, 0], ROUND_SEGMENTS, 'y'),
    ];
}

function coneRing(
    color: string,
    bottom: number,
    top: number,
    bottomRadius: number,
    topRadius: number,
): BufferGeometry {
    return cylinder(
        color,
        bottomRadius,
        top - bottom,
        [0, (bottom + top) / 2, 0],
        ROUND_SEGMENTS,
        'y',
        topRadius,
    );
}

/** Creates a rail across the road with slanted orange and white stripes. */
function stripedRail(y: number): readonly BufferGeometry[] {
    // The top of each stripe moves along z by the height of the rail.
    const slant: Matrix4 = new Matrix4().makeShear(0, 0, 0, 1, 0, 0);

    return Array.from({ length: STRIPE_COUNT }, (_, index) =>
        box(
            index % 2 === 0 ? ORANGE : WHITE,
            [0.016, 0.05, STRIPE_WIDTH],
            [0, 0, 0],
        )
            .applyMatrix4(slant)
            .translate(0, y, (index - (STRIPE_COUNT - 1) / 2) * STRIPE_WIDTH),
    );
}

function diamond(
    color: string,
    size: number,
    thickness: number,
    x: number,
): BufferGeometry {
    return box(color, [thickness, size, size], [0, 0, 0])
        .rotateX(Math.PI / 4)
        .translate(x, SIGN_CENTER_Y, 0);
}

/** Creates a black part of the symbol on the front of the sign. */
function symbol(
    width: number,
    height: number,
    z: number,
    y: number,
    angleRadians: number,
): BufferGeometry {
    return box(DARK, [0.004, height, width], [0, 0, 0])
        .rotateX(angleRadians)
        .translate(0.023, SIGN_CENTER_Y + y, z);
}
