import { Color, IcosahedronGeometry, type BufferGeometry } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
    block,
    box,
    cylinder,
    getModelDetail,
    paint,
    type Vector,
} from '#/scene/models/modelParts';
import { createAwning } from '#/scene/scenery/buildingGeometry';
import { createReflections } from '#/scene/scenery/buildingWindows';
import { createLettering } from '#/scene/scenery/signLettering';
import { sceneColors } from '#/shared/theme/colors';

/*
 * Parts of the walls of the grocery store. They are built on a wall that faces
 * negative z at zero, like the parts of the shopping center.
 */

type Parts = readonly BufferGeometry[];

const {
    foliageLight: LEAF,
    foliageMapleGold,
    foliageMapleRed: APPLE,
    sceneryConcrete: STONE,
    sceneryCropGold,
    sceneryFrame: FRAME,
    sceneryGlass: GLASS,
    sceneryMarketGreen: SIGN,
    sceneryPlaster: CREAM,
    scenerySoil,
    sceneryTrim: TRIM,
    sceneryWood: WOOD,
    sceneryWoodDark: WOOD_DARK,
    serviceMetal: METAL,
    vehicleFront: LIGHT,
} = sceneColors;

/** Colours of fruit and vegetables, from one heap to the next. */
export const PRODUCE_COLORS: readonly string[] = [
    APPLE,
    LEAF,
    foliageMapleGold,
    sceneColors.foliageDark,
    sceneryCropGold,
    sceneColors.sceneryCanvasRed,
];
/** Packages on the shelves behind the glass. */
const PACKAGE_COLORS: readonly string[] = [
    CREAM,
    APPLE,
    sceneryCropGold,
    sceneColors.depotRoofLight,
    scenerySoil,
    LEAF,
];

/** Share of glass in the colour of things behind it. */
const GLASS_TINT: number = 0.28;
const WINDOW_BOTTOM: number = 0.17;
const WINDOW_HEIGHT: number = 0.38;
const PANE_WIDTH: number = 0.21;
/** Front of the glass and, just before it, of the goods. */
const GLASS_DEPTH: number = 0.06;
const GOODS_DEPTH: number = 0.063;
const BAR_DEPTH: number = 0.084;

const STRIPE_WIDTH: number = 0.085;
const VALANCE_HEIGHT: number = 0.026;
/** An awning hangs this far below its given height. */
const AWNING_DROP: number = 0.03;

const DOOR_BOTTOM: number = 0.06;
const DOOR_HEIGHT: number = 0.5;

/** The letters of a shop sign are larger than those of a mall. */
const SIGN_LETTER_SCALE: number = 1.5;

function seeThroughGlass(color: string): string {
    return `#${new Color(color).lerp(new Color(GLASS), GLASS_TINT).getHexString()}`;
}

/**
 * Creates a shop window above a stone sill. Shelves and lamps show behind the
 * glass near the camera.
 */
export function createMarketWindow(x: number, width: number): Parts {
    const y: number = WINDOW_BOTTOM + WINDOW_HEIGHT / 2;
    const paneCount: number = Math.max(Math.round(width / PANE_WIDTH), 1);
    const pane: number = width / paneCount;
    const transomY: number = WINDOW_BOTTOM + WINDOW_HEIGHT * 0.76;

    return [
        box(FRAME, [width + 0.05, WINDOW_HEIGHT + 0.05, 0.05], [x, y, 0]),
        box(GLASS, [width, WINDOW_HEIGHT, GLASS_DEPTH], [x, y, 0]),
        ...createShelves(x, width),
        ...Array.from({ length: paneCount - 1 }, (_, index) =>
            box(
                FRAME,
                [0.018, WINDOW_HEIGHT, BAR_DEPTH],
                [x - width / 2 + (index + 1) * pane, y, 0],
            ),
        ),
        box(FRAME, [width, 0.016, BAR_DEPTH], [x, transomY, 0]),
        block(
            STONE,
            [width + 0.12, 0.036, 0.1],
            [x, WINDOW_BOTTOM - 0.04, -0.01],
        ),
    ];
}

