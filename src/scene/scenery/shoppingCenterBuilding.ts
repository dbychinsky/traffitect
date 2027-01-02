import type { BufferGeometry } from 'three';
import {
    block,
    box,
    cylinder,
    getModelDetail,
    hull,
} from '#/scene/models/modelParts';
import { createWallLantern } from '#/scene/scenery/groceryStoreFacade';
import {
    createCornice,
    createPilaster,
    createShopFront,
    createUpperWindow,
    type UpperWindow,
} from '#/scene/scenery/mainStreetParts';
import {
    createGableWall,
    createHippedRoof,
    createPitchedRoof,
    type PitchedRoof,
} from '#/scene/scenery/pitchedRoofs';
import { createShopAwning } from '#/scene/scenery/shopAwnings';
import {
    createBladeSign,
    createNameSign,
    createRoundSign,
    type EmblemKind,
    type SignColors,
} from '#/scene/scenery/shopEmblems';
import { getGoods, type GoodsKind } from '#/scene/scenery/shopGoods';
import {
    createRollerGate,
    createServiceDoor,
    placeOnWall,
} from '#/scene/scenery/shoppingCenterFacade';
import { createShopDoor, createShopWindow } from '#/scene/scenery/shopWindows';
import { SHOPPING_CENTER_BUILDING } from '#/scenery/shoppingCenterLayout';
import type { SiteArea } from '#/scenery/siteArea';
import { sceneColors } from '#/shared/theme/colors';

/*
 * The building of the shopping center looks like five houses of a main street
 * that grew together: a corner cafe under a hipped roof, a bookshop, a hall with
 * a clock, offices with a bay window, and a brick store for clothes. One flat
 * roof and one walkway at the back connect them.
 */

type Parts = readonly BufferGeometry[];

const {
    depotRoof: TEAL,
    depotWall: CREAM,
    sceneryBrick: BRICK,
    sceneryBrickBrown: BRICK_BROWN,
    sceneryBrickPale: BRICK_PALE,
    sceneryCanvasGreen: GREEN,
    sceneryCanvasRed: RUST,
    sceneryConcrete: CONCRETE,
    sceneryCropGold: GOLD,
    sceneryDoor: OXBLOOD,
    sceneryFrame: FASCIA,
    sceneryGlass: GLASS,
    sceneryGlassLight: SKYLIGHT,
    sceneryMarketGreen: DEEP_GREEN,
    sceneryPlaster: PLASTER,
    sceneryRoof: ROOF,
    sceneryRoofSlate: SLATE,
    sceneryTrim: TRIM,
    sceneryWood: WOOD,
    sceneryWoodDark: WOOD_DARK,
    serviceMetal: METAL,
    vehicleFront: LIGHT,
} = sceneColors;

const MAIN: SiteArea = { back: -0.35, front: -2.45, left: -2.89, right: 3.59 };
const MAIN_HEIGHT: number = 1.3;
const PARAPET_HEIGHT: number = 0.1;
const ROOF_Y: number = MAIN_HEIGHT - PARAPET_HEIGHT + 0.015;
/** Middle of the sign above a shop, and of the windows of the offices. */
const SIGN_Y: number = 0.735;
const AWNING_Y: number = 0.6;
const UPPER_Y: number = 1;

const { front: FRONT } = SHOPPING_CENTER_BUILDING;
/** The corner at the side street. */
const CAFE: SiteArea = {
    back: -1.4,
    front: FRONT,
    left: SHOPPING_CENTER_BUILDING.left,
    right: -1.6,
};
const HALL: SiteArea = { back: -1.6, front: FRONT, left: -0.55, right: 1.25 };
const CLOTHES: SiteArea = {
    back: -1.4,
    front: FRONT,
    left: 2.3,
    right: SHOPPING_CENTER_BUILDING.right,
};
const BOOKSHOP: SiteArea = {
    back: MAIN.front + 0.3,
    front: MAIN.front,
    left: CAFE.right,
    right: HALL.left,
};
const OFFICES: SiteArea = {
    back: MAIN.front + 0.3,
    front: MAIN.front,
    left: HALL.right,
    right: CLOTHES.left,
};

