import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
    assembleModel,
    block,
    box,
    cylinder,
    foliage,
    getModelDetail,
} from '#/scene/models/modelParts';
import { createBush, flat } from '#/scene/scenery/groundGeometry';
import {
    createArrow,
    createNoParkingZone,
    createWheelchairSymbol,
} from '#/scene/scenery/parkingMarkings';
import { createPlazaPaving, type Area } from '#/scene/scenery/plazaPaving';
import { createShoppingCenterBuilding } from '#/scene/scenery/shoppingCenterBuilding';
import {
    createSignBoard,
    placeOnWall,
    type Facing,
} from '#/scene/scenery/shoppingCenterFacade';
import { createLettering } from '#/scene/scenery/signLettering';
import { createBench, createStreetLamp } from '#/scene/scenery/streetFurniture';
import {
    SHOPPING_CENTER_AISLE_Z,
    SHOPPING_CENTER_BUILDING,
    SHOPPING_CENTER_DEPTH,
    SHOPPING_CENTER_SPACE_DEPTH,
    SHOPPING_CENTER_SPACE_WIDTH,
    SHOPPING_CENTER_SPACES,
    SHOPPING_CENTER_WALKWAY_HALF_WIDTH,
    SHOPPING_CENTER_WIDTH,
} from '#/scenery/shoppingCenterLayout';
import { sceneColors } from '#/shared/theme/colors';

/*
 * The front faces negative z. The building stands at the corner of the main
 * street and a side street on the negative x side. Lawns and a walkway lie before
 * the shops, and a promenade beside the building leads to the parking behind it.
 */

type Parts = readonly BufferGeometry[];

const {
    depotRoof: CONTAINER,
    foliageDark: LEAVES,
    foliageLight: LEAVES_LIGHT,
    foliageMapleGold: LEAVES_GOLD,
    foliageMapleOrange: LEAVES_ORANGE,
    foliageTrunk: WOOD,
    policeFascia: DARK,
    roadCurbTop: CURB,
    roadMarking: LINE,
    roadSignRed: AWNING_RED,
    sceneryAccessibleParking: ACCESSIBLE,
    sceneryBrick: BRICK,
    sceneryConcrete: CONCRETE,
    sceneryLawn: LAWN,
    sceneryLot: ASPHALT,
    scenerySand: PATH,
    scenerySoil: PLANTER,
    sceneryTrim: TRIM,
    serviceMetal: METAL,
    serviceVehiclePaint: HATCH,
} = sceneColors;

const EDGE_X: number = SHOPPING_CENTER_WIDTH / 2;
const EDGE_Z: number = SHOPPING_CENTER_DEPTH / 2;
const AISLE_HALF_WIDTH: number = 0.625;
const AISLE_FRONT: number = SHOPPING_CENTER_AISLE_Z - AISLE_HALF_WIDTH;
const AISLE_BACK: number = SHOPPING_CENTER_AISLE_Z + AISLE_HALF_WIDTH;
/** The walkway along the back of the building ends at the first row. */
const PARKING_FRONT: number = AISLE_FRONT - SHOPPING_CENTER_SPACE_DEPTH;
const PARKING_BACK: number = AISLE_BACK + SHOPPING_CENTER_SPACE_DEPTH;
/** Outer edge of the spaces in the rows with six of them. */
const ROW_EDGE_X: number =
    SHOPPING_CENTER_WALKWAY_HALF_WIDTH + 6 * SHOPPING_CENTER_SPACE_WIDTH;
/** The place for deliveries begins beside the accessible spaces. */
const SERVICE_LEFT: number =
    SHOPPING_CENTER_WALKWAY_HALF_WIDTH + 2 * SHOPPING_CENTER_SPACE_WIDTH + 0.06;
