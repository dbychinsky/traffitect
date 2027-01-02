import type { BufferGeometry } from 'three';
import { block, box } from '#/scene/models/modelParts';
import { flatBox } from '#/scene/scenery/flatParts';
import {
    createWallLantern,
    createPier,
} from '#/scene/scenery/groceryStoreFacade';
import {
    createRoofUnit,
    createVent,
    createWalls,
    measure,
} from '#/scene/scenery/localBusinessParts';
import {
    createEntrancePlanter,
    createMetalAwning,
} from '#/scene/scenery/localShopDetails';
import { createLitterBin } from '#/scene/scenery/localBusinessSite';
import {
    createHippedRoof,
    type HippedRoof,
} from '#/scene/scenery/pitchedRoofs';
import { createPottedPlant } from '#/scene/scenery/plants/plantGeometry';
import { createRaisedPaving } from '#/scene/scenery/plazaPaving';
import {
    createEmblem,
    createNameSign,
    createRoundSign,
    type SignColors,
} from '#/scene/scenery/shopEmblems';
import { getGoods, type GoodsKind } from '#/scene/scenery/shopGoods';
import {
    createServiceDoor,
    placeOnWall,
} from '#/scene/scenery/shoppingCenterFacade';
import { createShopDoor, createShopWindow } from '#/scene/scenery/shopWindows';
import { createBench } from '#/scene/scenery/streetFurniture';
import {
    BUSINESS_SITES,
    type BusinessArea,
} from '#/scenery/localBusinessLayout';
import { sceneColors } from '#/shared/theme/colors';

/*
 * The pharmacy: pale brick with white joinery under a hipped roof. A light
 * pavilion at the corner carries a green cross towards the street and the side.
 */

type Parts = readonly BufferGeometry[];

const {
    blossomCream: BLOSSOM,
    leafShrub: LEAF,
    sceneryBrickBrown,
    sceneryBrickPale,
    sceneryConcrete: STONE,
    sceneryFrame: FRAME,
    sceneryGlassLight: SKYLIGHT,
    sceneryMarketGreen: GREEN,
    sceneryPlaster: PLASTER,
    sceneryRoofBrown,
    sceneryRoofSlate,
    scenerySoil: PARCEL,
    sceneryTrim: TRIM,
    sceneryWater: WATER,
    vehicleFront: LIGHT,
} = sceneColors;

/** Distinguishes the two appearances of the pharmacy. */
interface PharmacyStyle {
    readonly name: string;
    readonly roof: string;
    readonly wall: string;
}

const STYLES: readonly PharmacyStyle[] = [
    { name: 'PHARMACY', roof: sceneryRoofSlate, wall: sceneryBrickPale },
    { name: 'DRUG STORE', roof: sceneryRoofBrown, wall: sceneryBrickBrown },
];
const SIGN: SignColors = { board: TRIM, border: GREEN, letters: GREEN };

const AREA: BusinessArea = BUSINESS_SITES.pharmacy.building;
const { depth: DEPTH, width: WIDTH, x: X, z: Z } = measure(AREA);
const EAVES: number = 0.7;

/** Higher part at the corner, with the entrance. */
const PAVILION: BusinessArea = {
    back: AREA.front + 0.96,
    front: AREA.front - 0.05,
    left: AREA.right - 1.04,
    right: AREA.right + 0.05,
};
const PAVILION_BRICK_TOP: number = 0.6;
const PAVILION_TOP: number = 1.12;
const EMBLEM_Y: number = 0.945;