/** Creates heaps of fruit below a row of packages and a line of light. */
function createShelves(x: number, width: number): Parts {
    if (getModelDetail() > 0) return [];
    const inner: number = width - 0.05;
    const packageCount: number = Math.round(inner / 0.058);
    const fruitCount: number = Math.round(inner / 0.042);
    const shelf: string = seeThroughGlass(WOOD);
    const packageY: number = WINDOW_BOTTOM + 0.145;
    const place = (index: number, count: number): number =>
        x + ((index + 0.5) / count - 0.5) * inner;

    return [
        box(
            LIGHT,
            [inner, 0.022, GOODS_DEPTH],
            [x, WINDOW_BOTTOM + WINDOW_HEIGHT - 0.03, 0],
        ),
        box(shelf, [inner, 0.05, GOODS_DEPTH], [x, WINDOW_BOTTOM + 0.027, 0]),
        box(shelf, [inner, 0.012, GOODS_DEPTH], [x, packageY, 0]),
        ...Array.from({ length: fruitCount }, (_, index) =>
            cylinder(
                seeThroughGlass(
                    PRODUCE_COLORS[
                        Math.floor(index / 3) % PRODUCE_COLORS.length
                    ],
                ),
                0.021,
                GOODS_DEPTH - 0.001,
                [
                    place(index, fruitCount),
                    WINDOW_BOTTOM + 0.058 + (index % 3 === 1 ? 0.014 : 0),
                    0,
                ],
                6,
            ),
        ),
        ...Array.from({ length: packageCount }, (_, index) => {
            const height: number = 0.06 + ((index * 7) % 4) * 0.01;

            return box(
                seeThroughGlass(
                    PACKAGE_COLORS[
                        Math.floor(index / 2) % PACKAGE_COLORS.length
                    ],
                ),
                [0.043, height, GOODS_DEPTH],
                [place(index, packageCount), packageY + 0.006 + height / 2, 0],
            );
        }),
    ];
}

/** Creates a striped awning of cloth with a scalloped edge. */
export function createStripedAwning(
    color: string,
    [x, y]: readonly [x: number, y: number],
    width: number,
    depth: number = 0.25,
): Parts {
    // From far away the stripes would flicker.
    if (getModelDetail() === 2) {
        return [createAwning(color, [x, y, 0], width, depth)];
    }
    const pairs: number = Math.round(width / STRIPE_WIDTH / 2);
    // An odd number gives both ends the same colour.
    const count: number = pairs * 2 + 1;
    const stripe: number = width / count;
    const edgeY: number = y - AWNING_DROP - VALANCE_HEIGHT;

    return Array.from({ length: count }, (_, index) => {
        const tone: string = index % 2 === 0 ? color : TRIM;
        const stripeX: number = x + ((index + 0.5) / count - 0.5) * width;

        return [
            createAwning(tone, [stripeX, y, 0], stripe, depth),
            box(
                tone,
                [stripe, VALANCE_HEIGHT + 0.006, 0.014],
                [stripeX, edgeY + VALANCE_HEIGHT / 2, 0.007 - depth],
            ),
            ...(getModelDetail() === 0
                ? [
                      cylinder(tone, stripe / 2, 0.012, [0, 0, 0], 8)
                          .scale(1, 0.62, 1)
                          .translate(stripeX, edgeY, 0.007 - depth),
                  ]
                : []),
        ];
    }).flat();
}

/**
 * Creates two glazed doors of wood between narrow windows, below a transom with
 * light behind it.
 */
export function createMarketDoors(x: number, width: number): Parts {
    const y: number = DOOR_BOTTOM + DOOR_HEIGHT / 2;
    const leaf: number = 0.235;
    const leafHeight: number = 0.385;
    const leafY: number = DOOR_BOTTOM + leafHeight / 2;
    const sideX: number = (width / 2 + leaf) / 2;

    return [
        box(FRAME, [width, DOOR_HEIGHT, 0.05], [x, y, 0]),
        box(GLASS, [width - 0.05, DOOR_HEIGHT - 0.04, GLASS_DEPTH], [x, y, 0]),
        box(
            LIGHT,
            [width - 0.1, 0.02, GOODS_DEPTH],
            [x, DOOR_BOTTOM + DOOR_HEIGHT - 0.045, 0],
        ),
        box(
            FRAME,
            [width, 0.022, BAR_DEPTH],
            [x, DOOR_BOTTOM + leafHeight + 0.012, 0],
        ),
        ...[-1, 1].flatMap((side) => {
            const leafX: number = x + (side * leaf) / 2;

            return [
                ...[-1, 1].map((edge) =>
                    box(
                        WOOD,
                        [0.026, leafHeight, BAR_DEPTH],
                        [leafX + edge * (leaf / 2 - 0.015), leafY, 0],
                    ),
                ),
                ...[
                    { height: 0.09, railY: DOOR_BOTTOM + 0.045 },
                    { height: 0.03, railY: DOOR_BOTTOM + leafHeight - 0.015 },
                ].map(({ height, railY }) =>
                    box(
                        WOOD,
                        [leaf - 0.03, height, BAR_DEPTH - 0.006],
                        [leafX, railY, 0],
                    ),
                ),
                box(
                    METAL,
                    [0.014, 0.12, 0.115],
                    [x + side * 0.036, leafY + 0.01, 0],
                ),
                ...createReflections([leaf, leafHeight * 0.7])
                    .slice(0, 1)
                    .map((part) =>
                        part
                            .scale(0.7, 1, 1.32)
                            .translate(leafX + 0.03, leafY + 0.03, 0),
                    ),
                // A low panel of wood below the narrow window.
                box(
                    WOOD,
                    [width / 2 - leaf - 0.03, 0.1, BAR_DEPTH - 0.01],
                    [x + side * sideX, DOOR_BOTTOM + 0.05, 0],
                ),
            ];
        }),
        box(WOOD_DARK, [0.46, 0.008, 0.16], [x, DOOR_BOTTOM + 0.005, -0.12]),
    ];
}