const CAFE_SIGN: SignColors = { board: RUST, border: GOLD, letters: TRIM };
const BOOK_SIGN: SignColors = {
    board: DEEP_GREEN,
    border: GOLD,
    letters: GOLD,
};
const HALL_SIGN: SignColors = { board: TRIM, border: TEAL, letters: TEAL };
const OFFICE_SIGN: SignColors = { board: FASCIA, border: TRIM, letters: TRIM };
const CLOTHES_SIGN: SignColors = {
    board: WOOD_DARK,
    border: TRIM,
    letters: TRIM,
};

/** Creates the building without its surroundings. */
export function createShoppingCenterBuilding(): Parts {
    return [
        ...createMainBody(),
        ...createCafe(),
        ...createBookshop(),
        ...createHall(),
        ...createOffices(),
        ...createClothesStore(),
        ...createBack(),
        ...createRoofscape(),
    ];
}

function getCenter({ back, front, left, right }: SiteArea): {
    readonly depth: number;
    readonly width: number;
    readonly x: number;
    readonly z: number;
} {
    return {
        depth: back - front,
        width: right - left,
        x: (left + right) / 2,
        z: (front + back) / 2,
    };
}

/** Creates the walls of one house on a foot of stone. */
function createHouse(area: SiteArea, wall: string, height: number): Parts {
    return createCornice(area, [
        { color: wall, height, reach: 0, y: height / 2 },
        { color: CONCRETE, height: 0.1, reach: 0.018, y: 0.05 },
    ]);
}

function createMainBody(): Parts {
    const { depth, width, x, z } = getCenter(MAIN);
    const wallHeight: number = MAIN_HEIGHT - PARAPET_HEIGHT;

    return [
        block(CREAM, [width, wallHeight, depth], [x, wallHeight / 2, z]),
        ...createRoof(
            {
                back: MAIN.back + 0.01,
                front: MAIN.front - 0.01,
                left: MAIN.left - 0.01,
                right: MAIN.right + 0.01,
            },
            MAIN_HEIGHT,
            CREAM,
        ),
    ];
}

/** Creates a flat roof that lies behind a low wall with a dark cover. */
export function createRoof(bounds: SiteArea, top: number, wall: string): Parts {
    const { depth, width, x, z } = getCenter(bounds);
    const base: number = top - PARAPET_HEIGHT;
    const thickness: number = 0.07;
    // The low wall would disappear in the distant model.
    if (getModelDetail() === 2) {
        return [
            block(
                ROOF,
                [width, PARAPET_HEIGHT, depth],
                [x, base + PARAPET_HEIGHT / 2, z],
            ),
        ];
    }

    const bars = [
        ...[-1, 1].map((side) => ({
            center: [x, z + (side * (depth - thickness)) / 2] as const,
            size: [width, thickness] as const,
        })),
        ...[-1, 1].map((side) => ({
            center: [x + (side * (width - thickness)) / 2, z] as const,
            size: [thickness, depth - thickness * 2] as const,
        })),
    ];

    return [
        box(ROOF, [width - 0.02, 0.02, depth - 0.02], [x, base + 0.005, z]),
        ...bars.flatMap(({ center, size }) => [
            block(
                wall,
                [size[0], PARAPET_HEIGHT, size[1]],
                [center[0], base + PARAPET_HEIGHT / 2, center[1]],
            ),
            block(
                FASCIA,
                [size[0] + 0.03, 0.03, size[1] + 0.03],
                [center[0], top + 0.01, center[1]],
            ),
        ]),
    ];
}

