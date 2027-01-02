import type { BufferGeometry } from 'three';
import {
    block,
    box,
    cylinder,
    getModelDetail,
} from '#/scene/models/modelParts';
import { createPanel } from '#/scene/scenery/groundGeometry';
import { createGoodsPallet } from '#/scene/scenery/outdoorGoods';
import { createBeam } from '#/scene/scenery/pitchedRoofs';
import { createPottedPlant } from '#/scene/scenery/plants/plantGeometry';
import { createBench } from '#/scene/scenery/streetFurniture';
import { sceneColors } from '#/shared/theme/colors';

/*
 * What the shops of a row keep before their doors and behind their walls. The
 * parts stand on a walk before a wall that faces negative z at zero, and they
 * leave the way to the door free.
 */

type Parts = readonly BufferGeometry[];

/** Names the shop whose things stand before the door. */
export type ShopSetting =
    | 'bakery'
    | 'barber'
    | 'books'
    | 'deli'
    | 'florist'
    | 'gifts'
    | 'laundry'
    | 'salon';

/** Places of the parts of a front along its wall. */
export interface FrontPlaces {
    readonly doorX: number;
    /** End of the front at its door. */
    readonly edgeX: number;
    readonly windowX: number;
}

const {
    blossomCream: CREAM_BLOSSOM,
    blossomPink: PINK,
    foliageDark,
    leafShrub: LEAF,
    roadSignRed: RED,
    sceneryAccessibleParking: BLUE,
    sceneryBrickBrown: CLAY,
    sceneryCanvasRed: RUST,
    sceneryCanvasTan: TAN,
    sceneryConcrete: STONE,
    sceneryCropGold: GOLD,
    sceneryFrame: DARK,
    sceneryPlaster: PLASTER,
    sceneryTrim: TRIM,
    sceneryWater: WATER,
    sceneryWood: WOOD,
    sceneryWoodDark: WOOD_DARK,
    serviceMetal: METAL,
} = sceneColors;

const WALK_Y: number = 0.06;

/** Creates the things before one shop. */
export function createShopSetting(
    setting: ShopSetting,
    { doorX, edgeX, windowX }: FrontPlaces,
): Parts {
    switch (setting) {
        case 'bakery':
            return [
                ...createBistroTable(windowX + 0.08, -0.25, RUST),
                ...createBreadRack(windowX - 0.34, -0.11),
                ...createPot([edgeX, -0.13], CLAY, 0.17, GOLD),
            ];
        case 'barber':
            return [
                ...createBarberPole(edgeX, 0.33),
                ...createBarberPole(windowX + Math.sign(windowX) * 0.38, 0.33),
                ...createTiles(doorX),
                ...createBench(windowX, -0.24),
            ];
        case 'books':
            return [
                ...createBookCart(windowX, -0.2),
                ...createPot([edgeX, -0.13], DARK, 0.18),
            ];
        case 'deli':
            return [
                ...createBistroTable(windowX - 0.04, -0.25, PLASTER),
                ...createPot([edgeX, -0.13], CLAY, 0.17),
            ];
        case 'florist':
            return [
                ...createFlowerSteps(windowX, -0.15),
                ...createPot([edgeX + 0.01, -0.14], TRIM, 0.2, PINK),
                ...[windowX - 0.28, windowX + 0.28].flatMap((x) =>
                    createHangingBasket(x, -0.22),
                ),
            ];
        case 'gifts':
            return [
                ...createParcels(windowX + 0.1, -0.16),
                ...createPot([edgeX, -0.13], STONE, 0.18, CREAM_BLOSSOM),
            ];
        case 'laundry':
            return [
                ...createLaundryCart(windowX + 0.16, -0.19),
                ...createBench(windowX - 0.18, -0.24),
            ];
        case 'salon':
            return [
                ...[windowX - 0.3, windowX + 0.3].flatMap((x) =>
                    createPot([x, -0.13], DARK, 0.2),
                ),
                ...createBench(windowX, -0.24),
            ];
    }
}

