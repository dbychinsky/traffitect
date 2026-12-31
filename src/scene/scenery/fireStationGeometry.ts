import { SphereGeometry, type BufferGeometry } from 'three';
import {
    FIRE_STATION_GATE_WIDTH,
    FIRE_STATION_GATES_X,
} from '#/scenery/fireStationLayout';
import { TOWN_NAME } from '#/scenery/townName';
import {
    assembleModel,
    block,
    box,
    cylinder,
    hull,
    paint,
} from '#/scene/models/modelParts';
import {
    createReflections,
    createWindow,
} from '#/scene/scenery/buildingWindows';
import { createLettering } from '#/scene/scenery/signLettering';
import { sceneColors } from '#/shared/theme/colors';

/*
 * The front faces negative z. One wide gable roof covers two gates on the
 * positive x side and the porch of the offices on the negative x side, which is
 * the left and the right of a reader in front of the station.
 */

type Parts = readonly BufferGeometry[];

const {
    fireStationDoor: DOOR,
    fireStationRoof: ROOF,
    fireStationSeam: SEAM,
    policeLettering: LETTERING,
    sceneryBrick: BRICK,
    sceneryConcrete: CONCRETE,
    sceneryGlass: GLASS,
    sceneryTrim: TRIM,
    sceneryWoodDark: WOOD,
    roadSignRed: RED,
    serviceVehicleDark: BAND,
    trafficSignalYellow: YELLOW,
    vehicleChrome: METAL,
} = sceneColors;

const WALL_HALF_WIDTH: number = 2.65;
/** The canopies in front of this wall end inside the footprint. */
const FRONT_Z: number = -1.35;
const BACK_Z: number = 1.82;
const MIDDLE_Z: number = (FRONT_Z + BACK_Z) / 2;
const WALL_HEIGHT: number = 0.95;
const GABLE_RISE: number = 0.7;
const ROOF_HALF_WIDTH: number = 2.79;
const ROOF_THICKNESS: number = 0.06;
/** Keeps the lower roof faces clear of the sloping gable faces. */
const ROOF_CLEARANCE: number = 0.02;
const SLOPE: number = GABLE_RISE / WALL_HALF_WIDTH;
const ROOF_ANGLE: number = Math.atan(SLOPE);
const RIDGE_Y: number = WALL_HEIGHT + GABLE_RISE;
const GATES_X: number = 1.39;
const PORCH_X: number = -1.35;
const CANOPY_DEPTH: number = 0.5;
const CANOPY_TILT: number = 0.3;
const COLUMN_X: readonly number[] = [-2.55, -1.75, -0.95, -0.17];
/* The emblem and the board stand side by side in the middle of the gable. */
const SIGN_Y: number = 1.265;
const BOARD_X: number = 0.17;
const BOARD_WIDTH: number = 1.1;
const BOARD_HEIGHT: number = 0.27;
const HELMET_X: number = -0.58;
const SIGN_LINES: readonly (readonly [text: string, height: number])[] = [
    [TOWN_NAME.toUpperCase(), SIGN_Y + 0.06],
    ['FIRE DEPARTMENT', SIGN_Y - 0.06],
];

/** Creates a brick fire station with a red roof, two gates, and a porch. */
export function createFireStation(): BufferGeometry {
    return assembleModel([
        ...createWalls(),
        ...createRoof(),
        ...createGates(),
        ...createPorch(),
        ...createSign(),
    ]);
}

function createWalls(): Parts {
    const depth: number = BACK_Z - FRONT_Z;

    return [
        block(CONCRETE, [5.58, 0.04, 3.76], [0, 0.02, 0]),
        ...[0.32, 1.39, 2.46].map((x) =>
            box(TRIM, [0.025, 0.01, 2.4], [x, 0.045, 0.2]),
        ),
        // The office remains enclosed; the two bays are open front to back.
        block(
            BRICK,
            [2.95, WALL_HEIGHT, depth],
            [-1.175, WALL_HEIGHT / 2, MIDDLE_Z],
        ),
        block(
            BRICK,
            [0.12, WALL_HEIGHT, depth],
            [2.59, WALL_HEIGHT / 2, MIDDLE_Z],
        ),
        ...[FRONT_Z, BACK_Z].flatMap((z) => [
            block(BRICK, [2.35, 0.13, 0.12], [1.475, 0.885, z]),
            block(BRICK, [0.12, 0.82, 0.12], [1.39, 0.41, z]),
        ]),
        block(
            TRIM,
            [WALL_HALF_WIDTH * 2 + 0.03, 0.035, depth + 0.03],
            [0, WALL_HEIGHT - 0.02, MIDDLE_Z],
        ),
        // The gables at the front and the back.
        hull(
            BRICK,
            {
                maxX: WALL_HALF_WIDTH,
                minX: -WALL_HALF_WIDTH,
                width: depth,
                y: WALL_HEIGHT,
            },
            { maxX: 0.01, minX: -0.01, width: depth, y: RIDGE_Y },
            0,
        ).translate(0, 0, MIDDLE_Z),
        ...[-1, 1].flatMap((side) =>
            [-0.55, 0.35, 1.25].flatMap((z) =>
                createWindow(
                    [side * WALL_HALF_WIDTH, 0.48, z],
                    'side',
                    [0.56, 0.32],
                ),
            ),
        ),
        ...[-1.8, -0.6].flatMap((x) =>
            createWindow([x, 0.48, BACK_Z], 'street', [0.56, 0.32]),
        ),
        // Rain pipes at the corners.
        ...[-1, 1].flatMap((side) =>
            [FRONT_Z, BACK_Z].map((z) =>
                box(
                    METAL,
                    [0.035, WALL_HEIGHT, 0.035],
                    [side * WALL_HALF_WIDTH, WALL_HEIGHT / 2, z],
                ),
            ),
        ),
    ];
}