/** Creates the corner cafe: brick with arched windows under a hipped roof. */
function createCafe(): Parts {
    const { depth, width, x, z } = getCenter(CAFE);
    const height: number = 1.42;
    const createFace = (faceWidth: number, isFront: boolean): Parts => [
        ...createShopFront({
            door: RUST,
            doorSide: 1,
            frame: TRIM,
            goods: isFront ? 'bread' : 'dining',
            panel: WOOD_DARK,
            width: faceWidth - 0.24,
            x: 0,
        }),
        ...createShopAwning(
            'round',
            [RUST, TRIM],
            [0, AWNING_Y - 0.06],
            faceWidth - 0.22,
        ),
        ...[-0.29, 0.29].flatMap((windowX) =>
            createUpperWindow({
                frame: TRIM,
                hasFlowers: isFront,
                head: 'arch',
                size: [0.27, 0.21],
                x: windowX,
                y: UPPER_Y + 0.02,
            }),
        ),
        ...[-1, 1].flatMap((side) =>
            createPilaster(
                BRICK,
                side * (faceWidth / 2 - 0.055),
                [0, 1.3],
                0.11,
            ),
        ),
    ];

    return [
        ...createHouse(CAFE, BRICK, height),
        ...createCornice(CAFE, [
            { color: CONCRETE, height: 0.035, reach: 0.03, y: 0.655 },
            { color: CONCRETE, height: 0.035, reach: 0.03, y: 1.31 },
            { color: TRIM, height: 0.045, reach: 0.055, y: 1.385 },
        ]),
        ...createHippedRoof({
            center: [x, z],
            color: SLATE,
            eaves: height + 0.01,
            rise: 0.4,
            size: [width + 0.04, depth + 0.04],
        }),
        cylinder(FASCIA, 0.012, 0.13, [x, height + 0.48, z], 6, 'y', 0.004),
        cylinder(GOLD, 0.024, 0.03, [x, height + 0.45, z], 8, 'y'),
        ...placeOnWall(
            [
                ...createFace(width, true),
                ...createNameSign({
                    center: [0, SIGN_Y + 0.05],
                    colors: CAFE_SIGN,
                    emblem: 'cup',
                    height: 0.14,
                    letterScale: 1.25,
                    text: 'CORNER CAFE',
                    width: 1.06,
                }),
            ],
            'front',
            [x, CAFE.front],
        ),
        ...placeOnWall(
            [
                ...createFace(depth, false),
                ...createNameSign({
                    center: [0, SIGN_Y + 0.05],
                    colors: CAFE_SIGN,
                    emblem: 'cup',
                    height: 0.14,
                    letterScale: 1.25,
                    text: 'CAFE',
                    width: 0.62,
                }),
            ],
            'left',
            [CAFE.left, z],
        ),
        ...createSideWindows('left', BRICK, TRIM),
    ];
}

/** Creates the bookshop: light plaster with green shutters and flowers. */
function createBookshop(): Parts {
    const { width, x } = getCenter(BOOKSHOP);

    return [
        ...createCornice(
            {
                ...BOOKSHOP,
                left: BOOKSHOP.left + 0.02,
                right: BOOKSHOP.right - 0.02,
            },
            [
                { color: CONCRETE, height: 0.1, reach: 0.02, y: 0.05 },
                { color: TRIM, height: 0.05, reach: 0.05, y: 1.27 },
                { color: DEEP_GREEN, height: 0.03, reach: 0.075, y: 1.305 },
            ],
        ),
        ...placeOnWall(
            [
                ...createShopFront({
                    door: GREEN,
                    doorSide: -1,
                    frame: TRIM,
                    goods: 'books',
                    panel: DEEP_GREEN,
                    width: width - 0.1,
                    x: 0,
                }),
                ...createShopAwning(
                    'metal',
                    [GREEN, TRIM],
                    [0, AWNING_Y - 0.04],
                    width - 0.1,
                ),
                ...createNameSign({
                    center: [0, SIGN_Y + 0.02],
                    colors: BOOK_SIGN,
                    emblem: 'book',
                    height: 0.13,
                    letterScale: 1.3,
                    text: 'BOOKS',
                    width: 0.66,
                }),
                ...[-0.26, 0.26].flatMap((windowX) =>
                    createUpperWindow({
                        frame: TRIM,
                        hasFlowers: true,
                        head: 'flat',
                        shutters: GREEN,
                        size: [0.21, 0.27],
                        x: windowX,
                        y: UPPER_Y + 0.03,
                    }),
                ),
            ],
            'front',
            [x, BOOKSHOP.front],
        ),
    ];
}