/** Open porch at the back for deliveries. */
const PORCH: BusinessArea = {
    back: AREA.back + 0.72,
    front: AREA.back,
    left: -2.1,
    right: -1.1,
};
const MAIN_ROOF_RISE: number = 0.5;
const ROOF_OVERHANG: number = 0.14;
/** The roof ends at the walls of the pavilion, so it does not cut its signs. */
const ROOF_OVERHANG_AT_PAVILION: number = 0.04;
const ROOF_SHIFT: number = (ROOF_OVERHANG - ROOF_OVERHANG_AT_PAVILION) / 2;
const ROOF_SIZE: readonly [width: number, depth: number] = [
    WIDTH + ROOF_OVERHANG + ROOF_OVERHANG_AT_PAVILION,
    DEPTH + ROOF_OVERHANG + ROOF_OVERHANG_AT_PAVILION,
];

/** Creates the pharmacy without its surroundings. */
export function createPharmacyBuilding(variant: number): Parts {
    const style: PharmacyStyle = STYLES[variant];

    return [
        ...createHall(style),
        ...createPavilion(style),
        ...createStreetSide(style),
        ...createQuietSides(style),
        ...createDeliveryPorch(style),
        ...createRoofscape(),
    ];
}

function createHall({ roof, wall }: PharmacyStyle): Parts {
    return [
        ...createWalls(AREA, EAVES - 0.04, wall, {
            color: STONE,
            height: 0.13,
        }),
        // A light frieze lies below the eaves.
        block(TRIM, [WIDTH + 0.03, 0.06, DEPTH + 0.03], [X, 0.64, Z]),
        ...createHippedRoof(getMainRoof(roof)),
    ];
}

function getMainRoof(color: string): HippedRoof {
    return {
        center: [X - ROOF_SHIFT, Z + ROOF_SHIFT],
        color,
        eaves: EAVES,
        rise: MAIN_ROOF_RISE,
        size: ROOF_SIZE,
    };
}

/** Creates a tall window with a light frame under a lintel with a keystone. */
function createTallWindow(x: number, width: number, goods?: GoodsKind): Parts {
    const top: number = 0.57;

    return [
        ...createShopWindow({
            bottom: 0.2,
            frame: TRIM,
            goods: goods === undefined ? undefined : getGoods(goods),
            height: 0.34,
            room: goods === undefined ? undefined : LIGHT,
            width,
            x,
        }),
        block(STONE, [width + 0.14, 0.045, 0.06], [x, top + 0.012, 0]),
        block(TRIM, [0.06, 0.065, 0.08], [x, top + 0.014, 0]),
    ];
}