/** Creates a metal roof with seams, a white edge, and two vents. */
function createRoof(): Parts {
    const length: number = ROOF_HALF_WIDTH / Math.cos(ROOF_ANGLE);
    const middleX: number = ROOF_HALF_WIDTH / 2;
    const surfaceY: number =
        RIDGE_Y - SLOPE * middleX + ROOF_THICKNESS / 2 + ROOF_CLEARANCE;
    const back: number = 1.89;
    const front: number = FRONT_Z - 0.1;
    const seams: readonly number[] = Array.from(
        { length: 11 },
        (_, index) => front + 0.18 + index * 0.29,
    );

    return [
        ...[-1, 1].flatMap((side) => {
            const x: number = side * middleX;
            const angle: number = -side * ROOF_ANGLE;

            return [
                box(
                    ROOF,
                    [length, ROOF_THICKNESS, back - front],
                    [x, surfaceY, (front + back) / 2],
                    angle,
                ),
                ...seams.map((z) =>
                    box(
                        SEAM,
                        [length, 0.014, 0.022],
                        [x, surfaceY + 0.036, z],
                        angle,
                    ),
                ),
                box(
                    TRIM,
                    [length, 0.055, 0.04],
                    [x, surfaceY - 0.035, front - 0.015],
                    angle,
                ),
            ];
        }),
        block(
            SEAM,
            [0.1, 0.05, back - front],
            [0, RIDGE_Y + 0.07 + ROOF_CLEARANCE, 0.22],
        ),
        ...[-1.4, 1.2].map((x) =>
            cylinder(
                METAL,
                0.07,
                0.14,
                [x, RIDGE_Y - SLOPE * Math.abs(x) + 0.12 + ROOF_CLEARANCE, 1.1],
                10,
                'y',
            ),
        ),
    ];
}

/**
 * Creates a metal canopy whose front edge is lower than the one at the wall, with
 * seams, a snow guard, a gutter, edges at both ends, and flashing at the wall.
 */
function createCanopy(x: number, y: number, width: number): Parts {
    const z: number = FRONT_Z - 0.22;
    const rise: number = (Math.sin(CANOPY_TILT) * CANOPY_DEPTH) / 2;
    const run: number = (Math.cos(CANOPY_TILT) * CANOPY_DEPTH) / 2;
    const seamCount: number = Math.round(width / 0.28);
    /** Places a part given on the flat canopy onto its slope. */
    const slope = (part: BufferGeometry): BufferGeometry =>
        part.rotateX(-CANOPY_TILT).translate(x, y, z);

    return [
        slope(box(ROOF, [width, 0.05, CANOPY_DEPTH], [0, 0, 0])),
        ...Array.from({ length: seamCount - 1 }, (_, index) =>
            slope(
                box(
                    SEAM,
                    [0.022, 0.018, CANOPY_DEPTH - 0.02],
                    [((index + 1) * width) / seamCount - width / 2, 0.032, 0],
                ),
            ),
        ),
        slope(
            box(
                METAL,
                [width - 0.08, 0.016, 0.018],
                [0, 0.048, -CANOPY_DEPTH * 0.3],
            ),
        ),
        ...[-1, 1].map((side) =>
            slope(
                box(
                    TRIM,
                    [0.035, 0.07, CANOPY_DEPTH + 0.02],
                    [(side * width) / 2, 0.005, 0],
                ),
            ),
        ),
        // Gutter along the front edge and flashing where the wall begins.
        box(METAL, [width + 0.04, 0.045, 0.05], [x, y - rise - 0.012, z - run]),
        box(TRIM, [width, 0.04, 0.02], [x, y + rise + 0.02, z + run - 0.01]),
    ];
}