/** Creates the hall in the middle: pillars, arches, and a clock in the gable. */
function createHall(): Parts {
    const { depth, width, x, z } = getCenter(HALL);
    const height: number = 1.5;
    const gable: PitchedRoof = {
        axis: 'z',
        center: [x, HALL.front + 0.3],
        color: SLATE,
        eaves: height + 0.01,
        finish: 'seams',
        length: 0.7,
        rise: 0.3,
        span: 1.24,
    };
    const pillars: readonly number[] = [-0.84, -0.42, 0.42, 0.84];
    const shops: readonly {
        readonly emblem: EmblemKind;
        readonly goods: GoodsKind;
        readonly doorSide: -1 | 1;
        readonly text: string;
        readonly x: number;
    }[] = [
        {
            doorSide: -1,
            emblem: 'note',
            goods: 'music',
            text: 'MUSIC',
            x: 0.42,
        },
        { doorSide: 1, emblem: 'block', goods: 'toys', text: 'TOYS', x: -0.42 },
    ];

    return [
        ...createHouse(HALL, PLASTER, height - 0.1),
        ...createRoof(HALL, height, PLASTER),
        ...createCornice(HALL, [
            { color: CONCRETE, height: 0.04, reach: 0.035, y: 0.66 },
            { color: CONCRETE, height: 0.03, reach: 0.04, y: 1.33 },
            { color: TRIM, height: 0.04, reach: 0.065, y: 1.375 },
        ]),
        ...createPitchedRoof(gable),
        createGableWall(PLASTER, gable, 0.62),
        ...placeOnWall(createClock(0, height + 0.125, 0.105), 'front', [
            x,
            HALL.front + 0.3 - 0.31,
        ]),
        ...placeOnWall(
            [
                ...pillars.flatMap((pillarX) =>
                    createPilaster(TRIM, pillarX, [0.66, 1.33], 0.085),
                ),
                ...[-0.84, 0, 0.84].flatMap((pillarX) =>
                    createPilaster(CONCRETE, pillarX, [0, 0.66], 0.1),
                ),
                ...shops.flatMap(
                    ({ doorSide, emblem, goods, text, x: shopX }) => [
                        ...createShopFront({
                            door: TEAL,
                            doorSide,
                            frame: TRIM,
                            goods,
                            panel: TEAL,
                            width: 0.72,
                            x: shopX,
                        }),
                        ...createShopAwning(
                            'canopy',
                            [TEAL, TRIM],
                            [shopX, AWNING_Y - 0.02],
                            0.74,
                        ),
                        ...createNameSign({
                            center: [shopX, SIGN_Y + 0.02],
                            colors: HALL_SIGN,
                            emblem,
                            height: 0.13,
                            letterScale: 1.3,
                            text,
                            width: 0.62,
                        }),
                    ],
                ),
                // A group of three arches below the clock.
                ...[-0.63, -0.25, 0, 0.25, 0.63].flatMap((windowX) =>
                    createUpperWindow({
                        frame: FASCIA,
                        head: 'arch',
                        size: [0.19, 0.24],
                        x: windowX,
                        y: UPPER_Y + 0.02,
                    }),
                ),
                ...createWallLantern(0, 0.5),
            ],
            'front',
            [x, HALL.front],
        ),
        // The low wall behind the gable hides machines from the street.
        block(METAL, [0.5, 0.16, 0.3], [x - 0.5, height - 0.01, z + depth / 4]),
        ...[-0.62, -0.38].map((fanX) =>
            cylinder(
                FASCIA,
                0.08,
                0.02,
                [x + fanX, height + 0.075, z + depth / 4],
                10,
                'y',
            ),
        ),
        block(
            CONCRETE,
            [0.24, 0.1, 0.24],
            [x + width / 2 - 0.4, height - 0.04, z + depth / 4],
        ),
    ];
}

/** Creates a clock with a light face. */
function createClock(x: number, y: number, radius: number): Parts {
    return [
        cylinder(FASCIA, radius, 0.05, [x, y, -0.012], 24),
        cylinder(TRIM, radius * 0.84, 0.06, [x, y, -0.014], 24),
        ...[0, 1, 2, 3].map((hour) =>
            box(FASCIA, [0.012, 0.022, 0.064], [0, radius * 0.66, -0.014])
                .rotateZ((hour * Math.PI) / 2)
                .translate(x, y, 0),
        ),
        box(
            FASCIA,
            [0.013, radius * 0.6, 0.068],
            [x, y + radius * 0.26, -0.014],
        ),
        box(FASCIA, [0.013, radius * 0.45, 0.068], [0, radius * 0.18, -0.014])
            .rotateZ(1.2)
            .translate(x, y, 0),
    ];
}