/** Creates the corner with a cross and a name on both open sides. */
function createPavilion({ name, roof, wall }: PharmacyStyle): Parts {
    const { depth, width, x, z } = measure(PAVILION);
    const around = (
        color: string,
        height: number,
        y: number,
        reach: number,
    ): BufferGeometry =>
        block(color, [width + reach * 2, height, depth + reach * 2], [x, y, z]);
    const corners = [-1, 1].flatMap((sideX) =>
        [-1, 1].map((sideZ) =>
            block(
                wall,
                [0.12, PAVILION_BRICK_TOP, 0.12],
                [
                    x + sideX * (width / 2 - 0.045),
                    PAVILION_BRICK_TOP / 2,
                    z + sideZ * (depth / 2 - 0.045),
                ],
            ),
        ),
    );

    return [
        around(wall, PAVILION_BRICK_TOP, PAVILION_BRICK_TOP / 2, 0),
        ...corners,
        around(STONE, 0.12, 0.06, 0.03),
        around(PLASTER, PAVILION_TOP - PAVILION_BRICK_TOP, 0.84, 0),
        around(STONE, 0.035, PAVILION_BRICK_TOP + 0.01, 0.035),
        around(TRIM, 0.03, PAVILION_TOP - 0.05, 0.03),
        ...createHippedRoof({
            center: [x, z],
            color: roof,
            eaves: PAVILION_TOP + 0.01,
            rise: 0.27,
            size: [width + 0.2, depth + 0.2],
        }),
        block(FRAME, [0.06, 0.05, 0.06], [x, PAVILION_TOP + 0.3, z]),
        ...placeOnWall(
            [
                ...[-0.113, 0.113].flatMap((doorX) =>
                    createShopDoor({
                        color: GREEN,
                        frame: TRIM,
                        room: LIGHT,
                        width: 0.21,
                        x: doorX,
                    }),
                ),
                ...[-0.36, 0.36].flatMap((windowX, index) =>
                    createShopWindow({
                        frame: TRIM,
                        goods: getGoods(index === 0 ? 'medicine' : 'globes'),
                        room: LIGHT,
                        width: 0.19,
                        x: windowX,
                    }),
                ),
                ...createMetalAwning(GREEN, [0, 0.585], 1.02, 0.24),
                ...createCrossSign(0, 0.115),
                ...createNameSign({
                    center: [0, 0.75],
                    colors: SIGN,
                    height: 0.15,
                    letterScale: 1.45,
                    text: name,
                    width: 0.94,
                }),
                ...[-0.34, 0.34].flatMap((lanternX) =>
                    createWallLantern(lanternX, EMBLEM_Y),
                ),
            ],
            'front',
            [x, PAVILION.front],
        ),
        ...placeOnWall(
            [
                ...createShopWindow({
                    frame: TRIM,
                    goods: getGoods('medicine'),
                    room: LIGHT,
                    width: 0.62,
                    x: 0,
                }),
                ...createMetalAwning(GREEN, [0, 0.585], 0.78, 0.2),
                ...createCrossSign(0, 0.115),
                ...createNameSign({
                    center: [0, 0.72],
                    colors: SIGN,
                    height: 0.15,
                    letterScale: 1.35,
                    text: name,
                    width: 0.86,
                }),
            ],
            'right',
            [PAVILION.right, z],
        ),
        // The cross also shows above the lower roof.
        ...placeOnWall(createCrossSign(0, 0.11), 'back', [x, PAVILION.back]),
    ];
}

function createCrossSign(x: number, radius: number): Parts {
    return createRoundSign('cross', [x, EMBLEM_Y], radius, {
        board: TRIM,
        border: GREEN,
    });
}

/** Creates the windows of the hall with boxes of white flowers. */
function createStreetSide({ wall }: PharmacyStyle): Parts {
    const windowXs: readonly number[] = [-1.79, -1.02];

    return [
        ...placeOnWall(
            [
                ...createTallWindow(windowXs[0] - X, 0.54, 'globes'),
                ...createTallWindow(windowXs[1] - X, 0.54, 'medicine'),
                ...[-2.17, -1.405].flatMap((x) =>
                    createPier(wall, x - X, 0.6, 0.1),
                ),
                ...createWallLantern(-1.405 - X, 0.44),
            ],
            'front',
            [X, AREA.front],
        ),
        ...windowXs.flatMap((x) => createLowPlanter(x, AREA.front - 0.11)),
        ...createEntrancePlanter(PAVILION.left - 0.1, AREA.front - 0.14),
        ...createBench(-1.4, AREA.front - 0.29),
        createLitterBin(-1.14, AREA.front - 0.3),
    ];
}

/** Creates a stone trough with a clipped plant between white flowers. */
function createLowPlanter(x: number, z: number): Parts {
    return [
        block(STONE, [0.5, 0.085, 0.13], [x, 0.1, z]),
        ...[-0.17, -0.06, 0.06, 0.17].flatMap((offset) =>
            createPottedPlant(
                [x + offset, 0.165, z],
                [0.13, 0.075, 0.11],
                LEAF,
                BLOSSOM,
            ),
        ),
    ];
}