/** Creates a painted board with a light border and raised letters. */
export function createMarketSign(
    name: string,
    [x, y]: readonly [x: number, y: number],
    width: number,
    height: number = 0.19,
): Parts {
    return [
        block(TRIM, [width, height, 0.05], [x, y, -0.02]),
        block(SIGN, [width - 0.035, height - 0.035, 0.05], [x, y, -0.03]),
        ...createLettering(name, [0, 0, 0], width, TRIM).map((part) =>
            part
                .scale(SIGN_LETTER_SCALE, SIGN_LETTER_SCALE, 1)
                .translate(x, y, -0.057),
        ),
    ];
}

/** Creates a round sign with an apple. */
export function createAppleEmblem(x: number, y: number): Parts {
    return [
        cylinder(SIGN, 0.122, 0.04, [x, y, -0.02], 24),
        cylinder(TRIM, 0.104, 0.05, [x, y, -0.022], 24),
        ...[-1, 1].map((side) =>
            cylinder(
                APPLE,
                0.04,
                0.058,
                [x + side * 0.021, y - 0.014, -0.022],
                14,
            ),
        ),
        box(APPLE, [0.05, 0.05, 0.058], [x, y - 0.024, -0.022]),
        box(WOOD_DARK, [0.011, 0.036, 0.058], [x, y + 0.038, -0.022]),
        box(LEAF, [0.046, 0.02, 0.06], [0, 0, 0], 0.5).translate(
            x - 0.03,
            y + 0.05,
            -0.022,
        ),
    ];
}

/** Creates a lamp on a bent arm that lights a sign from above. */
export function createSignLamp(x: number, y: number): Parts {
    return [
        box(FRAME, [0.014, 0.014, 0.13], [x, y + 0.02, -0.065]),
        cylinder(FRAME, 0.036, 0.034, [x, y, -0.125], 10, 'y', 0.012),
        cylinder(LIGHT, 0.027, 0.01, [x, y - 0.018, -0.125], 10, 'y'),
    ];
}

/** Creates a small lantern beside a door. */
export function createWallLantern(x: number, y: number): Parts {
    return [
        box(FRAME, [0.02, 0.07, 0.03], [x, y, -0.015]),
        block(LIGHT, [0.042, 0.06, 0.042], [x, y - 0.008, -0.05]),
        cylinder(FRAME, 0.038, 0.026, [x, y + 0.034, -0.05], 8, 'y', 0.008),
        box(FRAME, [0.046, 0.01, 0.046], [x, y - 0.042, -0.05]),
    ];
}

/** Creates a brick pier with a stone foot and a stone head. */
export function createPier(
    wall: string,
    x: number,
    height: number,
    width: number = 0.12,
): Parts {
    return [
        box(wall, [width, height, 0.08], [x, height / 2, 0]),
        block(STONE, [width + 0.035, 0.13, 0.11], [x, 0.065, 0]),
        block(STONE, [width + 0.035, 0.035, 0.11], [x, height, 0]),
    ];
}

/** Creates a small ball with fewer faces than `blob`. */
function createFruit(): BufferGeometry {
    const sphere: BufferGeometry = new IcosahedronGeometry(0.023, 0);
    sphere.deleteAttribute('uv');
    sphere.deleteAttribute('normal');
    const fruit: BufferGeometry = mergeVertices(sphere);
    sphere.dispose();
    fruit.computeVertexNormals();

    return fruit;
}

/** Creates a heap of round fruit on a flat core of the same colour. */
export function createFruitHeap(
    color: string,
    [x, y, z]: Vector,
    [width, depth]: readonly [width: number, depth: number],
): Parts {
    const core: BufferGeometry = block(color, [width, 0.035, depth], [x, y, z]);
    if (getModelDetail() > 0) return [core];

    return [
        core,
        ...(
            [
                [-0.3, -0.25],
                [0.02, -0.28],
                [0.32, -0.22],
                [-0.18, 0.18],
                [0.2, 0.2],
            ] as const
        ).map(([shareX, shareZ]) =>
            paint(
                createFruit().translate(
                    x + shareX * width,
                    y + 0.02,
                    z + shareZ * depth,
                ),
                color,
            ),
        ),
    ];
}