/** Creates the lobby of the offices below a bay window and a steep roof. */
function createOffices(): Parts {
    const { width, x } = getCenter(OFFICES);
    const bayWidth: number = 0.72;
    const bayDepth: number = 0.11;
    const bayY: number = 0.98;

    return [
        ...createCornice(
            {
                ...OFFICES,
                left: OFFICES.left + 0.02,
                right: OFFICES.right - 0.02,
            },
            [
                { color: BRICK_PALE, height: 1.24, reach: 0.012, y: 0.62 },
                { color: CONCRETE, height: 0.1, reach: 0.03, y: 0.05 },
                { color: TRIM, height: 0.045, reach: 0.045, y: 1.235 },
            ],
        ),
        // Slate closes the top between both neighbours.
        ...[0, 1, 2].map((row) =>
            hull(
                SLATE,
                {
                    maxX: 0.15 - row * 0.028,
                    minX: -0.14,
                    width: width - 0.01,
                    y: 1.255 + row * 0.062,
                },
                {
                    maxX: 0.11 - row * 0.028,
                    minX: -0.14,
                    width: width - 0.01,
                    y: 1.32 + row * 0.062,
                },
                0.004,
            )
                .rotateY(Math.PI / 2)
                .translate(x, 0, OFFICES.front + 0.13),
        ),
        block(FASCIA, [width, 0.03, 0.22], [x, 1.455, OFFICES.front + 0.16]),
        ...placeOnWall(
            [
                ...[-1, 1].flatMap((side) =>
                    createShopDoor({
                        color: WOOD,
                        room: LIGHT,
                        width: 0.2,
                        x: side * 0.108,
                    }),
                ),
                ...[-0.34, 0.34].flatMap((windowX) =>
                    createShopWindow({
                        bottom: 0.19,
                        height: 0.34,
                        room: LIGHT,
                        sill: TRIM,
                        width: 0.17,
                        x: windowX,
                    }),
                ),
                ...createShopAwning(
                    'canopy',
                    [FASCIA, GOLD],
                    [0, AWNING_Y - 0.02],
                    0.86,
                ),
                ...createNameSign({
                    center: [0, AWNING_Y + 0.085],
                    colors: OFFICE_SIGN,
                    height: 0.12,
                    letterScale: 1.25,
                    text: 'OFFICES',
                    width: 0.62,
                    // The board stands on the edge of the canopy.
                }).map((part) => part.translate(0, 0, -0.17)),
                // The bay window.
                block(
                    TRIM,
                    [bayWidth, 0.38, bayDepth],
                    [0, bayY, -bayDepth / 2],
                ),
                block(
                    SLATE,
                    [bayWidth + 0.06, 0.035, bayDepth + 0.03],
                    [0, bayY + 0.2, -bayDepth / 2],
                ),
                block(
                    TRIM,
                    [bayWidth - 0.1, 0.04, bayDepth - 0.03],
                    [0, bayY - 0.2, -bayDepth / 2 + 0.01],
                ),
                ...[-0.22, 0, 0.22].flatMap((windowX) => [
                    box(
                        GLASS,
                        [0.18, 0.27, 0.02],
                        [windowX, bayY + 0.015, -bayDepth],
                    ),
                    box(
                        FASCIA,
                        [0.18, 0.012, 0.03],
                        [windowX, bayY + 0.06, -bayDepth],
                    ),
                    box(
                        FASCIA,
                        [0.01, 0.27, 0.03],
                        [windowX, bayY + 0.015, -bayDepth],
                    ),
                ]),
                ...[-1, 1].map((side) =>
                    box(
                        GLASS,
                        [0.02, 0.27, bayDepth - 0.04],
                        [(side * bayWidth) / 2, bayY + 0.015, -bayDepth / 2],
                    ),
                ),
                ...[-0.45, 0.45].flatMap((lanternX) =>
                    createWallLantern(lanternX, 0.48),
                ),
            ],
            'front',
            [x, OFFICES.front - 0.012],
        ),
    ];
}