/** Creates the side at the hedge, the side behind the pavilion, and the back. */
function createQuietSides({ wall }: PharmacyStyle): Parts {
    return [
        ...placeOnWall(
            [
                ...[-0.68, 0, 0.68].flatMap((x) => createTallWindow(x, 0.34)),
                ...[-1.08, -0.34, 0.34, 1.08].flatMap((x) =>
                    createPier(wall, x, 0.6, 0.1),
                ),
            ],
            'left',
            [AREA.left, Z],
        ),
        ...placeOnWall(
            [...createTallWindow(0.02, 0.34), ...createServiceDoor(-0.5)],
            'right',
            [AREA.right, 0.3],
        ),
        ...placeOnWall(
            [
                ...[-0.62, -0.02].flatMap((x) => createTallWindow(X - x, 0.36)),
                ...[-0.95, -0.32, 0.45].flatMap((x) =>
                    createPier(wall, X - x, 0.6, 0.1),
                ),
            ],
            'back',
            [X, AREA.back],
        ),
    ];
}

/** Creates a paved porch with parcels and a round sign above its door. */
function createDeliveryPorch({ roof, wall }: PharmacyStyle): Parts {
    const { depth, width, x, z } = measure(PORCH);

    return [
        ...createRaisedPaving({ ...PORCH, back: PORCH.back + 0.04 }),
        ...createHippedRoof({
            center: [x, z - 0.1],
            color: roof,
            eaves: 0.56,
            rise: 0.2,
            size: [width + 0.14, depth + 0.3],
        }),
        ...[-1, 1].flatMap((side) => {
            const postX: number = x + side * (width / 2 - 0.07);

            return [
                block(
                    TRIM,
                    [0.06, 0.48, 0.06],
                    [postX, 0.3, PORCH.back - 0.06],
                ),
                block(
                    wall,
                    [0.11, 0.16, 0.11],
                    [postX, 0.12, PORCH.back - 0.06],
                ),
            ];
        }),
        ...placeOnWall(
            [...createServiceDoor(0.16), ...createCrossPlate(-0.22)],
            'back',
            [x, AREA.back],
        ),
        block(PARCEL, [0.2, 0.13, 0.16], [x + 0.3, 0.125, AREA.back + 0.16]),
        block(TRIM, [0.13, 0.1, 0.13], [x + 0.29, 0.24, AREA.back + 0.16]),
        block(WATER, [0.1, 0.09, 0.12], [x + 0.12, 0.105, AREA.back + 0.15]),
    ];
}

/** Creates a small board with a cross beside the delivery door. */
function createCrossPlate(x: number): Parts {
    return [
        box(GREEN, [0.17, 0.17, 0.02], [x, 0.38, 0]),
        flatBox(TRIM, [0.145, 0.145]).translate(x, 0.38, -0.011),
        ...createEmblem('cross', [x, 0.38, -0.013], 0.11),
    ];
}

/** Creates skylights on the slopes and a few machines beside the ridge. */
function createRoofscape(): Parts {
    const halfDepth: number = ROOF_SIZE[1] / 2;
    const angle: number = Math.atan2(MAIN_ROOF_RISE, halfDepth);
    const share: number = 0.45;
    const createSkylight = (x: number, side: -1 | 1): Parts =>
        [
            block(TRIM, [0.27, 0.05, 0.22], [0, 0.01, 0]),
            box(SKYLIGHT, [0.21, 0.056, 0.16], [0, 0.011, 0]),
        ].map((part) =>
            part
                .rotateX(side * angle)
                .translate(
                    x,
                    EAVES + MAIN_ROOF_RISE * share + 0.02,
                    Z + ROOF_SHIFT + side * halfDepth * (1 - share),
                ),
        );

    return [
        ...createSkylight(-1.5, -1),
        ...createSkylight(-1.1, -1),
        ...createSkylight(-0.5, 1),
        ...createVent(-0.9, 1.02, Z + 0.34),
        ...createRoofUnit(-2.3, 0.02, 0.42).map((part) =>
            // The machine stands on the ground beside the hedge.
            part.translate(-0.16, 0, 0),
        ),
        block(STONE, [0.46, 0.03, 0.4], [-2.46, 0.015, 0.42]),
    ];
}
