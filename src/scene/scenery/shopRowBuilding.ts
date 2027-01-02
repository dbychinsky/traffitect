import type { BufferGeometry } from 'three';
import { block, box, cylinder } from '#/scene/models/modelParts';
import {
    createSignLamp,
    createWallLantern,
} from '#/scene/scenery/groceryStoreFacade';
import {
    createRoofUnit,
    createVent,
    createWalls,
    measure,
} from '#/scene/scenery/localBusinessParts';
import { createSiding } from '#/scene/scenery/localShopDetails';
import { createPitchedRoof } from '#/scene/scenery/pitchedRoofs';
import { createShopAwning, type AwningKind } from '#/scene/scenery/shopAwnings';
import {
    createBladeSign,
    createNameSign,
    createRoundSign,
    type EmblemKind,
    type SignColors,
} from '#/scene/scenery/shopEmblems';
import { getGoods, type GoodsKind } from '#/scene/scenery/shopGoods';
import { createRoof } from '#/scene/scenery/shoppingCenterBuilding';
import { placeOnWall } from '#/scene/scenery/shoppingCenterFacade';
import {
    createShopSetting,
    createYardSetting,
    type ShopSetting,
} from '#/scene/scenery/shopSettings';
import { createShopDoor, createShopWindow } from '#/scene/scenery/shopWindows';
import { BUSINESS_SITES } from '#/scenery/localBusinessLayout';
import { sceneColors } from '#/shared/theme/colors';

/*
 * Four narrow shops under one flat roof. Each has its own wall, crown, awning,
 * sign, and things before the door. The second row has the same outline, because
 * both rows share one shadow.
 */

type Parts = readonly BufferGeometry[];

const {
    blossomPink: PINK,
    foliageDark: DARK_GREEN,
    depotRoof: TEAL,
    sceneryBrick: BRICK,
    sceneryBrickBrown: BRICK_BROWN,
    sceneryBrickLight: BRICK_LIGHT,
    sceneryBrickPale: BRICK_PALE,
    sceneryCanvasGreen: GREEN,
    sceneryCanvasRed: RUST,
    sceneryCanvasTan: TAN,
    sceneryConcrete: STONE,
    sceneryCropGold: GOLD,
    sceneryDoor: OXBLOOD,
    sceneryFrame: DARK,
    sceneryGlass: GLASS,
    sceneryPanelGreen: PALE_GREEN,
    sceneryPlaster: PLASTER,
    sceneryRoofBrown: ROOF_BROWN,
    sceneryTrim: TRIM,
    sceneryWater: LIGHT_BLUE,
    sceneryWood: WOOD,
    sceneryWoodDark: WOOD_DARK,
    vehicleFront: LIGHT,
} = sceneColors;

/** Shape of the top of a front; each place in the row has its own. */
type Crown = 'arch' | 'cornice' | 'gable' | 'steps';

interface Shop {
    readonly awning: readonly [kind: AwningKind, color: string, accent: string];
    readonly door: string;
    readonly emblem: EmblemKind;
    readonly frame: string;
    readonly goods: GoodsKind;
    readonly isBoarded: boolean;
    readonly name: string;
    /** Material below the window. */
    readonly panel: string;
    readonly setting: ShopSetting;
    readonly sign: SignColors;
    readonly wall: string;
}