/** Creates the store for clothes: dark brick with wide windows of steel. */
function createClothesStore(): Parts {
    const { depth, width, x, z } = getCenter(CLOTHES);
    const height: number = 1.46;
    const createFace = (faceWidth: number, isFront: boolean): Parts => [
        ...createShopFront({
            door: OXBLOOD,
            doorSide: -1,
            frame: FASCIA,
            goods: 'clothes',
            panel: WOOD_DARK,
            width: faceWidth - 0.26,
            x: 0,
        }),
        ...createShopAwning(
            'canopy',
            [WOOD_DARK, TRIM],
            [0, AWNING_Y - 0.01],
            faceWidth - 0.2,
        ),
        ...createNameSign({
            center: [0, SIGN_Y + 0.02],
            colors: CLOTHES_SIGN,
            emblem: 'jacket',
            height: 0.14,
            letterScale: 1.25,
            text: 'OUTFITTERS',
            width: 1,
        }),
        ...createSteelWindow(0, [faceWidth - 0.42, 0.34]),
        ...[-1, 1].flatMap((side) =>
            createPilaster(
                BRICK_BROWN,
                side * (faceWidth / 2 - 0.06),
                [0, 1.34],
                0.12,
            ),
        ),
        // Headers of brick stand out below the top.
        ...Array.from({ length: isFront ? 9 : 7 }, (_, index) =>
            box(
                BRICK_BROWN,
                [0.05, 0.05, 0.05],
                [(index - (isFront ? 4 : 3)) * 0.125, 1.29, -0.012],
            ),
        ),
    ];

    return [
        ...createHouse(CLOTHES, BRICK_BROWN, height - 0.1),
        ...createRoof(CLOTHES, height, BRICK_BROWN),
        ...createCornice(CLOTHES, [
            { color: CONCRETE, height: 0.03, reach: 0.03, y: 0.66 },
            { color: CONCRETE, height: 0.035, reach: 0.045, y: 1.345 },
        ]),
        // The middle of the front rises in two steps with a round sign.
        ...(
            [
                [0.84, 0.13],
                [0.46, 0.26],
            ] as const
        ).flatMap(([stepWidth, rise]) => [
            block(
                BRICK_BROWN,
                [stepWidth, rise, 0.1],
                [x, height + rise / 2, CLOTHES.front + 0.05],
            ),
            block(
                CONCRETE,
                [stepWidth + 0.05, 0.032, 0.15],
                [x, height + rise + 0.008, CLOTHES.front + 0.05],
            ),
        ]),
        ...placeOnWall(
            [
                ...createFace(width, true),
                ...createRoundSign('jacket', [0, height + 0.1], 0.115, {
                    board: TRIM,
                    border: WOOD_DARK,
                }),
            ],
            'front',
            [x, CLOTHES.front],
        ),
        ...placeOnWall(createFace(depth, false), 'right', [CLOTHES.right, z]),
        ...createSideWindows('right', BRICK_BROWN, FASCIA),
    ];
}

/** Creates a wide upper window of narrow steel bars. */
function createSteelWindow(
    x: number,
    [width, height]: readonly [width: number, height: number],
): Parts {
    const columns: number = 6;
    const y: number = UPPER_Y + 0.045;

    return [
        block(
            CONCRETE,
            [width + 0.14, 0.045, 0.07],
            [x, y + height / 2 + 0.035, 0],
        ),
        box(FASCIA, [width + 0.04, height + 0.04, 0.05], [x, y, 0]),
        box(GLASS, [width, height, 0.06], [x, y, 0]),
        ...Array.from({ length: columns - 1 }, (_, index) =>
            box(
                FASCIA,
                [index === 2 ? 0.03 : 0.013, height, 0.072],
                [x + ((index + 1) / columns - 0.5) * width, y, 0],
            ),
        ),
        ...[-0.17, 0.17].map((share) =>
            box(FASCIA, [width, 0.013, 0.072], [x, y + share * height, 0]),
        ),
        block(
            CONCRETE,
            [width + 0.11, 0.032, 0.1],
            [x, y - height / 2 - 0.03, 0],
        ),
    ];
}

/** Creates the wall behind a corner house, with a door for the staff. */
function createSideWindows(
    side: 'left' | 'right',
    wall: string,
    frame: string,
): Parts {
    const front: number = CAFE.back;
    const length: number = MAIN.back - front;
    const z: number = (front + MAIN.back) / 2;
    const wallX: number = side === 'left' ? MAIN.left : MAIN.right;
    const windowStyle: Omit<UpperWindow, 'x' | 'y'> = {
        frame,
        head: 'keystone',
        size: [0.26, 0.27],
    };

    return placeOnWall(
        [
            block(wall, [length, 0.66, 0.03], [0, 0.33, 0]),
            block(CONCRETE, [length + 0.01, 0.1, 0.05], [0, 0.05, 0]),
            block(CONCRETE, [length + 0.01, 0.04, 0.06], [0, 0.67, 0]),
            block(TRIM, [length, 0.04, 0.08], [0, 1.22, 0]),
            ...[-0.25, 0.25].flatMap((x) => [
                ...createUpperWindow({ ...windowStyle, x, y: UPPER_Y - 0.03 }),
                ...createUpperWindow({
                    ...windowStyle,
                    head: 'flat',
                    x,
                    y: 0.4,
                }),
            ]),
            ...createPilaster(wall, length / 2 - 0.05, [0, 1.2], 0.1),
            ...createPilaster(wall, 0.05 - length / 2, [0, 1.2], 0.1),
        ],
        side,
        [wallX, z],
    );
}