/** Creates the things behind one shop, clear of its rear door. */
export function createYardSetting(setting: ShopSetting): Parts {
    const x: number = -0.3;
    const z: number = -0.16;

    switch (setting) {
        case 'bakery':
        case 'deli':
            return [
                ...createGoodsPallet([x, 0.02, z], [0.3, 0.22]),
                ...[0, 1, 2].map((layer) =>
                    block(
                        layer === 1 ? TAN : PLASTER,
                        [0.26 - layer * 0.03, 0.05, 0.18],
                        [x, 0.105 + layer * 0.05, z],
                        0,
                        0.02,
                    ),
                ),
            ];
        case 'florist':
        case 'salon':
            return [-0.14, 0, 0.14].flatMap((offset, index) =>
                createPot(
                    [x + offset, z + 0.03],
                    CLAY,
                    0.14,
                    [PINK, CREAM_BLOSSOM, undefined][index],
                    0.02,
                ),
            );
        case 'laundry':
            return createClothesLine(x, z);
        case 'barber':
        case 'books':
        case 'gifts':
            return [
                block(TAN, [0.17, 0.14, 0.15], [x - 0.08, 0.09, z]),
                block(TAN, [0.13, 0.11, 0.13], [x + 0.1, 0.075, z]),
                block(TAN, [0.12, 0.09, 0.11], [x - 0.07, 0.205, z]),
                ...[x - 0.08, x + 0.1].map((boxX) =>
                    box(WOOD_DARK, [0.025, 0.16, 0.152], [boxX, 0.08, z]),
                ),
            ];
    }
}

/** Creates a pot with a round plant that can bloom. */
function createPot(
    [x, z]: readonly [x: number, z: number],
    color: string,
    size: number,
    blossom?: string,
    y: number = WALK_Y,
): Parts {
    const height: number = size * 0.62;

    return [
        cylinder(
            color,
            size * 0.27,
            height,
            [x, y + height / 2, z],
            10,
            'y',
            size * 0.38,
        ),
        ...createPottedPlant(
            [x, y + height + size * 0.42, z],
            [size, size * 0.95, size],
            LEAF,
            blossom,
        ),
    ];
}

function createHangingBasket(x: number, z: number): Parts {
    return [
        box(DARK, [0.007, 0.08, 0.007], [x, 0.5, z]),
        cylinder(WOOD_DARK, 0.028, 0.045, [x, 0.435, z], 8, 'y', 0.045),
        ...createPottedPlant([x, 0.465, z], [0.13, 0.075, 0.12], LEAF, PINK),
    ];
}

/** Creates a round table with two chairs of bent metal. */
function createBistroTable(x: number, z: number, seat: string): Parts {
    return [
        cylinder(DARK, 0.04, 0.01, [x, WALK_Y + 0.006, z], 8, 'y'),
        cylinder(DARK, 0.009, 0.1, [x, WALK_Y + 0.055, z], 6, 'y'),
        cylinder(TRIM, 0.07, 0.012, [x, WALK_Y + 0.11, z], 12, 'y'),
        cylinder(WOOD, 0.018, 0.016, [x + 0.02, WALK_Y + 0.124, z], 8, 'y'),
        ...[-1, 1].flatMap((side) => {
            const chairX: number = x + side * 0.125;

            return [
                cylinder(
                    seat,
                    0.036,
                    0.012,
                    [chairX, WALK_Y + 0.062, z],
                    10,
                    'y',
                ),
                ...[-1, 1].map((legSide) =>
                    box(
                        DARK,
                        [0.05, 0.06, 0.007],
                        [chairX, WALK_Y + 0.03, z + legSide * 0.026],
                    ),
                ),
                box(
                    seat,
                    [0.009, 0.05, 0.065],
                    [chairX + side * 0.036, WALK_Y + 0.125, z],
                ),
                box(
                    DARK,
                    [0.007, 0.06, 0.05],
                    [chairX + side * 0.036, WALK_Y + 0.085, z],
                ),
            ];
        }),
    ];
}

/** Creates a slanted rack with long and round loaves. */
function createBreadRack(x: number, z: number): Parts {
    return [
        ...[-1, 1].map((side) =>
            box(WOOD_DARK, [0.016, 0.22, 0.12], [x + side * 0.1, 0.17, z]),
        ),
        ...[0.12, 0.2].flatMap((y, row) => [
            box(WOOD, [0.2, 0.012, 0.12], [0, 0, 0])
                .rotateX(-0.35)
                .translate(x, y, z - 0.01),
            ...[-0.066, -0.022, 0.022, 0.066].map((offset, index) =>
                block(
                    (index + row) % 2 === 0 ? GOLD : WOOD,
                    row === 0 ? [0.036, 0.03, 0.095] : [0.038, 0.032, 0.05],
                    [0, 0.02, 0],
                    0,
                    0.014,
                )
                    .rotateX(-0.35)
                    .translate(x + offset, y, z - 0.01),
            ),
        ]),
    ];
}