const ROWS: readonly (readonly Shop[])[] = [
    [
        {
            awning: ['round', TAN, TRIM],
            door: WOOD,
            emblem: 'bread',
            frame: WOOD_DARK,
            goods: 'bread',
            isBoarded: false,
            name: 'BAKERY',
            panel: WOOD_DARK,
            setting: 'bakery',
            sign: { board: WOOD_DARK, border: GOLD, letters: TRIM },
            wall: BRICK_LIGHT,
        },
        {
            awning: ['canopy', DARK, RUST],
            door: OXBLOOD,
            emblem: 'scissors',
            frame: DARK,
            goods: 'barber',
            isBoarded: false,
            name: 'BARBER',
            panel: DARK,
            setting: 'barber',
            sign: { board: DARK, border: TRIM, letters: TRIM },
            wall: PLASTER,
        },
        {
            awning: ['scallops', PINK, TRIM],
            door: GREEN,
            emblem: 'flower',
            frame: TRIM,
            goods: 'flowers',
            isBoarded: true,
            name: 'FLORIST',
            panel: GREEN,
            setting: 'florist',
            sign: { board: TRIM, border: PINK, letters: DARK_GREEN },
            wall: PALE_GREEN,
        },
        {
            awning: ['canopy', TEAL, TRIM],
            door: TEAL,
            emblem: 'washer',
            frame: TRIM,
            goods: 'laundry',
            isBoarded: false,
            name: 'LAUNDRY',
            panel: LIGHT_BLUE,
            setting: 'laundry',
            sign: { board: TEAL, border: TRIM, letters: TRIM },
            wall: PLASTER,
        },
    ],
    [
        {
            awning: ['round', GREEN, TRIM],
            door: GREEN,
            emblem: 'book',
            frame: DARK,
            goods: 'books',
            isBoarded: false,
            name: 'BOOKS',
            panel: WOOD_DARK,
            setting: 'books',
            sign: { board: DARK, border: GOLD, letters: GOLD },
            wall: BRICK_BROWN,
        },
        {
            awning: ['canopy', RUST, TRIM],
            door: RUST,
            emblem: 'cheese',
            frame: TRIM,
            goods: 'deli',
            isBoarded: false,
            name: 'DELI',
            panel: RUST,
            setting: 'deli',
            sign: { board: TRIM, border: RUST, letters: RUST },
            wall: PLASTER,
        },
        {
            awning: ['scallops', LIGHT_BLUE, TRIM],
            door: OXBLOOD,
            emblem: 'gift',
            frame: TRIM,
            goods: 'gifts',
            isBoarded: true,
            name: 'GIFTS',
            panel: WOOD_DARK,
            setting: 'gifts',
            sign: { board: OXBLOOD, border: TRIM, letters: TRIM },
            wall: WOOD,
        },
        {
            awning: ['canopy', DARK, GOLD],
            door: DARK,
            emblem: 'mirror',
            frame: DARK,
            goods: 'salon',
            isBoarded: false,
            name: 'SALON',
            panel: DARK,
            setting: 'salon',
            sign: { board: TRIM, border: GOLD, letters: DARK },
            wall: BRICK,
        },
    ],
];
const CROWNS: readonly { readonly crown: Crown; readonly height: number }[] = [
    { crown: 'arch', height: 0.87 },
    { crown: 'cornice', height: 0.9 },
    { crown: 'gable', height: 0.84 },
    { crown: 'steps', height: 0.86 },
];

const AREA = BUSINESS_SITES['local-shops'].building;
const { depth: DEPTH, width: WIDTH, x: X, z: Z } = measure(AREA);
const UNIT_WIDTH: number = WIDTH / 4;
const ROOF_Y: number = 0.74;
/** Depth of the part that rises above the common roof. */
const FRONT_DEPTH: number = 0.32;
const WINDOW_WIDTH: number = 0.68;
const AWNING_Y: number = 0.53;
const SIGN_Y: number = 0.745;

/** Creates a row of four shops without its surroundings. */
export function createShopRow(variant: number): Parts {
    const shops: readonly Shop[] = ROWS[variant];

    return [
        ...createHall(shops),
        ...shops.flatMap((shop, index) => {
            const unitX: number = AREA.left + (index + 0.5) * UNIT_WIDTH;

            return [
                ...createFront(shop, index).map((part) =>
                    part.translate(unitX, 0, AREA.front),
                ),
                ...placeOnWall(createRear(shop), 'back', [unitX, AREA.back]),
            ];
        }),
        ...createEnds(shops),
        ...createRoofscape(),
    ];
}

