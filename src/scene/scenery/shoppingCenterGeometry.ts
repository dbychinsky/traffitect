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
import {
    createShoppingCenterBuilding,
    SHOPPING_CENTER_BUILDING,
} from '#/scene/scenery/shoppingCenterBuilding';
import {
    createSignBoard,
    placeOnWall,
} from '#/scene/scenery/shoppingCenterFacade';
import {
    SHOPPING_CENTER_AISLE_Z,
    SHOPPING_CENTER_DEPTH,
    SHOPPING_CENTER_SPACE_DEPTH,
    SHOPPING_CENTER_SPACE_WIDTH,
    SHOPPING_CENTER_SPACES,
    SHOPPING_CENTER_WALKWAY_HALF_WIDTH,
    SHOPPING_CENTER_WIDTH,
} from '#/scenery/shoppingCenterLayout';
import { sceneColors } from '#/shared/theme/colors';

/*
 * The front faces negative z. The parking lies between the street and the shops,
 * and a way beside the building leads to the service yard behind it.
 */

type Parts = readonly BufferGeometry[];

/** Bounds of an area on the ground. */
interface Area {
    readonly back: number;
    readonly front: number;
    readonly left: number;
    readonly right: number;
}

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
/** The row towards the street ends here, and the green strip begins. */
const STREET_ROW_FRONT: number =
    SHOPPING_CENTER_AISLE_Z - AISLE_HALF_WIDTH - SHOPPING_CENTER_SPACE_DEPTH;
/** The sidewalk before the shops begins here. */
const SHOP_ROW_BACK: number =
    SHOPPING_CENTER_AISLE_Z + AISLE_HALF_WIDTH + SHOPPING_CENTER_SPACE_DEPTH;
/** Outer edge of the spaces in the rows with six of them. */
const ROW_EDGE_X: number =
    SHOPPING_CENTER_WALKWAY_HALF_WIDTH + 6 * SHOPPING_CENTER_SPACE_WIDTH;
/** Right edge of the shorter row at the shops. */
const SHORT_ROW_EDGE_X: number =
    SHOPPING_CENTER_WALKWAY_HALF_WIDTH + 4 * SHOPPING_CENTER_SPACE_WIDTH;
const WALKWAY_RIGHT: number = SHOPPING_CENTER_BUILDING.right + 0.08;
const WALKWAY_BACK: number = SHOPPING_CENTER_BUILDING.back + 0.1;
const CURB_INSET: number = 0.03;

/**
 * Creates a two-storey shopping center with offices, a parking, and a service
 * yard.
 */
export function createShoppingCenter(): BufferGeometry {
    return mergeGeometries([
        ...createGround(),
        assembleModel([
            ...createWalkways(),
            ...createShoppingCenterBuilding(),
            ...createGardens(),
            ...createParkingDetails(),
            ...createStreetFurniture(),
            ...createServiceYard(),
        ]),
    ]);
}

function createGround(): Parts {
    const walkwayWidth: number = SHOPPING_CENTER_WALKWAY_HALF_WIDTH * 2;
    const streetRowZ: number =
        STREET_ROW_FRONT + SHOPPING_CENTER_SPACE_DEPTH / 2;
    const shopRowZ: number = SHOP_ROW_BACK - SHOPPING_CENTER_SPACE_DEPTH / 2;

    return [
        flat(
            ASPHALT,
            [SHOPPING_CENTER_WIDTH - 0.04, SHOPPING_CENTER_DEPTH - 0.04],
            [0, 0],
        ),
        // Path from the street, a crossing, and the zone beside the ramp.
        flat(
            PATH,
            [walkwayWidth - 0.1, streetRowZ * 2 - STREET_ROW_FRONT * 2],
            [0, streetRowZ],
            'detail',
        ),
        flat(
            PATH,
            [walkwayWidth - 0.1, STREET_ROW_FRONT + EDGE_Z - 0.02],
            [0, (STREET_ROW_FRONT - EDGE_Z + 0.02) / 2],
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
            [0, shopRowZ],
            [walkwayWidth - 0.1, SHOPPING_CENTER_SPACE_DEPTH - 0.06],
            6,
        ),
        ...createSpaceMarkings(),
        // Traffic drives in towards the shops on the right.
        ...createArrow([3.6, SHOPPING_CENTER_AISLE_Z - 0.3], [-1, 0]),
        ...createArrow([3.45, SHOPPING_CENTER_AISLE_Z + 0.3], [1, 0]),
        flat(
            LINE,
            [0.06, 0.5],
            [EDGE_X - 0.14, SHOPPING_CENTER_AISLE_Z + 0.31],
            'detail',
        ),
        // The place before the gate for deliveries stays free.
        ...createNoParkingZone([1.9, 3.5], [0.9, 0.4], 8),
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
                part.rotateY(Math.PI / 2).translate(x, 0, z),
            ),
        ]),
    ];
}