const OUTER_X: number = EDGE_X - 0.02;
const {
    back: WALL_BACK,
    front: WALL_FRONT,
    left: WALL_LEFT,
    right: WALL_RIGHT,
} = SHOPPING_CENTER_BUILDING;
/** The walkway along the shops begins here, behind the lawns. */
const WALKWAY_FRONT: number = -3.16;
/** Middle of the lawns between the street and the walkway. */
const LAWN_Z: number = (WALKWAY_FRONT - EDGE_Z) / 2;
/** Paths from the street to the doors between the pavilions. */
const FRONT_PATHS: readonly number[] = [-1.05, 1.78];
const FRONT_PATH_WIDTH: number = 0.56;
/** Left and right edge of each lawn; the terrace of the cafe is beside them. */
const FRONT_LAWNS: readonly (readonly [left: number, right: number])[] = [
    [-1.95, -1.36],
    [-0.74, 1.47],
    [2.09, OUTER_X],
];
/** Beds between the promenade and the side street. */
const PROMENADE_BEDS: readonly (readonly [front: number, back: number])[] = [
    [-2.3, -1.5],
    [-1.12, -0.32],
    [0.06, 0.86],
];

/**
 * Creates a two-storey shopping center with offices on a main street, with its
 * parking and the place for deliveries behind it.
 */
export function createShoppingCenter(): BufferGeometry {
    return mergeGeometries([
        ...createGround(),
        assembleModel([
            ...createWalkways(),
            ...createShoppingCenterBuilding(),
            ...createGardens(),
            ...createParkingDetails(),
            ...createPlazaFurniture(),
            ...createPromenade(),
            ...createServiceYard(),
        ]),
    ]);
}

function createGround(): Parts {
    const walkwayWidth: number = SHOPPING_CENTER_WALKWAY_HALF_WIDTH * 2;
    const front: number = -EDGE_Z + 0.02;

    return [
        flat(
            ASPHALT,
            [OUTER_X * 2, EDGE_Z - 0.02 - PARKING_FRONT],
            [0, (EDGE_Z - 0.02 + PARKING_FRONT) / 2],
        ),
        ...createPlazaPaving({
            back: WALL_FRONT + 0.1,
            front: WALKWAY_FRONT,
            left: -OUTER_X,
            right: OUTER_X,
        }),
        ...createPlazaPaving({
            back: WALKWAY_FRONT,
            front,
            left: -OUTER_X,
            right: FRONT_LAWNS[0][0],
        }),
        ...FRONT_PATHS.map((x) =>
            box(
                PATH,
                [FRONT_PATH_WIDTH, 0.05, WALKWAY_FRONT - front],
                [x, 0.031, (WALKWAY_FRONT + front) / 2],
            ),
        ),
        ...createPlazaPaving({
            back: AISLE_FRONT - 0.03,
            front: WALL_FRONT + 0.1,
            left: -OUTER_X,
            right: WALL_LEFT + 0.05,
        }),
        // The way from the far row, a crossing, and the zone before the ramp.
        flat(
            PATH,
            [walkwayWidth - 0.1, SHOPPING_CENTER_SPACE_DEPTH],
            [0, AISLE_BACK + SHOPPING_CENTER_SPACE_DEPTH / 2],
            'detail',
        ),
        ...[-0.2, 0, 0.2].map((x) =>
            flat(
                LINE,
                [0.09, AISLE_HALF_WIDTH * 2 - 0.1],
                [x, SHOPPING_CENTER_AISLE_Z],
                'detail',
            ),
        ),
        ...createNoParkingZone(
            [0, PARKING_FRONT + SHOPPING_CENTER_SPACE_DEPTH / 2],
            [walkwayWidth - 0.1, SHOPPING_CENTER_SPACE_DEPTH - 0.06],
            6,
        ),
        ...createSpaceMarkings(),
        // Traffic drives in from the side street on the right.
        ...createArrow([-3.5, SHOPPING_CENTER_AISLE_Z + 0.3], [1, 0]),
        ...createArrow([-3.4, SHOPPING_CENTER_AISLE_Z - 0.3], [-1, 0]),
        flat(
            LINE,
            [0.06, 0.5],
            [-EDGE_X + 0.14, SHOPPING_CENTER_AISLE_Z - 0.31],
            'detail',
        ),
        // The place before the gate for deliveries stays free.
        ...createNoParkingZone([2.45, 0.52], [0.96, 0.84], 9),
    ];
}