/** Creates a striped pole with a glass cover and two round caps. */
function createBarberPole(x: number, y: number): Parts {
    const z: number = -0.075;
    const height: number = 0.25;
    const radius: number = 0.033;
    const stripes: readonly string[] = [RED, TRIM, BLUE, TRIM, RED, TRIM, BLUE];

    return [
        cylinder(TRIM, radius, height, [x, y, z], 12, 'y'),
        ...(getModelDetail() === 2
            ? [cylinder(RED, radius + 0.002, height * 0.5, [x, y, z], 8, 'y')]
            : stripes
                  .map((color, index) => ({ color, index }))
                  .filter(({ color }) => color !== TRIM)
                  .map(({ color, index }) =>
                      cylinder(color, radius + 0.001, 0.03, [0, 0, 0], 12, 'y')
                          .rotateZ(0.42)
                          .translate(
                              x,
                              y +
                                  ((index + 0.5) / stripes.length - 0.5) *
                                      height *
                                      0.92,
                              z,
                          ),
                  )),
        ...[-1, 1].flatMap((side) => [
            cylinder(
                METAL,
                radius + 0.013,
                0.03,
                [x, y + side * (height / 2 + 0.006), z],
                12,
                'y',
            ),
            cylinder(
                METAL,
                side === 1 ? radius : 0.012,
                0.026,
                [x, y + side * (height / 2 + 0.032), z],
                12,
                'y',
                side === 1 ? 0.012 : radius,
            ),
        ]),
        ...[-1, 1].map((side) =>
            box(
                METAL,
                [0.022, 0.018, 0.05],
                [x, y + side * (height / 2), -0.03],
            ),
        ),
    ];
}

/** Creates black and white tiles before a door. */
function createTiles(x: number): Parts {
    if (getModelDetail() > 0) return [];
    const size: number = 0.056;

    return [0, 1, 2, 3].flatMap((row) =>
        [-2, -1, 0, 1, 2].map((column) =>
            createPanel(
                (row + column) % 2 === 0 ? DARK : TRIM,
                [size, size],
                [x + column * size, WALK_Y + 0.008, -0.075 - row * size],
            ),
        ),
    );
}

/** Creates steps of wood with buckets of cut flowers. */
function createFlowerSteps(x: number, z: number): Parts {
    const blossoms: readonly (string | undefined)[] = [
        PINK,
        CREAM_BLOSSOM,
        RUST,
        PINK,
        undefined,
        CREAM_BLOSSOM,
    ];

    return [0, 1].flatMap((step) => {
        const stepZ: number = z + 0.06 - step * 0.12;
        const top: number = WALK_Y + (step === 0 ? 0.11 : 0.04);

        return [
            box(WOOD, [0.62, 0.016, 0.11], [x, top, stepZ]),
            ...[-0.29, 0, 0.29].map((offset) =>
                box(
                    WOOD_DARK,
                    [0.018, top - WALK_Y, 0.1],
                    [x + offset, (top + WALK_Y) / 2, stepZ],
                ),
            ),
            ...[-0.235, -0.08, 0.08, 0.235].flatMap((offset, index) => [
                cylinder(
                    index % 2 === 0 ? METAL : WATER,
                    0.026,
                    0.06,
                    [x + offset, top + 0.038, stepZ],
                    8,
                    'y',
                    0.036,
                ),
                ...createPottedPlant(
                    [x + offset, top + 0.1, stepZ],
                    [0.12, 0.085, 0.11],
                    LEAF,
                    blossoms[(index + step * 3) % blossoms.length],
                ),
            ]),
        ];
    });
}

/** Creates a cart with two shelves of books. */
function createBookCart(x: number, z: number): Parts {
    const spines: readonly string[] = [
        RUST,
        GOLD,
        BLUE,
        foliageDark,
        TRIM,
        CLAY,
    ];

    return [
        ...[-1, 1].map((side) =>
            box(WOOD_DARK, [0.016, 0.22, 0.12], [x + side * 0.19, 0.19, z]),
        ),
        ...[-1, 1].flatMap((side) =>
            [-1, 1].map((end) =>
                cylinder(
                    DARK,
                    0.018,
                    0.014,
                    [x + side * 0.16, WALK_Y + 0.018, z + end * 0.045],
                    8,
                ),
            ),
        ),
        ...[0.1, 0.2].flatMap((y, row) => [
            box(WOOD, [0.37, 0.012, 0.11], [x, y, z]),
            ...Array.from({ length: 11 }, (_, index) => {
                const height: number = 0.062 + ((index * 3 + row) % 4) * 0.007;

                return box(
                    spines[(index + row) % spines.length],
                    [0.026, height, 0.08],
                    [x - 0.16 + index * 0.032, y + 0.006 + height / 2, z],
                );
            }),
        ]),
    ];
}