function createHall(shops: readonly Shop[]): Parts {
    return [
        ...createWalls(
            { ...AREA, front: AREA.front + 0.08 },
            ROOF_Y,
            BRICK_PALE,
        ),
        ...createRoof(
            { ...AREA, front: AREA.front + 0.3 },
            ROOF_Y + 0.105,
            BRICK_PALE,
        ),
        // The end shops continue around the corners.
        ...(
            [
                [shops[0], AREA.left],
                [shops[3], AREA.right],
            ] as const
        ).map(([{ wall }, x]) =>
            box(
                wall,
                [0.03, ROOF_Y - 0.02, DEPTH - 0.34],
                [x, ROOF_Y / 2, Z + 0.15],
            ),
        ),
    ];
}

/** Creates the front of a shop with its middle at zero. */
function createFront(shop: Shop, index: number): Parts {
    const { awning, door, emblem, frame, goods, name, panel, setting, sign } =
        shop;
    const { crown, height } = CROWNS[index];
    const width: number = UNIT_WIDTH - 0.012;
    // Two neighbouring doors stand apart from each other.
    const side: -1 | 1 = index % 2 === 0 ? 1 : -1;
    const windowX: number = -side * 0.18;
    const doorX: number = side * 0.39;
    const [awningKind, color, accent] = awning;
    const edgeX: number = side * (width / 2 - 0.05);

    return [
        block(
            shop.wall,
            [width, height, FRONT_DEPTH],
            [0, height / 2, FRONT_DEPTH / 2],
        ),
        ...(shop.isBoarded
            ? createSiding(shop.wall, width - 0.02, [0.14, height - 0.03])
            : []),
        block(
            STONE,
            [width + 0.004, 0.09, FRONT_DEPTH + 0.03],
            [0, 0.045, FRONT_DEPTH / 2],
        ),
        ...createCrown(shop, crown, height, width),
        // A frame of wood joins the window and the door.
        box(panel, [width - 0.1, 0.5, 0.03], [0, 0.31, -0.002]),
        ...createShopWindow({
            bottom: 0.2,
            frame,
            goods: getGoods(goods),
            height: 0.33,
            room: LIGHT,
            sill: TRIM,
            width: WINDOW_WIDTH,
            x: windowX,
        }),
        ...[-0.17, 0.17].map((offset) =>
            box(frame, [0.28, 0.065, 0.045], [windowX + offset, 0.108, 0]),
        ),
        ...createShopDoor({
            color: door,
            frame,
            room: LIGHT,
            width: 0.235,
            x: doorX,
        }),
        ...createShopAwning(
            awningKind,
            [color, accent],
            [0, AWNING_Y],
            width - 0.1,
        ),
        ...createNameSign({
            center: [0, SIGN_Y],
            colors: sign,
            emblem,
            height: 0.155,
            letterScale: 1.4,
            text: name,
            width: 0.94,
        }),
        ...[-0.26, 0.26].flatMap((x) => createSignLamp(x, SIGN_Y + 0.11)),
        ...createBladeSign(emblem, [-edgeX, 0.56], 0.085, sign),
        ...createShopSetting(setting, { doorX, edgeX, windowX }),
    ];
}

