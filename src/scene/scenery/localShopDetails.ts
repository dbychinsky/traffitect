import { Color, type BufferGeometry } from 'three';
import {
    block,
    box,
    cylinder,
    getModelDetail,
} from '#/scene/models/modelParts';
import { createAwning } from '#/scene/scenery/buildingGeometry';
import { createPottedPlant } from '#/scene/scenery/plants/plantGeometry';
import { sceneColors } from '#/shared/theme/colors';

/*
 * Details that give the small shops of the main street their character. They are
 * built on a wall that faces negative z at zero.
 */

type Parts = readonly BufferGeometry[];

/** Names the goods that a shop shows behind its window. */
export type ShopWindowGoods =
    'books' | 'bread' | 'chairs' | 'flowers' | 'laundry';

const {
    blossomCream,
    blossomPink,
    leafShrub,
    sceneryAccessibleParking: POLE_BLUE,
    sceneryCanvasGreen,
    sceneryCanvasRed,
    sceneryConcrete: CONCRETE,
    sceneryCropGold,
    sceneryFrame: FRAME,
    sceneryGlass: GLASS,
    sceneryPlaster: PLASTER,
    sceneryRoofSlate,
    scenerySoil: BREAD,
    sceneryTrim: TRIM,
    sceneryWood: WOOD,
    sceneryWoodDark: WOOD_DARK,
} = sceneColors;

/** Height of an awning between its edge and the wall. */
const AWNING_RISE: number = 0.11;
/** Distance that the top of an awning keeps from the wall. */
const AWNING_TOP: number = 0.03;
const RIB_SPACING: number = 0.085;
/** Brightness of a seam relative to its awning. */
const SEAM_SHADE: number = 0.62;
/** Goods stand out of the glass by less than its bars. */
const GOODS_DEPTH: number = 0.07;
/** Lower edge of a shop window. */
const WINDOW_BASE_Y: number = 0.11;

/** Creates an awning of painted metal with standing seams and a low edge. */
export function createMetalAwning(
    color: string,
    [x, y]: readonly [x: number, y: number],
    width: number,
    depth: number = 0.26,
): Parts {
    const parts: BufferGeometry[] = [
        createAwning(color, [x, y, 0], width, depth),
        box(
            color,
            [width, 0.034, 0.014],
            [x, y - AWNING_TOP - 0.014, 0.007 - depth],
        ),
    ];
    // The seams are too thin to show from far away.
    if (getModelDetail() > 0) return parts;

    const seam: string = `#${new Color(color).multiplyScalar(SEAM_SHADE).getHexString()}`;
    const run: number = depth - AWNING_TOP;
    const count: number = Math.round(width / RIB_SPACING);
    for (let index: number = 0; index <= count; index += 1) {
        parts.push(
            box(
                seam,
                [0.01, 0.012, Math.hypot(run, AWNING_RISE)],
                [0, 0.004, 0],
            )
                .rotateX(-Math.atan2(AWNING_RISE, run))
                .translate(
                    x + (index / count - 0.5) * (width - 0.012),
                    y - AWNING_TOP + AWNING_RISE / 2,
                    -(depth + AWNING_TOP) / 2,
                ),
        );
    }

    return parts;
}

/** Creates goods in the lower half of a shop window. */
export function createWindowGoods(
    goods: ShopWindowGoods,
    x: number,
    width: number,
): Parts {
    if (getModelDetail() > 0) return [];
    const place = (count: number): readonly number[] =>
        Array.from(
            { length: count },
            (_, index) => x + ((index + 0.5) / count - 0.5) * (width - 0.06),
        );

    switch (goods) {
        case 'books':
            return createShelves(x, width, 9, (index) => [
                [
                    sceneryCanvasRed,
                    sceneryCanvasGreen,
                    sceneryCropGold,
                    PLASTER,
                ][index % 4],
                [0.035, 0.06 + (index % 3) * 0.01],
            ]);
        case 'bread':
            return createShelves(x, width, 6, (index) => [
                index % 2 === 0 ? BREAD : sceneryCropGold,
                [0.07, 0.032],
            ]);
        case 'chairs':
            return place(2).flatMap((chairX) => [
                box(FRAME, [0.03, 0.06, GOODS_DEPTH], [chairX, 0.13, 0]),
                box(
                    sceneryCanvasRed,
                    [0.11, 0.035, GOODS_DEPTH],
                    [chairX, 0.17, 0],
                ),
                box(
                    sceneryCanvasRed,
                    [0.08, 0.1, GOODS_DEPTH],
                    [chairX, 0.225, 0],
                ),
            ]);
        case 'flowers':
            return place(7).flatMap((flowerX, index) => {
                const height: number = 0.05 + ((index * 5) % 3) * 0.022;

                return [
                    box(
                        leafShrub,
                        [0.07, height, GOODS_DEPTH],
                        [flowerX, WINDOW_BASE_Y + height / 2, 0],
                    ),
                    cylinder(
                        [blossomPink, blossomCream, sceneryCanvasRed][
                            index % 3
                        ],
                        0.034,
                        GOODS_DEPTH + 0.002,
                        [flowerX, WINDOW_BASE_Y + height + 0.015, 0],
                        8,
                    ),
                ];
            });
        case 'laundry':
            return place(4).flatMap((machineX) => [
                box(
                    PLASTER,
                    [0.125, 0.15, GOODS_DEPTH],
                    [machineX, WINDOW_BASE_Y + 0.075, 0],
                ),
                cylinder(
                    sceneryRoofSlate,
                    0.044,
                    GOODS_DEPTH + 0.002,
                    [machineX, WINDOW_BASE_Y + 0.066, 0],
                    12,
                ),
                cylinder(
                    GLASS,
                    0.031,
                    GOODS_DEPTH + 0.004,
                    [machineX, WINDOW_BASE_Y + 0.066, 0],
                    12,
                ),
            ]);
    }
}