/** Creates a pile of wrapped parcels on a sledge. */
function createParcels(x: number, z: number): Parts {
    const parcels: readonly (readonly [
        offset: readonly [x: number, y: number],
        size: number,
        color: string,
        ribbon: string,
    ])[] = [
        [[-0.1, 0], 0.13, RUST, GOLD],
        [[0.07, 0], 0.16, WATER, TRIM],
        [[-0.08, 0.13], 0.1, foliageDark, TRIM],
        [[0.08, 0.16], 0.09, PINK, GOLD],
    ];

    return [
        ...[-1, 1].map((side) =>
            box(
                WOOD_DARK,
                [0.38, 0.014, 0.014],
                [x, WALK_Y + 0.008, z + side * 0.055],
            ),
        ),
        box(WOOD, [0.36, 0.014, 0.13], [x, WALK_Y + 0.03, z]),
        ...parcels.flatMap(([[dx, dy], size, color, ribbon]) => {
            const y: number = WALK_Y + 0.037 + dy + size / 2;

            return [
                block(color, [size, size, size * 0.85], [x + dx, y, z]),
                box(
                    ribbon,
                    [0.018, size + 0.004, size * 0.85 + 0.004],
                    [x + dx, y, z],
                ),
                box(
                    ribbon,
                    [size + 0.004, 0.018, size * 0.85 + 0.004],
                    [x + dx, y, z],
                ),
                box(
                    ribbon,
                    [0.05, 0.022, 0.022],
                    [x + dx, y + size / 2 + 0.01, z],
                ),
            ];
        }),
    ];
}

/** Creates a basket on wheels with clothes. */
function createLaundryCart(x: number, z: number): Parts {
    return [
        ...[-1, 1].flatMap((side) => [
            cylinder(
                DARK,
                0.016,
                0.012,
                [x + side * 0.08, WALK_Y + 0.016, z - 0.04],
                8,
            ),
            cylinder(
                DARK,
                0.016,
                0.012,
                [x + side * 0.08, WALK_Y + 0.016, z + 0.04],
                8,
            ),
            box(METAL, [0.01, 0.3, 0.01], [x + side * 0.1, WALK_Y + 0.18, z]),
        ]),
        box(METAL, [0.21, 0.01, 0.01], [x, WALK_Y + 0.33, z]),
        block(TRIM, [0.2, 0.1, 0.13], [x, WALK_Y + 0.09, z]),
        box(BLUE, [0.204, 0.02, 0.134], [x, WALK_Y + 0.13, z]),
        block(WATER, [0.1, 0.05, 0.1], [x - 0.04, WALK_Y + 0.155, z], 0, 0.018),
        block(
            PINK,
            [0.08, 0.05, 0.09],
            [x + 0.045, WALK_Y + 0.155, z],
            0,
            0.018,
        ),
        // Shirts hang on the rail.
        ...[-0.05, 0.005, 0.055].map((offset, index) =>
            box(
                [TRIM, GOLD, WATER][index],
                [0.012, 0.11, 0.08],
                [x + offset, WALK_Y + 0.265, z],
            ),
        ),
    ];
}

/** Creates a short line with clean clothes. */
function createClothesLine(x: number, z: number): Parts {
    const top: number = 0.36;

    return [
        ...[-1, 1].map((side) =>
            box(
                METAL,
                [0.014, top, 0.014],
                [x + side * 0.25, top / 2 + 0.01, z],
            ),
        ),
        createBeam(
            METAL,
            [x - 0.25, top, z],
            [x + 0.25, top, z],
            [0.006, 0.006],
        ),
        ...[
            { color: TRIM, size: [0.1, 0.14] as const },
            { color: WATER, size: [0.08, 0.1] as const },
            { color: PINK, size: [0.09, 0.12] as const },
            { color: TRIM, size: [0.08, 0.15] as const },
        ].map(({ color, size: [width, height] }, index) =>
            box(
                color,
                [width, height, 0.01],
                [x - 0.17 + index * 0.113, top - height / 2, z],
            ),
        ),
    ];
}