function createGates(): Parts {
    return [
        ...[FRONT_Z, BACK_Z].flatMap((z) =>
            FIRE_STATION_GATES_X.flatMap((x) => [
                box(TRIM, [1.04, 0.04, 0.08], [x, 0.82, z]),
                ...[-0.5, 0.5].map((offset) =>
                    box(TRIM, [0.04, 0.82, 0.08], [x + offset, 0.41, z]),
                ),
                box(DOOR, [FIRE_STATION_GATE_WIDTH, 0.08, 0.15], [x, 0.88, z]),
            ]),
        ),
        ...createCanopy(GATES_X, 0.91, 2.5),
    ];
}

/** Creates the porch of the offices with its columns, door, and windows. */
function createPorch(): Parts {
    return [
        block(CONCRETE, [2.6, 0.07, 0.46], [PORCH_X, 0.035, FRONT_Z - 0.23]),
        ...COLUMN_X.map((x) =>
            box(BRICK, [0.08, 0.66, 0.08], [x, 0.36, FRONT_Z - 0.42]),
        ),
        ...createCanopy(PORCH_X, 0.76, 2.55),
        // Water from the gutter runs down beside the outer column.
        box(METAL, [0.028, 0.66, 0.028], [-2.63, 0.35, FRONT_Z - 0.45]),
        ...createEntrance(-0.56),
        ...[-1.35, -2.15].flatMap((x) =>
            createWindow([x, 0.41, FRONT_Z], 'street', [0.54, 0.34]),
        ),
    ];
}

/** Creates a glass door with two leaves and their handles. */
function createEntrance(x: number): Parts {
    const z: number = FRONT_Z - 0.004;

    return [
        box(TRIM, [0.52, 0.62, 0.02], [x, 0.31, z]),
        ...[-1, 1].flatMap((side) => [
            box(GLASS, [0.21, 0.54, 0.035], [x + side * 0.12, 0.31, z]),
            ...createReflections([0.21, 0.54]).map((part) =>
                part.translate(x + side * 0.12, 0.31, z),
            ),
            box(METAL, [0.014, 0.11, 0.07], [x + side * 0.035, 0.3, z]),
        ]),
    ];
}

/** Creates the framed name on the gable with a fire helmet beside it. */
function createSign(): Parts {
    return [
        box(
            YELLOW,
            [BOARD_WIDTH + 0.05, BOARD_HEIGHT + 0.05, 0.016],
            [BOARD_X, SIGN_Y, FRONT_Z - 0.001],
        ),
        box(
            BAND,
            [BOARD_WIDTH, BOARD_HEIGHT, 0.028],
            [BOARD_X, SIGN_Y, FRONT_Z - 0.002],
        ),
        ...SIGN_LINES.flatMap(([text, height]) =>
            createLettering(
                text,
                [BOARD_X, height, FRONT_Z - 0.018],
                1.02,
                LETTERING,
            ),
        ),
        ...createEmblem(HELMET_X, SIGN_Y, FRONT_Z),
    ];
}

/**
 * Creates the emblem on a wall that faces negative z: a red fire helmet with a
 * golden shield before two crossed axes. It is flat, so that it keeps its place
 * beside the name when seen from above.
 */
function createEmblem(x: number, y: number, wallZ: number): Parts {
    const brimY: number = y - 0.075;
    const axes: Parts = [-1, 1].flatMap((side) => {
        const tilt: number = side * 0.68;
        /** Places a part of an upright axe across the middle of the emblem. */
        const lean = (part: BufferGeometry): BufferGeometry =>
            part.rotateZ(tilt).translate(x, y, wallZ - 0.014);

        return [
            lean(box(WOOD, [0.028, 0.37, 0.018], [0, 0, 0])),
            lean(box(METAL, [0.085, 0.06, 0.024], [side * -0.03, 0.155, 0])),
        ];
    });

    return [
        ...axes,
        // A rounded dome on a wide brim.
        paint(
            new SphereGeometry(1, 14, 7, 0, 2 * Math.PI, 0, Math.PI / 2)
                .scale(0.125, 0.165, 0.07)
                .translate(x, brimY, wallZ - 0.03),
            RED,
        ),
        cylinder(RED, 0.175, 0.026, [0, 0, 0], 18, 'y')
            .scale(1, 1, 0.4)
            .translate(x, brimY, wallZ - 0.06),
        block(BAND, [0.245, 0.022, 0.012], [x, brimY + 0.025, wallZ - 0.096]),
        cylinder(
            YELLOW,
            0.022,
            0.035,
            [x, brimY + 0.175, wallZ - 0.04],
            8,
            'y',
        ),
        // Shield with its number.
        box(YELLOW, [0.09, 0.08, 0.014], [x, brimY + 0.1, wallZ - 0.103]),
        box(YELLOW, [0.064, 0.064, 0.012], [0, 0, 0], Math.PI / 4).translate(
            x,
            brimY + 0.062,
            wallZ - 0.101,
        ),
        ...createLettering('1', [0, 0, 0], 0.1, BAND).map((part) =>
            part.translate(x, brimY + 0.09, wallZ - 0.112),
        ),
    ];
}