/** Walls of the five houses at the parking; x runs from the right end. */
const REAR_HOUSES: readonly {
    readonly frame: string;
    readonly head: UpperWindow['head'];
    readonly left: number;
    readonly right: number;
    readonly shutters?: string;
    readonly wall: string;
}[] = [
    {
        frame: FASCIA,
        head: 'flat',
        left: -3.24,
        right: -1.95,
        wall: BRICK_BROWN,
    },
    {
        frame: TRIM,
        head: 'keystone',
        left: -1.95,
        right: -0.9,
        wall: BRICK_PALE,
    },
    { frame: FASCIA, head: 'arch', left: -0.9, right: 0.9, wall: PLASTER },
    {
        frame: TRIM,
        head: 'flat',
        left: 0.9,
        right: 1.95,
        shutters: GREEN,
        wall: CREAM,
    },
    { frame: TRIM, head: 'arch', left: 1.95, right: 3.24, wall: BRICK },
];

/** Creates the wall at the parking and at the place for deliveries. */
function createBack(): Parts {
    return placeOnWall(
        [
            ...REAR_HOUSES.flatMap(
                ({ frame, head, left, right, shutters, wall }, index) => {
                    const x: number = (left + right) / 2;
                    const width: number = right - left;
                    const offsets: readonly number[] =
                        width > 1.5 ? [-0.56, 0, 0.56] : [-0.27, 0.27];

                    return [
                        box(wall, [width, 1.14, 0.03], [x, 0.57, 0]),
                        // The cornices step from house to house.
                        block(
                            index % 2 === 0 ? CONCRETE : TRIM,
                            [width - 0.02, 0.05, 0.09],
                            [x, index % 2 === 0 ? 1.175 : 1.145, 0],
                        ),
                        ...offsets.flatMap((offset) =>
                            createUpperWindow({
                                frame,
                                head,
                                shutters,
                                size: [0.22, head === 'arch' ? 0.18 : 0.25],
                                x: x + offset,
                                y: head === 'arch' ? 0.9 : 0.93,
                            }),
                        ),
                    ];
                },
            ),
            ...[-3.18, -1.95, -0.9, 0.9, 1.95, 3.18].flatMap((x) =>
                createPilaster(CONCRETE, x, [0, 1.17], 0.09),
            ),
            block(CONCRETE, [6.46, 0.035, 0.05], [0, 0.69, 0]),
            block(CONCRETE, [6.46, 0.1, 0.05], [0, 0.05, 0]),
            // Deliveries.
            ...createRollerGate(-2.2, 0.6),
            ...createShopAwning('canopy', [FASCIA, TRIM], [-2.2, 0.57], 0.72),
            ...createServiceDoor(-2.83),
            ...[-0.78 - 0.32, 2.62].flatMap(createServiceDoor),
            ...createRearEntrance(0.62),
            // Show windows make the walk from the parking less blank.
            ...(
                [
                    [-0.3, 0.62, 'toys'],
                    [1.42, 0.6, 'books'],
                    [2.16, 0.3, 'bread'],
                ] as const
            ).flatMap(([x, width, goods]) =>
                createShopWindow({
                    bottom: 0.22,
                    goods: getGoods(goods),
                    height: 0.3,
                    room: LIGHT,
                    sill: TRIM,
                    width,
                    x,
                }),
            ),
            ...createShopAwning('metal', [GREEN, TRIM], [1.42, 0.57], 0.7),
            ...createShopAwning('round', [RUST, TRIM], [2.16, 0.56], 0.38),
            ...createBladeSign('cup', [3.02, 0.6], 0.085, CAFE_SIGN),
            ...createBladeSign('book', [1.02, 0.6], 0.085, BOOK_SIGN),
            ...createLadder(-1.5),
        ],
        'back',
        [getCenter(MAIN).x, MAIN.back],
    );
}

/** Creates the glazed entrance from the parking. */
function createRearEntrance(x: number): Parts {
    return [
        box(TEAL, [0.56, 0.58, 0.05], [x, 0.34, 0]),
        ...[-1, 1].flatMap((side) =>
            createShopDoor({
                color: TEAL,
                frame: TRIM,
                room: LIGHT,
                width: 0.2,
                x: x + side * 0.11,
            }),
        ),
        ...createShopAwning('canopy', [TEAL, TRIM], [x, 0.57], 0.72),
        ...createNameSign({
            center: [x, 0.7],
            colors: HALL_SIGN,
            height: 0.12,
            letterScale: 1.2,
            text: 'ENTRANCE',
            width: 0.66,
        }),
    ];
}

