import type { BufferGeometry } from 'three';
import { block, box, cylinder } from '#/scene/models/modelParts';
import { createSignLamp } from '#/scene/scenery/groceryStoreFacade';
import {
    createRibs,
    createWalls,
    measure,
} from '#/scene/scenery/localBusinessParts';
import { createMetalAwning } from '#/scene/scenery/localShopDetails';
import {
    createCrateRack,
    createMilkCans,
    createSackPallet,
    createStrawBale,
    createToolBarrel,
} from '#/scene/scenery/outdoorGoods';
import {
    createBarnRoof,
    createBarnWall,
    createBeam,
    createPitchedRoof,
    type BarnRoof,
} from '#/scene/scenery/pitchedRoofs';
import {
    createEmblem,
    createNameSign,
    createRoundSign,
    type SignColors,
} from '#/scene/scenery/shopEmblems';
import { getGoods } from '#/scene/scenery/shopGoods';
import {
    createServiceDoor,
    createWallLamp,
    placeOnWall,
} from '#/scene/scenery/shoppingCenterFacade';
import { createShopDoor, createShopWindow } from '#/scene/scenery/shopWindows';
import { FARM_SUPPLY_SITE } from '#/scenery/farmSupplyLayout';
import { sceneColors } from '#/shared/theme/colors';

/*
 * The store for farmers: a red barn with white boards on a foot of stone. Its
 * bent metal roof carries a louvred turret, and wide barn doors open to the yard.
 */

type Parts = readonly BufferGeometry[];

const {
    sceneryCanvasGreen: GREEN,
    sceneryCanvasRed: BARN_RED,
    sceneryCropGold: GOLD,
    sceneryFrame: FRAME,
    sceneryGlassLight: SKYLIGHT,
    sceneryMarketGreen: SIGN_GREEN,
    sceneryRoofBrown: METAL_ROOF,
    sceneryStone: STONE,
    sceneryTrim: TRIM,
    sceneryWood: WOOD,
    sceneryWoodDark: WOOD_DARK,
    vehicleFront: LIGHT,
} = sceneColors;

const SIGN: SignColors = { board: SIGN_GREEN, border: GOLD, letters: TRIM };

const { building: AREA, pathX: DOOR_X } = FARM_SUPPLY_SITE;
const { depth: DEPTH, width: WIDTH, x: X, z: Z } = measure(AREA);
const EAVES: number = 0.56;
const ROOF: BarnRoof = {
    axis: 'z',
    center: [X, Z],
    color: METAL_ROOF,
    eaves: EAVES,
    finish: 'seams',
    knee: [1.16, 0.44],
    length: DEPTH + 0.2,
    rise: 0.7,
    span: WIDTH + 0.22,
};
/** Groups of boards beside the doors share this height. */
const BOARD_BOTTOM: number = 0.2;

/** Creates the barn without its yard. */
export function createFarmBuilding(): Parts {
    return [
        ...createBarn(),
        ...createFront(),
        ...createFrontGoods(),
        ...createSides(),
        ...createBack(),
        ...createTurret(),
    ];
}

function createBarn(): Parts {
    return [
        ...createWalls(AREA, EAVES + 0.02, BARN_RED, {
            color: STONE,
            height: 0.18,
        }),
        ...createBarnRoof(ROOF),
        ...createBarnWall(BARN_RED, ROOF, DEPTH),
        ...[-1, 1].flatMap((sideX) =>
            [-1, 1].map((sideZ) =>
                block(
                    TRIM,
                    [0.07, EAVES - 0.16, 0.07],
                    [
                        X + sideX * (WIDTH / 2 - 0.02),
                        (EAVES + 0.2) / 2,
                        Z + sideZ * (DEPTH / 2 - 0.02),
                    ],
                ),
            ),
        ),
        // Two windows in the lower slope on each side.
        ...createRoofWindows(),
    ];
}

function createRoofWindows(): Parts {
    const [kneeDistance, kneeHeight] = ROOF.knee;
    const half: number = ROOF.span / 2;
    const angle: number = Math.atan2(kneeHeight, half - kneeDistance);

    return [-1, 1].flatMap((side) =>
        [-0.62, 0.62].flatMap((z) =>
            [
                block(TRIM, [0.3, 0.05, 0.3], [0, 0.02, 0]),
                box(SKYLIGHT, [0.24, 0.058, 0.24], [0, 0.02, 0]),
            ].map((part) =>
                part
                    .rotateZ(-side * angle)
                    .translate(
                        X + (side * (half + kneeDistance)) / 2,
                        EAVES + kneeHeight / 2 + 0.03,
                        Z + z,
                    ),
            ),
        ),
    );
}