function createSpaceMarkings(): Parts {
    const lines: ReadonlyMap<string, readonly [x: number, z: number]> = new Map(
        SHOPPING_CENTER_SPACES.flatMap(({ x, z }) =>
            [-1, 1].map((side) => {
                const lineX: number =
                    x + (side * SHOPPING_CENTER_SPACE_WIDTH) / 2;

                // Neighbours share a line.
                return [
                    `${lineX.toFixed(2)}:${z.toFixed(2)}`,
                    [lineX, z],
                ] as const;
            }),
        ),
    );

    return [
        ...[...lines.values()].map((center) =>
            flat(LINE, [0.035, SHOPPING_CENTER_SPACE_DEPTH], center, 'detail'),
        ),
        ...SHOPPING_CENTER_SPACES.filter(
            ({ isAccessible }) => isAccessible,
        ).flatMap(({ x, z }) => [
            flat(
                ACCESSIBLE,
                [
                    SHOPPING_CENTER_SPACE_WIDTH - 0.08,
                    SHOPPING_CENTER_SPACE_DEPTH - 0.04,
                ],
                [x, z],
                'water',
            ),
            // Drivers read the sign from the aisle in front of the space.
            ...createWheelchairSymbol(0, 0).map((part) =>
                part.rotateY(-Math.PI / 2).translate(x, 0, z),
            ),
        ]),
    ];
}

/** Creates the walkway behind the building and the curbs of the parking. */
function createWalkways(): Parts {
    const left: number = WALL_LEFT + 0.02;
    const width: number = OUTER_X - left;
    const front: number = WALL_BACK - 0.05;
    const curbHeight: number = 0.07;
    const rightLength: number = EDGE_Z - 0.01 - front;
    const leftLength: number = EDGE_Z - 0.01 - AISLE_BACK;

    return [
        block(
            CONCRETE,
            [width, 0.06, PARKING_FRONT - front],
            [left + width / 2, 0.03, (PARKING_FRONT + front) / 2],
        ),
        block(
            CURB,
            [width, 0.066, 0.05],
            [left + width / 2, 0.033, PARKING_FRONT],
        ),
        // The terrace is a little higher than the lawn along the street.
        box(
            CONCRETE,
            [OUTER_X + FRONT_LAWNS[0][0], 0.052, 0.02],
            [(FRONT_LAWNS[0][0] - OUTER_X) / 2, 0.028, -EDGE_Z + 0.03],
        ),
        // Warning strip at the ramp.
        box(HATCH, [0.44, 0.012, 0.11], [0, 0.064, PARKING_FRONT - 0.09]),
        // The promenade ends with a curb at the row and at the aisle.
        block(
            CURB,
            [0.05, curbHeight, AISLE_FRONT - PARKING_FRONT],
            [
                WALL_LEFT + 0.03,
                curbHeight / 2,
                (AISLE_FRONT + PARKING_FRONT) / 2,
            ],
        ),
        block(
            CURB,
            [OUTER_X + WALL_LEFT + 0.05, curbHeight, 0.05],
            [
                (WALL_LEFT + 0.05 - OUTER_X) / 2,
                curbHeight / 2,
                AISLE_FRONT - 0.02,
            ],
        ),
        block(
            CURB,
            [0.06, curbHeight, rightLength],
            [EDGE_X - 0.03, curbHeight / 2, front + rightLength / 2],
        ),
        block(
            CURB,
            [0.06, curbHeight, leftLength],
            [-EDGE_X + 0.03, curbHeight / 2, AISLE_BACK + leftLength / 2],
        ),
        block(
            CURB,
            [SHOPPING_CENTER_WIDTH - 0.02, curbHeight, 0.06],
            [0, curbHeight / 2, EDGE_Z - 0.03],
        ),
    ];
}

/** Creates a lawn within a curb. */
function createLawn({ back, front, left, right }: Area): Parts {
    const width: number = right - left;
    const depth: number = back - front;
    const x: number = (left + right) / 2;
    const z: number = (front + back) / 2;

    return [
        block(CURB, [width, 0.075, depth], [x, 0.0375, z]),
        block(LAWN, [width - 0.07, 0.03, depth - 0.07], [x, 0.072, z]),
    ];
}