/** Creates the top of a front. */
function createCrown(
    { emblem, sign, wall }: Shop,
    crown: Crown,
    height: number,
    width: number,
): Parts {
    const z: number = FRONT_DEPTH / 2;
    const cornice = (
        color: string,
        [length, thickness]: readonly [number, number],
        y: number,
        reach: number,
        x: number = 0,
    ): BufferGeometry =>
        block(color, [length, thickness, FRONT_DEPTH + reach * 2], [x, y, z]);

    switch (crown) {
        case 'arch': {
            const radius: number = 0.3;
            const centerY: number = height - 0.09;

            return [
                ...[-1, 1].map((side) =>
                    cornice(
                        STONE,
                        [width / 2 - radius + 0.02, 0.045],
                        height + 0.01,
                        0.025,
                        (side * (width / 2 + radius - 0.02)) / 2,
                    ),
                ),
                cylinder(
                    STONE,
                    radius,
                    FRONT_DEPTH + 0.05,
                    [0, centerY, z],
                    28,
                ),
                cylinder(
                    wall,
                    radius - 0.04,
                    FRONT_DEPTH + 0.062,
                    [0, centerY, z],
                    28,
                ),
                ...createRoundSign(emblem, [0, centerY + 0.135], 0.1, sign).map(
                    (part) => part.translate(0, 0, -0.03),
                ),
            ];
        }
        case 'cornice':
            return [
                cornice(TRIM, [width, 0.035], height - 0.05, 0.02),
                cornice(DARK, [width + 0.004, 0.05], height - 0.005, 0.045),
                ...[-0.5, -0.25, 0, 0.25, 0.5].map((x) =>
                    block(TRIM, [0.05, 0.05, 0.05], [x, height - 0.05, -0.03]),
                ),
                // A low rise carries the middle of the cornice.
                block(
                    wall,
                    [0.46, 0.1, FRONT_DEPTH - 0.02],
                    [0, height + 0.05, z],
                ),
                cornice(DARK, [0.52, 0.035], height + 0.11, 0.02),
            ];
        case 'gable':
            return createGableCrown({ emblem, sign, wall }, height, width);
        case 'steps':
            return [
                cornice(TRIM, [width + 0.004, 0.04], height, 0.025),
                block(
                    wall,
                    [0.72, 0.1, FRONT_DEPTH - 0.01],
                    [0, height + 0.06, z],
                ),
                cornice(TRIM, [0.77, 0.035], height + 0.11, 0.022),
                block(
                    wall,
                    [0.36, 0.09, FRONT_DEPTH - 0.02],
                    [0, height + 0.16, z],
                ),
                cornice(TRIM, [0.41, 0.032], height + 0.205, 0.02),
            ];
    }
}

/** Creates a pitched roof above a front, with a round sign below its ridge. */
function createGableCrown(
    { emblem, sign, wall }: Pick<Shop, 'emblem' | 'sign' | 'wall'>,
    height: number,
    width: number,
): Parts {
    const rise: number = 0.33;
    const length: number = 0.62;
    const z: number = length / 2 - 0.07;
    const steps: number = 6;

    return [
        // The wall of the gable rises in narrow boards.
        ...Array.from({ length: steps }, (_, index) => {
            const share: number = (index + 0.5) / steps;

            return box(
                wall,
                [width * (1 - share), rise / steps + 0.004, length - 0.14],
                [0, height + share * rise - 0.02, length / 2 - 0.07],
            );
        }),
        ...createPitchedRoof({
            axis: 'z',
            center: [0, z],
            color: ROOF_BROWN,
            eaves: height - 0.01,
            finish: 'shingles',
            length,
            rise,
            span: width + 0.06,
        }),
        ...createRoundSign(emblem, [0, height + 0.115], 0.105, sign).map(
            (part) => part.translate(0, 0, -0.004),
        ),
    ];
}

/** Creates the door for the staff in the colours of the shop. */
function createRear(shop: Shop): Parts {
    const { door, emblem, frame, name, setting, sign, wall } = shop;

    return [
        box(wall, [UNIT_WIDTH - 0.05, 0.6, 0.03], [0, 0.42, 0]),
        box(TRIM, [UNIT_WIDTH - 0.03, 0.03, 0.05], [0, 0.715, 0]),
        ...createShopDoor({
            color: door,
            frame,
            width: 0.22,
            x: 0.28,
        }).map((part) => part.translate(0, -0.03, -0.012)),
        block(frame, [0.36, 0.03, 0.17], [0.28, 0.575, -0.08]),
        ...createShopWindow({
            bottom: 0.3,
            frame,
            height: 0.2,
            sill: TRIM,
            width: 0.32,
            x: -0.3,
        }).map((part) => part.translate(0, 0, -0.012)),
        ...createWallLantern(0.06, 0.48).map((part) =>
            part.translate(0, 0, -0.014),
        ),
        ...createNameSign({
            center: [-0.28, 0.63],
            colors: sign,
            emblem,
            height: 0.105,
            letterScale: 0.95,
            text: name,
            width: 0.56,
        }).map((part) => part.translate(0, 0, -0.012)),
        ...createYardSetting(setting),
    ];
}