/** Creates boards across the gable, white beams, and a door for hay. */
function createGableBoards(): Parts {
    return [
        ...createRibs(WOOD_DARK, WIDTH - 0.2, [BOARD_BOTTOM, EAVES], 0.115),
        ...createRibs(WOOD_DARK, 2.1, [EAVES, EAVES + 0.42], 0.115),
        ...createRibs(WOOD_DARK, 0.9, [EAVES + 0.42, EAVES + 0.52], 0.115),
        block(TRIM, [WIDTH - 0.02, 0.04, 0.032], [0, EAVES + 0.03, -0.006]),
    ];
}

/** Creates a door of boards with a white frame and a cross. */
function createBarnDoor(
    [x, bottom]: readonly [x: number, bottom: number],
    [width, height]: readonly [width: number, height: number],
): Parts {
    const y: number = bottom + height / 2;
    const innerX: number = width / 2 - 0.02;
    const innerY: number = height / 2 - 0.02;

    return [
        box(BARN_RED, [width, height, 0.05], [x, y, 0]),
        ...[-1, 1].flatMap((side) => [
            box(TRIM, [0.035, height, 0.066], [x + side * innerX, y, 0]),
            box(TRIM, [width, 0.035, 0.066], [x, y + side * innerY, 0]),
            createBeam(
                TRIM,
                [x - side * innerX, y - innerY, -0.028],
                [x + side * innerX, y + innerY, -0.028],
                [0.008, 0.032],
            ),
        ]),
    ];
}

/** Creates the front to the parking: a porch, a large sign, and a hay door. */
function createFront(): Parts {
    return [
        ...placeOnWall(
            [
                ...createGableBoards(),
                ...[-0.14, 0.14].flatMap((x) =>
                    createShopDoor({
                        color: WOOD,
                        frame: TRIM,
                        room: LIGHT,
                        width: 0.24,
                        x,
                    }),
                ),
                ...[-0.66, 0.66].flatMap((x) =>
                    createShopWindow({
                        bottom: 0.21,
                        frame: TRIM,
                        goods: getGoods('tools'),
                        height: 0.3,
                        room: LIGHT,
                        sill: TRIM,
                        width: 0.52,
                        x,
                    }),
                ),
                ...[-1.26, 1.26].flatMap((x) =>
                    createShopWindow({
                        bottom: 0.25,
                        frame: TRIM,
                        height: 0.24,
                        sill: TRIM,
                        width: 0.3,
                        x,
                    }),
                ),
                ...createMetalAwning(METAL_ROOF, [0, 0.63], 2, 0.34),
                ...[-0.94, -0.34, 0.34, 0.94].flatMap((x) => [
                    block(WOOD, [0.055, 0.5, 0.055], [x, 0.3, -0.29]),
                    createBeam(
                        WOOD_DARK,
                        [x, 0.44, -0.29],
                        [x - Math.sign(x) * 0.1, 0.55, -0.29],
                        [0.024, 0.026],
                    ),
                ]),
                box(WOOD_DARK, [1.96, 0.045, 0.045], [0, 0.56, -0.29]),
                ...createNameSign({
                    center: [0, 0.845],
                    colors: SIGN,
                    emblem: 'wheat',
                    height: 0.23,
                    letterScale: 1.9,
                    text: 'FARM SUPPLY',
                    width: 1.66,
                }),
                ...[-0.55, 0, 0.55].flatMap((x) => createSignLamp(x, 0.985)),
                // A door for hay below the beam of a hoist.
                ...createBarnDoor([0, 1.02], [0.3, 0.17]),
            ],
            'front',
            [DOOR_X, AREA.front],
        ),
        box(WOOD_DARK, [0.05, 0.05, 0.24], [DOOR_X, 1.225, AREA.front - 0.1]),
        box(FRAME, [0.012, 0.07, 0.012], [DOOR_X, 1.17, AREA.front - 0.17]),
    ];
}