/** Creates the green edges of the parking and of the closed side. */
function createGardens(): Parts {
    const back: number = EDGE_Z - 0.02;
    const islandX: number = (OUTER_X + ROW_EDGE_X + 0.03) / 2;
    const sideX: number = (WALL_RIGHT + OUTER_X) / 2;

    return [
        ...createLawn({
            back,
            front: PARKING_BACK + 0.02,
            left: -OUTER_X,
            right: OUTER_X,
        }),
        ...Array.from({ length: 18 }, (_, index) =>
            createBush(-3.74 + index * 0.44, back - 0.16, index),
        ).flat(),
        ...[-2.6, -1.3, 0, 1.3, 2.6].flatMap((x, index) =>
            createTree(x, back - 0.3, ([0, 1, 2, 0, 1] as const)[index]),
        ),
        // Islands at both ends of the far row.
        ...[-1, 1].flatMap((side) => {
            const inner: number = side * (ROW_EDGE_X + 0.03);
            const outer: number = side * OUTER_X;

            return [
                ...createLawn({
                    back: PARKING_BACK + 0.02,
                    front: AISLE_BACK,
                    left: Math.min(inner, outer),
                    right: Math.max(inner, outer),
                }),
                ...createTree(side * islandX, AISLE_BACK + 0.62, 0),
                ...createBush(side * islandX, AISLE_BACK + 0.22, 1),
            ];
        }),
        // Bed along the closed side of the building.
        ...createLawn({
            back: WALL_BACK - 0.05,
            front: WALL_FRONT + 0.1,
            left: WALL_RIGHT + 0.04,
            right: OUTER_X,
        }),
        ...Array.from({ length: 6 }, (_, index) =>
            createBush(sideX, WALL_FRONT + 0.32 + index * 0.33, index),
        ).flat(),
    ];
}

/** Creates a small tree that fits on a parking island. */
function createTree(x: number, z: number, variant: 0 | 1 | 2): Parts {
    const [lower, upper] = (
        [
            [LEAVES, LEAVES_LIGHT],
            [LEAVES_ORANGE, LEAVES_GOLD],
            [LEAVES_GOLD, LEAVES_LIGHT],
        ] as const
    )[variant];

    return [
        cylinder(WOOD, 0.03, 0.46, [x, 0.29, z], 6, 'y', 0.022),
        foliage(lower, [0.44, 0.48, 0.46], [x, 0.68, z]),
        foliage(upper, [0.32, 0.34, 0.32], [x + 0.04, 0.88, z - 0.04]),
    ];
}

/** Creates wheel stops, lamps, and the sign at the entrance. */
function createParkingDetails(): Parts {
    return [
        ...SHOPPING_CENTER_SPACES.map(({ side, x, z }) =>
            block(
                CONCRETE,
                [0.32, 0.05, 0.05],
                [x, 0.045, z + side * (SHOPPING_CENTER_SPACE_DEPTH / 2 - 0.06)],
            ),
        ),
        ...[-1, 1].flatMap((side) =>
            createLamp(side * 3.62, AISLE_BACK + 0.42, 0.86),
        ),
        ...createParkingSign(-3.76, AISLE_BACK + 0.14),
    ];
}

/** Creates a blue sign with a large letter that drivers see from the street. */
function createParkingSign(x: number, z: number): Parts {
    const y: number = 0.56;
    const size: number = 0.24;

    return [
        block(METAL, [0.03, 0.5, 0.03], [x, 0.3, z]),
        box(TRIM, [0.036, size + 0.03, size + 0.03], [x, y, z]),
        box(ACCESSIBLE, [0.042, size, size], [x, y, z]),
        ...(['left', 'right'] as const).flatMap((facing: Facing) =>
            placeOnWall(
                createLettering('P', [0, 0, 0], 1, TRIM).map((part) =>
                    part.scale(2.3, 2.3, 1).translate(0, y, -0.021),
                ),
                facing,
                [x, z],
            ),
        ),
    ];
}

function createLamp(x: number, z: number, height: number): Parts {
    // A thinner post would disappear before its head does.
    const radius: number = getModelDetail() === 0 ? 0.014 : 0.023;

    return [
        cylinder(DARK, radius, height, [x, 0.06 + height / 2, z], 6, 'y'),
        block(DARK, [0.12, 0.03, 0.1], [x, 0.08 + height, z]),
        block(TRIM, [0.1, 0.03, 0.08], [x, 0.055 + height, z]),
    ];
}