/** Creates the walls at both ends of the row: a window and a round sign. */
function createEnds(shops: readonly Shop[]): Parts {
    const createEnd = (
        { awning, emblem, frame, goods, sign }: Shop,
        signX: number,
        hasAwning: boolean,
    ): Parts => {
        const [kind, color, accent] = awning;

        return [
            ...createShopWindow({
                bottom: 0.2,
                frame,
                goods: getGoods(goods),
                height: 0.33,
                room: LIGHT,
                sill: TRIM,
                width: 0.56,
                x: 0,
            }),
            ...(hasAwning
                ? createShopAwning(kind, [color, accent], [0, AWNING_Y], 0.68)
                : []),
            ...createRoundSign(emblem, [signX, 0.42], 0.14, sign),
        ];
    };
    const windowZ: number = AREA.front + 0.62;

    return [
        // The hedge beside the bakery leaves no room for an awning.
        ...placeOnWall(createEnd(shops[0], -0.56, false), 'left', [
            AREA.left - 0.015,
            windowZ,
        ]),
        ...placeOnWall(createEnd(shops[3], 0.56, true), 'right', [
            AREA.right + 0.015,
            windowZ,
        ]),
    ];
}

/** Creates an oven chimney, a small glass house, and machines on the roof. */
function createRoofscape(): Parts {
    const unitX = (index: number): number =>
        AREA.left + (index + 0.5) * UNIT_WIDTH;

    return [
        // The bakery.
        block(BRICK, [0.2, 0.44, 0.2], [unitX(0) - 0.24, ROOF_Y + 0.22, 0.3]),
        block(STONE, [0.26, 0.04, 0.26], [unitX(0) - 0.24, ROOF_Y + 0.45, 0.3]),
        cylinder(
            BRICK_BROWN,
            0.05,
            0.08,
            [unitX(0) - 0.24, ROOF_Y + 0.5, 0.3],
            10,
            'y',
            0.04,
        ),
        ...createRoofUnit(unitX(0) + 0.24, ROOF_Y, 0.2),
        ...createRoofUnit(unitX(1) + 0.1, ROOF_Y, 0.22),
        ...createVent(unitX(1) - 0.3, ROOF_Y, 0.42),
        // A long skylight gives light to the plants.
        block(TRIM, [0.72, 0.06, 0.4], [unitX(2), ROOF_Y + 0.03, 0.36]),
        box(GLASS, [0.66, 0.09, 0.34], [unitX(2), ROOF_Y + 0.08, 0.36]),
        ...[-0.33, -0.11, 0.11, 0.33].map((offset) =>
            box(
                TRIM,
                [0.02, 0.1, 0.36],
                [unitX(2) + offset, ROOF_Y + 0.08, 0.36],
            ),
        ),
        box(TRIM, [0.7, 0.02, 0.04], [unitX(2), ROOF_Y + 0.13, 0.36]),
        // Three pipes carry warm air away.
        ...[-0.3, -0.12, 0.06].flatMap((offset) => [
            cylinder(
                sceneColors.serviceMetal,
                0.055,
                0.2,
                [unitX(3) + offset, ROOF_Y + 0.1, 0.3],
                10,
                'y',
            ),
            cylinder(
                DARK,
                0.075,
                0.035,
                [unitX(3) + offset, ROOF_Y + 0.22, 0.3],
                10,
                'y',
                0.03,
            ),
        ]),
        ...createVent(X + WIDTH / 2 - 0.2, ROOF_Y, 0.5),
    ];
}
