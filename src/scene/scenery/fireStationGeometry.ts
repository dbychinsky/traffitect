import type { BufferGeometry } from 'three';
import { FIRE_STATION_GATES_X } from '#/scenery/fireStationLayout';
import { TOWN_NAME } from '#/scenery/townName';
import {
    assembleModel,
    block,
    box,
    cylinder,
    hull,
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
const SLOPE: number = GABLE_RISE / WALL_HALF_WIDTH;
const ROOF_ANGLE: number = Math.atan(SLOPE);
const RIDGE_Y: number = WALL_HEIGHT + GABLE_RISE;
const GATES_X: number = 1.39;
const PORCH_X: number = -1.35;
const COLUMN_X: readonly number[] = [-2.55, -1.75, -0.95, -0.17];
const SIGN_X: number = 0.15;
const SIGN_LINES: readonly (readonly [text: string, height: number])[] = [
    [TOWN_NAME.toUpperCase(), 1.36],
    ['FIRE DEPARTMENT', 1.24],
    ['STATION 1', 1.12],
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
        block(
            BRICK,
            [WALL_HALF_WIDTH * 2, WALL_HEIGHT, depth],
            [0, WALL_HEIGHT / 2, MIDDLE_Z],
        ),
        // Concrete base and a light cornice, as on the other public buildings.
        block(
            CONCRETE,
            [WALL_HALF_WIDTH * 2 + 0.03, 0.1, depth + 0.03],
            [0, 0.08, MIDDLE_Z],
        ),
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
        ...[-1.8, -0.6, 0.6, 1.8].flatMap((x) =>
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
    const surfaceY: number = RIDGE_Y - SLOPE * middleX + ROOF_THICKNESS / 2;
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
                    [x, surfaceY - 0.035, front + 0.02],
                    angle,
                ),
            ];
        }),
        block(SEAM, [0.1, 0.05, back - front], [0, RIDGE_Y + 0.07, 0.22]),
        ...[-1.4, 1.2].map((x) =>
            cylinder(
                METAL,
                0.07,
                0.14,
                [x, RIDGE_Y - SLOPE * Math.abs(x) + 0.12, 1.1],
                10,
                'y',
            ),
        ),
    ];
}

/** Creates a canopy whose front edge is lower than the one at the wall. */
function createCanopy(x: number, y: number, width: number): Parts {
    const depth: number = 0.5;
    const tilt: number = 0.3;
    const z: number = FRONT_Z - 0.22;

    return [
        box(ROOF, [width, 0.05, depth], [0, 0, 0])
            .rotateX(-tilt)
            .translate(x, y, z),
        box(
            TRIM,
            [width, 0.035, 0.025],
            [
                x,
                y - (Math.sin(tilt) * depth) / 2,
                z - (Math.cos(tilt) * depth) / 2,
            ],
        ),
    ];
}

function createGates(): Parts {
    return [
        ...FIRE_STATION_GATES_X.flatMap((x) => [
            box(TRIM, [1.04, 0.82, 0.02], [x, 0.41, FRONT_Z - 0.004]),
            box(DOOR, [0.96, 0.74, 0.03], [x, 0.4, FRONT_Z - 0.012]),
            // Sections of a gate that rolls up.
            ...[0.2, 0.35, 0.66].map((y) =>
                box(METAL, [0.96, 0.012, 0.04], [x, y, FRONT_Z - 0.012]),
            ),
            box(TRIM, [0.88, 0.2, 0.04], [x, 0.51, FRONT_Z - 0.012]),
            ...[-0.31, -0.105, 0.105, 0.31].flatMap((offset) => [
                box(
                    GLASS,
                    [0.18, 0.16, 0.045],
                    [x + offset, 0.51, FRONT_Z - 0.012],
                ),
                ...createReflections([0.18, 0.16]).map((part) =>
                    part.translate(x + offset, 0.51, FRONT_Z - 0.012),
                ),
            ]),
        ]),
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

/** Creates the name on the gable and a yellow sign of a safe place. */
function createSign(): Parts {
    return [
        // Dark band behind the name, as at the police station.
        box(BAND, [1.14, 0.42, 0.02], [SIGN_X, 1.24, FRONT_Z - 0.002]),
        ...SIGN_LINES.flatMap(([text, height]) =>
            createLettering(
                text,
                [SIGN_X, height, FRONT_Z - 0.014],
                1.06,
                LETTERING,
            ),
        ),
        box(YELLOW, [0.15, 0.15, 0.02], [0, 0, 0], Math.PI / 4).translate(
            -1.25,
            1.13,
            FRONT_Z - 0.006,
        ),
    ];
}