/** Creates the lawns before the shops and the terrace of the cafe. */
function createPlazaFurniture(): Parts {
    const lampZ: number = WALKWAY_FRONT - 0.1;

    return [
        ...FRONT_LAWNS.flatMap(([left, right]) =>
            createLawn({
                back: WALKWAY_FRONT,
                front: -EDGE_Z + 0.02,
                left,
                right,
            }),
        ),
        ...(
            [
                [-1.66, 2],
                [-0.36, 0],
                [1.08, 1],
                [2.55, 0],
                [3.62, 2],
            ] as const
        ).flatMap(([x, variant], index) =>
            createTree(x, LAWN_Z + (index % 2 === 0 ? -0.05 : 0.07), variant),
        ),
        ...[-0.02, 0.72, 1.33, 2.24, 2.94, 3.3].flatMap((x, index) =>
            createBush(x, LAWN_Z + (index % 2 === 0 ? -0.1 : 0.06), index),
        ),
        ...[-0.64, 1.38, 2.2].flatMap((x, index) =>
            createStreetLamp(x, lampZ, index),
        ),
        // The benches stand at the walkway and face the shop windows.
        ...[0.36, 3.1].flatMap((x) => [
            ...createBench(x, WALKWAY_FRONT + 0.09),
            cylinder(
                DARK,
                0.04,
                0.13,
                [x + 0.26, 0.125, WALKWAY_FRONT + 0.09],
                8,
                'y',
            ),
        ]),
        ...createStreetClock(-3.78, -3.6),
        ...(
            [
                [-3.38, -3.45, AWNING_RED],
                [-2.86, -3.38, CONTAINER],
                [-2.34, -3.46, AWNING_RED],
            ] as const
        ).flatMap(([x, z, color]) => createCafeTable(x, z, color)),
        // Board with the menu of the cafe.
        ...[-1, 1].map((side) =>
            box(DARK, [0.11, 0.17, 0.012], [0, 0, 0])
                .rotateX(side * 0.22)
                .translate(-1.68, 0.14, -2.7 + side * 0.022),
        ),
        ...[-0.46, 1.17].flatMap((x, index) =>
            createPlanter(x, WALL_FRONT - 0.14, index + 1),
        ),
    ];
}

/** Creates the way beside the building from the parking to the shops. */
function createPromenade(): Parts {
    const bedX: number = -3.76;
    const archZ: number = 0.3;
    const archLeft: number = -3.5;
    const archRight: number = WALL_LEFT - 0.02;
    const archX: number = (archLeft + archRight) / 2;
    const archWidth: number = archRight - archLeft;

    return [
        ...PROMENADE_BEDS.flatMap(([front, back], index) => {
            const z: number = (front + back) / 2;

            return [
                ...createLawn({
                    back,
                    front,
                    left: bedX - 0.19,
                    right: bedX + 0.17,
                }),
                ...createTree(bedX, z, ([2, 0, 1] as const)[index]),
                ...[-0.26, 0.26].flatMap((offset, item) =>
                    createBush(bedX, z + offset, index + item),
                ),
            ];
        }),
        ...[-1.31, -0.13].flatMap((z, index) =>
            createStreetLamp(bedX, z, index),
        ),
        // Gate that shows people on the parking the way.
        ...[archLeft, archRight].flatMap((x) => [
            block(BRICK, [0.09, 0.6, 0.09], [x, 0.35, archZ]),
            block(CURB, [0.12, 0.03, 0.12], [x, 0.66, archZ]),
        ]),
        block(DARK, [archWidth + 0.09, 0.04, 0.06], [archX, 0.7, archZ]),
        ...(
            [
                ['front', 'PARKING'],
                ['back', 'SHOPS'],
            ] as const
        ).flatMap(([facing, text]) =>
            placeOnWall(
                createSignBoard([text], 0, 0.79, archWidth - 0.06),
                facing,
                [archX, archZ],
            ),
        ),
    ];
}

/** Creates a clock with two faces on a post, as on many main streets. */
function createStreetClock(x: number, z: number): Parts {
    const y: number = 0.86;

    return [
        block(DARK, [0.12, 0.12, 0.12], [x, 0.11, z]),
        cylinder(DARK, 0.028, 0.62, [x, 0.45, z], 8, 'y', 0.02),
        cylinder(DARK, 0.125, 0.07, [x, y, z], 20),
        cylinder(TRIM, 0.103, 0.08, [x, y, z], 20),
        cylinder(DARK, 0.03, 0.05, [x, y + 0.145, z], 8, 'y', 0.006),
        // Both hands are on the axis, so each face shows the same time.
        box(DARK, [0.012, 0.075, 0.088], [x, y + 0.034, z]),
        box(DARK, [0.05, 0.012, 0.088], [x, y, z]),
    ];
}