/** Creates seeds, sacks, and straw on both sides of the door. */
function createFrontGoods(): Parts {
    const z: number = AREA.front - 0.16;

    return [
        ...createCrateRack(
            [DOOR_X - 0.68, 0.02, z],
            [GOLD, GREEN, BARN_RED, GOLD],
        ),
        ...createSackPallet([DOOR_X + 0.66, 0.02, z - 0.02], 2, [TRIM, GREEN]),
        ...createStrawBale([DOOR_X + 1.24, 0.02, z + 0.02]),
        ...createStrawBale([DOOR_X + 1.27, 0.14, z + 0.03]),
        ...createMilkCans([DOOR_X - 1.18, 0.02, z + 0.03]),
        ...createToolBarrel([DOOR_X - 1.4, 0.02, z + 0.02]),
    ];
}

/** Creates the side at the machines on sale and the side at the driveway. */
function createSides(): Parts {
    return (['left', 'right'] as const).flatMap((side) =>
        placeOnWall(
            [
                ...createRibs(
                    WOOD_DARK,
                    DEPTH - 0.2,
                    [BOARD_BOTTOM, EAVES],
                    0.115,
                ),
                ...[-0.85, 0.85].flatMap((x) =>
                    createShopWindow({
                        bottom: 0.24,
                        frame: TRIM,
                        height: 0.22,
                        sill: TRIM,
                        width: 0.34,
                        x,
                    }),
                ),
                ...createBarnDoor([-0.22, 0.05], [0.42, 0.44]),
                ...createBarnDoor([0.22, 0.05], [0.42, 0.44]),
                box(FRAME, [1.1, 0.025, 0.07], [0, 0.51, 0]),
            ],
            side,
            [side === 'left' ? AREA.left : AREA.right, Z],
        ),
    );
}

/** Creates the back to the storage yard with wide doors and a round sign. */
function createBack(): Parts {
    return placeOnWall(
        [
            ...createGableBoards(),
            // One door stands open and shows the dark store room.
            box(FRAME, [1.16, 0.46, 0.03], [0.2, 0.28, 0]),
            box(WOOD_DARK, [0.5, 0.42, 0.045], [0.5, 0.265, 0]),
            ...createSackStack(0.5),
            ...createBarnDoor([-0.08, 0.05], [0.56, 0.47]),
            ...createBarnDoor([1.08, 0.05], [0.56, 0.47]),
            box(FRAME, [2.1, 0.028, 0.08], [0.42, 0.54, 0]),
            ...createServiceDoor(-0.66),
            ...createWallLamp(-0.42, 0.44),
            ...createShopWindow({
                bottom: 0.25,
                frame: TRIM,
                height: 0.24,
                sill: TRIM,
                width: 0.34,
                x: -1.14,
            }),
            ...createRoundSign('wheat', [0, 0.84], 0.17, {
                board: SIGN_GREEN,
                border: GOLD,
            }),
            ...createSignLamp(0, 1.05),
            ...[-0.62, 0.62].flatMap((x) =>
                createShopWindow({
                    bottom: 0.74,
                    frame: TRIM,
                    height: 0.18,
                    sill: TRIM,
                    width: 0.26,
                    x,
                }),
            ),
        ],
        'back',
        [X, AREA.back],
    );
}

/** Creates flat sacks behind the open door. */
function createSackStack(x: number): Parts {
    return [0.1, 0.17, 0.24].map((y, index) =>
        box(
            index === 1 ? GREEN : TRIM,
            [0.3 - index * 0.05, 0.06, 0.052],
            [x, y, 0],
        ),
    );
}

/** Creates a small turret with louvres and a weathervane on the ridge. */
function createTurret(): Parts {
    const y: number = EAVES + ROOF.rise;
    const z: number = Z + 0.1;

    return [
        block(TRIM, [0.3, 0.11, 0.3], [X, y + 0.04, z]),
        ...[0.03, 0.055, 0.08].map((dy) =>
            box(FRAME, [0.19, 0.012, 0.308], [X, y + dy, z]),
        ),
        ...[0.03, 0.055, 0.08].map((dy) =>
            box(FRAME, [0.308, 0.012, 0.19], [X, y + dy, z]),
        ),
        ...createPitchedRoof({
            axis: 'z',
            center: [X, z],
            color: METAL_ROOF,
            eaves: y + 0.09,
            finish: 'seams',
            length: 0.38,
            rise: 0.06,
            span: 0.4,
        }),
        cylinder(FRAME, 0.006, 0.06, [X, y + 0.19, z], 5, 'y'),
        // The ear of wheat turns in the wind towards the street.
        ...createEmblem('wheat', [0, 0, 0], 0.05).map((part) =>
            part.translate(X, y + 0.21, z),
        ),
    ];
}