/** Creates two shelves with goods of a given colour and size. */
function createShelves(
    x: number,
    width: number,
    count: number,
    describe: (
        index: number,
    ) => readonly [
        color: string,
        size: readonly [width: number, height: number],
    ],
): Parts {
    return [0, 1].flatMap((row) => {
        const y: number = WINDOW_BASE_Y + 0.02 + row * 0.1;

        return [
            box(WOOD, [width - 0.04, 0.012, GOODS_DEPTH], [x, y, 0]),
            ...Array.from({ length: count }, (_, index) => {
                const [color, [itemWidth, height]] = describe(index + row * 2);

                return box(
                    color,
                    [itemWidth, height, GOODS_DEPTH],
                    [
                        x + ((index + 0.5) / count - 0.5) * (width - 0.08),
                        y + 0.006 + height / 2,
                        0,
                    ],
                );
            }),
        ];
    });
}

/** Creates horizontal boards on a front of a given width and height. */
export function createSiding(
    color: string,
    width: number,
    [bottom, top]: readonly [bottom: number, top: number],
): Parts {
    if (getModelDetail() > 0) return [];
    const count: number = Math.floor((top - bottom) / 0.06);

    return Array.from({ length: count }, (_, index) =>
        box(
            color,
            [width, 0.008, 0.012],
            [0, bottom + ((index + 0.5) * (top - bottom)) / count, 0],
        ),
    );
}

/** Creates the striped pole of a barber. */
export function createBarberPole(x: number, y: number): Parts {
    const z: number = -0.05;

    return [
        cylinder(TRIM, 0.022, 0.15, [x, y, z], 10, 'y'),
        ...[-0.045, 0, 0.045].map((offset, index) =>
            cylinder(
                index === 1 ? POLE_BLUE : sceneryCanvasRed,
                0.0225,
                0.022,
                [0, 0, 0],
                10,
                'y',
            )
                .rotateZ(0.35)
                .translate(x, y + offset, z),
        ),
        ...[-1, 1].map((side) =>
            cylinder(FRAME, 0.028, 0.024, [x, y + side * 0.085, z], 10, 'y'),
        ),
        box(FRAME, [0.02, 0.02, 0.05], [x, y + 0.085, -0.025]),
    ];
}

/** Creates a tall pot with a clipped round plant beside a door. */
export function createEntrancePlanter(x: number, z: number): Parts {
    return [
        cylinder(CONCRETE, 0.045, 0.12, [x, 0.12, z], 10, 'y', 0.062),
        cylinder(WOOD_DARK, 0.052, 0.012, [x, 0.179, z], 10, 'y'),
        ...createPottedPlant([x, 0.255, z], [0.15, 0.17, 0.15]),
    ];
}

/** Creates a wooden box with flowers below a window. */
export function createFlowerBox(x: number, z: number): Parts {
    return [
        block(WOOD, [0.3, 0.09, 0.12], [x, 0.105, z]),
        ...[-0.08, 0, 0.08].flatMap((offset, index) =>
            createPottedPlant(
                [x + offset, 0.175, z],
                [0.12, 0.09, 0.11],
                leafShrub,
                index === 1 ? blossomCream : blossomPink,
            ),
        ),
    ];
}