/** Creates a round table with two chairs under an umbrella. */
function createCafeTable(x: number, z: number, color: string): Parts {
    return [
        cylinder(METAL, 0.008, 0.36, [x, 0.24, z], 5, 'y'),
        cylinder(TRIM, 0.075, 0.014, [x, 0.17, z], 10, 'y'),
        cylinder(color, 0.19, 0.075, [x, 0.42, z], 8, 'y', 0.012),
        ...[-1, 1].flatMap((side) => [
            box(DARK, [0.065, 0.055, 0.065], [x + side * 0.13, 0.09, z]),
            box(DARK, [0.012, 0.07, 0.065], [x + side * 0.16, 0.145, z]),
        ]),
    ];
}

/** Creates a wooden box with a bush. */
function createPlanter(x: number, z: number, index: number): Parts {
    return [
        block(PLANTER, [0.24, 0.1, 0.15], [x, 0.11, z]),
        ...createBush(x, z, index).map((part) =>
            part
                .translate(-x, 0, -z)
                .scale(0.74, 0.74, 0.62)
                .translate(x, 0.075, z),
        ),
    ];
}

/** Creates the containers and the goods beside the gate for deliveries. */
function createServiceYard(): Parts {
    const containerX: number = 3.44;
    const wallFront: number = 0.24;
    const wallBack: number = AISLE_FRONT - 0.04;
    const wallZ: number = (wallFront + wallBack) / 2;
    const screenFront: number = WALL_BACK + 0.14;

    return [
        // A wall hides the deliveries from the spaces beside them.
        ...createLowWall(
            [0.07, wallBack - screenFront],
            [SERVICE_LEFT + 0.02, (wallBack + screenFront) / 2],
        ),
        // Containers behind brick walls that are open towards the aisle.
        block(
            CONCRETE,
            [1, 0.03, wallBack - wallFront],
            [containerX, 0.03, wallZ],
        ),
        ...createLowWall([1, 0.05], [containerX, wallFront]),
        ...[-1, 1].flatMap((side) =>
            createLowWall(
                [0.05, wallBack - wallFront],
                [containerX + side * 0.475, wallZ],
            ),
        ),
        ...[-0.22, 0.22].flatMap((offset) => [
            block(
                CONTAINER,
                [0.36, 0.2, 0.3],
                [containerX + offset, 0.16, wallZ - 0.08],
            ),
            block(
                DARK,
                [0.38, 0.03, 0.32],
                [containerX + offset, 0.27, wallZ - 0.08],
            ),
            box(
                DARK,
                [0.4, 0.03, 0.04],
                [containerX + offset, 0.2, wallZ + 0.09],
            ),
        ]),
        // Transformer on a concrete base.
        block(CONCRETE, [0.36, 0.05, 0.32], [1.68, 0.04, 0.3]),
        block(CONTAINER, [0.28, 0.24, 0.24], [1.68, 0.18, 0.3]),
        box(HATCH, [0.08, 0.07, 0.26], [1.68, 0.2, 0.3]),
        // Pallets with goods beside the gate.
        ...[1.66, 1.98].flatMap((x, index) => [
            block(WOOD, [0.26, 0.04, 0.2], [x, 0.08, -0.16]),
            block(
                PLANTER,
                [0.22, 0.1 + index * 0.07, 0.17],
                [x, 0.15 + index * 0.035, -0.16],
            ),
        ]),
        // Posts protect the gate from trucks.
        ...[2.18, 2.94].map((x) =>
            cylinder(HATCH, 0.024, 0.2, [x, 0.12, -0.04], 7, 'y'),
        ),
        ...createLamp(1.68, 0.76, 0.62),
    ];
}

/** Creates a brick wall with a light cover. */
function createLowWall(
    [width, depth]: readonly [width: number, depth: number],
    [x, z]: readonly [x: number, z: number],
): Parts {
    return [
        block(BRICK, [width, 0.3, depth], [x, 0.15, z]),
        block(CURB, [width + 0.02, 0.025, depth + 0.02], [x, 0.31, z]),
    ];
}