/** Creates the paved area under and around the building. */
function createWalkways(): Parts {
    const left: number = -EDGE_X + CURB_INSET;
    const width: number = WALKWAY_RIGHT - left;
    const depth: number = WALKWAY_BACK - SHOP_ROW_BACK;

    return [
        block(
            CONCRETE,
            [width, 0.06, depth],
            [left + width / 2, 0.03, SHOP_ROW_BACK + depth / 2],
        ),
        block(
            CURB,
            [width, 0.066, 0.05],
            [left + width / 2, 0.033, SHOP_ROW_BACK + 0.005],
        ),
        // Joints of the paving, and the warning strip at the ramp.
        ...Array.from({ length: 12 }, (_, index) =>
            box(
                CURB,
                [0.012, 0.004, 0.42],
                [-3.4 + index * 0.56, 0.061, SHOP_ROW_BACK + 0.24],
            ),
        ),
        box(HATCH, [0.44, 0.012, 0.11], [0, 0.064, SHOP_ROW_BACK + 0.09]),
        ...[-1, 1].map((side) =>
            block(
                CURB,
                [0.06, 0.07, side < 0 ? SHOPPING_CENTER_DEPTH - 0.02 : 4.38],
                [side * (EDGE_X - 0.03), 0.035, side < 0 ? 0 : 1.8],
            ),
        ),
        block(
            CURB,
            [SHOPPING_CENTER_WIDTH - 0.02, 0.07, 0.06],
            [0, 0.035, EDGE_Z - 0.03],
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

function createGardens(): Parts {
    const outer: number = EDGE_X - 0.02;
    const front: number = -EDGE_Z + 0.02;
    const pathEdge: number = SHOPPING_CENTER_WALKWAY_HALF_WIDTH - 0.03;
    const aisleFront: number = SHOPPING_CENTER_AISLE_Z - AISLE_HALF_WIDTH;
    const aisleBack: number = SHOPPING_CENTER_AISLE_Z + AISLE_HALF_WIDTH;
    const stripBack: number = STREET_ROW_FRONT - 0.02;
    const hedgeZ: number = stripBack - 0.17;
    const signZ: number = -3.58;
    const islandX: number = (outer + ROW_EDGE_X + 0.03) / 2;
    const shopIslandX: number = (SHORT_ROW_EDGE_X + 0.03 + 2.98) / 2;
    const shopIslandZ: number = (aisleBack + SHOP_ROW_BACK) / 2;

    return [
        // Green strip along the street with an island at each end.
        ...[-1, 1].flatMap((side) => [
            ...createLawn(
                toArea([side * pathEdge, side * outer], [front, stripBack]),
            ),
            ...createLawn(
                toArea(
                    [side * (ROW_EDGE_X + 0.03), side * outer],
                    [stripBack, aisleFront],
                ),
            ),
            ...createTree(side * islandX, -2.22, side < 0 ? 0 : 1),
            // A hedge hides the cars, and trees stand on the lawn before it.
            ...Array.from({ length: 8 }, (_, index) =>
                createBush(side * (0.52 + index * 0.42), hedgeZ, index),
            ).flat(),
            ...createTree(side * 3.55, -3.5, side < 0 ? 2 : 0),
            ...createTree(side * 2.45, -3.32, side < 0 ? 1 : 2),
        ]),
        ...createTree(-1.25, -3.45, 0),
        ...createFlowerRow(-0.68, signZ),
        ...createFlowerRow(-1.82, signZ),
        ...createMonumentSign(1.3, signZ),
        ...createFlowerRow(1.3, signZ - 0.17),
        // Islands at both ends of the row at the shops.
        ...createLawn(
            toArea(
                [-outer, -ROW_EDGE_X - 0.03],
                [aisleBack, SHOP_ROW_BACK - 0.02],
            ),
        ),
        ...createTree(-islandX, shopIslandZ, 2),
        ...createLawn(
            toArea(
                [SHORT_ROW_EDGE_X + 0.03, 2.98],
                [aisleBack, SHOP_ROW_BACK - 0.02],
            ),
        ),
        ...createTree(shopIslandX, shopIslandZ + 0.1, 0),
        ...createBush(shopIslandX, aisleBack + 0.2, 1),
        // Bed along the closed side of the building.
        ...createLawn(toArea([-outer, -3.64], [1.22, WALKWAY_BACK])),
        ...Array.from({ length: 6 }, (_, index) =>
            createBush(-3.81, 1.42 + index * 0.33, index),
        ).flat(),
    ];
}

/** Sorts the edges, so mirrored areas can be described in the same way. */
function toArea(
    [firstX, secondX]: readonly [number, number],
    [front, back]: readonly [number, number],
): Area {
    return {
        back,
        front,
        left: Math.min(firstX, secondX),
        right: Math.max(firstX, secondX),
    };
}

/** Creates the sign of the center at the street. */
function createMonumentSign(x: number, z: number): Parts {
    return [
        block(BRICK, [0.98, 0.14, 0.15], [x, 0.14, z]),
        block(CURB, [1.02, 0.03, 0.19], [x, 0.22, z]),
        block(DARK, [0.9, 0.17, 0.08], [x, 0.31, z]),
        ...(['front', 'back'] as const).flatMap((facing) =>
            placeOnWall(
                createSignBoard(['CREEK PLAZA'], 0, 0.315, 0.86),
                facing,
                [x, z],
            ),
        ),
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

function createFlowerRow(x: number, z: number): Parts {
    const colors: readonly string[] = [LEAVES_GOLD, TRIM, AWNING_RED];

    return Array.from({ length: 6 }, (_, index) =>
        foliage(
            colors[index % colors.length],
            [0.075, 0.075, 0.075],
            [
                x - 0.2 + index * 0.08,
                0.115,
                z + (index % 2 === 0 ? 0.05 : -0.05),
            ],
        ),
    );
}

/** Creates wheel stops and lamps. */
function createParkingDetails(): Parts {
    return [
        ...SHOPPING_CENTER_SPACES.map(({ side, x, z }) =>
            block(
                CONCRETE,
                [0.32, 0.05, 0.05],
                [x, 0.045, z + side * (SHOPPING_CENTER_SPACE_DEPTH / 2 - 0.06)],
            ),
        ),
        ...[-1, 1].flatMap((side) => createLamp(side * 3.7, -1.8, 0.86)),
        ...createLamp(-3.7, -0.28, 0.86),
        ...[-1.22, 1.5].flatMap((x) =>
            createLamp(x, SHOP_ROW_BACK + 0.09, 0.5),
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

/** Creates the terrace of the cafe, benches, and planters before the shops. */
function createStreetFurniture(): Parts {
    const curbZ: number = SHOP_ROW_BACK + 0.12;

    return [
        ...[-3.36, -2.95].flatMap((x, index) =>
            createCafeTable(
                x,
                curbZ + 0.08,
                index === 0 ? CONTAINER : AWNING_RED,
            ),
        ),
        ...[-3.72, -2.25, -1.98, 0.5, 1.72].flatMap((x, index) =>
            createPlanter(x, curbZ, index),
        ),
        ...[-0.76, 2.44].flatMap((x) => [
            block(WOOD, [0.36, 0.03, 0.11], [x, 0.145, curbZ]),
            box(DARK, [0.3, 0.075, 0.07], [x, 0.095, curbZ]),
            block(WOOD, [0.36, 0.08, 0.022], [x, 0.21, curbZ - 0.05]),
        ]),
        ...[-1.02, 2.2].map((x) =>
            cylinder(DARK, 0.04, 0.13, [x, 0.125, curbZ], 8, 'y'),
        ),
        // Racks for bicycles.
        ...[2.7, 2.79, 2.88].map((x) =>
            box(METAL, [0.014, 0.12, 0.16], [x, 0.12, curbZ]),
        ),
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

/** Creates the containers, the transformer, and the hedge behind the shops. */
function createServiceYard(): Parts {
    const hedgeZ: number = 3.84;

    return [
        // Containers behind a brick wall.
        block(CONCRETE, [1.02, 0.03, 0.56], [-3.42, 0.03, 3.66]),
        ...(
            [
                [
                    [1.02, 0.05],
                    [-3.42, 3.93],
                ],
                [
                    [0.05, 0.54],
                    [-3.905, 3.66],
                ],
                [
                    [0.05, 0.54],
                    [-2.935, 3.66],
                ],
            ] as const
        ).flatMap(([[width, depth], [x, z]]) => [
            block(BRICK, [width, 0.3, depth], [x, 0.15, z]),
            block(CURB, [width + 0.02, 0.025, depth + 0.02], [x, 0.31, z]),
        ]),
        ...[-3.65, -3.2].flatMap((x) => [
            block(CONTAINER, [0.36, 0.2, 0.28], [x, 0.16, 3.7]),
            block(DARK, [0.38, 0.03, 0.3], [x, 0.27, 3.7]),
            box(DARK, [0.4, 0.03, 0.04], [x, 0.2, 3.55]),
        ]),
        // Transformer on a concrete base.
        block(CONCRETE, [0.44, 0.05, 0.34], [-2.5, 0.04, 3.78]),
        block(CONTAINER, [0.34, 0.24, 0.25], [-2.5, 0.18, 3.78]),
        box(HATCH, [0.08, 0.07, 0.27], [-2.5, 0.2, 3.78]),
        // Pallets with goods beside the gate.
        ...[1.05, 0.7].flatMap((x, index) => [
            block(WOOD, [0.26, 0.04, 0.2], [x, 0.08, 3.38]),
            block(
                PLANTER,
                [0.22, 0.1 + index * 0.07, 0.17],
                [x, 0.15 + index * 0.035, 3.38],
            ),
        ]),
        // Posts protect the corner and the gate from trucks.
        ...(
            [
                [3.16, 1.12],
                [3.16, 3.18],
                [1.48, 3.3],
                [2.32, 3.3],
            ] as const
        ).map(([x, z]) => cylinder(HATCH, 0.024, 0.2, [x, 0.12, z], 7, 'y')),
        ...createLawn(toArea([-2.2, EDGE_X - 0.02], [3.7, EDGE_Z - 0.02])),
        ...Array.from({ length: 17 }, (_, index) =>
            createBush(-2.02 + index * 0.36, hedgeZ, index),
        ).flat(),
        ...createLamp(3.86, 3.52, 0.62),
    ];
}