/** Creates the ladder of the technicians to the roof. */
function createLadder(x: number): Parts {
    const height: number = 1.12;
    const rungCount: number = 12;

    return [
        ...[-1, 1].map((side) =>
            box(
                METAL,
                [0.012, height, 0.02],
                [x + side * 0.06, 0.26 + height / 2, -0.06],
            ),
        ),
        ...Array.from({ length: rungCount }, (_, index) =>
            box(
                METAL,
                [0.12, 0.012, 0.012],
                [x, 0.3 + (index * (height - 0.08)) / (rungCount - 1), -0.06],
            ),
        ),
    ];
}

/** Creates a glass roof over the lobby and machines behind a screen. */
function createRoofscape(): Parts {
    const atriumRise: number = 0.14;
    const screenZ: number = -1.22;

    return [
        // A long skylight with bars of white steel.
        block(TRIM, [0.9, 0.1, 0.5], [1.78, ROOF_Y + 0.05, -1.35]),
        hull(
            SKYLIGHT,
            { maxX: 0.44, minX: -0.44, width: 0.48, y: ROOF_Y + 0.1 },
            {
                maxX: 0.44,
                minX: -0.44,
                width: 0.03,
                y: ROOF_Y + 0.1 + atriumRise,
            },
        ).translate(1.78, 0, -1.35),
        ...[-0.44, -0.22, 0, 0.22, 0.44].map((offset) =>
            hull(
                TRIM,
                {
                    maxX: 0.011,
                    minX: -0.011,
                    width: 0.5,
                    y: ROOF_Y + 0.108,
                },
                {
                    maxX: 0.011,
                    minX: -0.011,
                    width: 0.03,
                    y: ROOF_Y + 0.112 + atriumRise,
                },
            ).translate(1.78 + offset, 0, -1.35),
        ),
        // Air conditioners stand in one row behind low slats.
        ...createAirConditioner(-2.1, -0.82, ROOF_Y),
        ...createAirConditioner(-1.3, -0.82, ROOF_Y),
        ...createAirConditioner(2.85, -0.84, ROOF_Y),
        ...[0.05, 0.11, 0.17].map((y) =>
            box(WOOD, [1.66, 0.035, 0.02], [-1.7, ROOF_Y + y, screenZ]),
        ),
        ...[-2.5, -1.7, -0.9].map((x) =>
            box(WOOD_DARK, [0.03, 0.21, 0.035], [x, ROOF_Y + 0.1, screenZ]),
        ),
        block(METAL, [1, 0.07, 0.1], [-0.4, ROOF_Y + 0.05, -0.82]),
        block(METAL, [0.1, 0.07, 0.5], [0.06, ROOF_Y + 0.05, -1.1]),
        block(CONCRETE, [0.24, 0.1, 0.24], [0.75, ROOF_Y + 0.05, -0.62]),
        ...[1.25, 1.45, 2.3].flatMap((x) => [
            cylinder(METAL, 0.04, 0.14, [x, ROOF_Y + 0.07, -0.66], 8, 'y'),
            cylinder(FASCIA, 0.055, 0.025, [x, ROOF_Y + 0.15, -0.66], 8, 'y'),
        ]),
        // Skylights of the rooms behind the bookshop.
        ...[-1.35, -0.85].flatMap((x) => [
            block(TRIM, [0.34, 0.06, 0.26], [x, ROOF_Y + 0.03, -1.8]),
            box(SKYLIGHT, [0.28, 0.07, 0.2], [x, ROOF_Y + 0.03, -1.8]),
        ]),
    ];
}

/** Creates a unit with two fans on a low frame. */
export function createAirConditioner(x: number, z: number, y: number): Parts {
    return [
        block(ROOF, [0.62, 0.04, 0.4], [x, y + 0.02, z]),
        block(CONCRETE, [0.58, 0.2, 0.36], [x, y + 0.13, z]),
        ...[-1, 1].map((side) =>
            cylinder(
                ROOF,
                0.11,
                0.02,
                [x + side * 0.14, y + 0.235, z],
                12,
                'y',
            ),
        ),
        box(METAL, [0.5, 0.1, 0.375], [x, y + 0.13, z]),
    ];
}
