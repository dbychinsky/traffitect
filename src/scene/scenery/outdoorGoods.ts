import type { BufferGeometry } from 'three';
import {
    block,
    box,
    cylinder,
    getModelDetail,
} from '#/scene/models/modelParts';
import { createBeam } from '#/scene/scenery/pitchedRoofs';
import { sceneColors } from '#/shared/theme/colors';

/*
 * Goods that a store for builders or farmers sets out before its door and in its
 * yard. A point gives the middle of the goods on the ground or the walk.
 */

type Parts = readonly BufferGeometry[];
type Place = readonly [x: number, y: number, z: number];

const {
    roadSignRed: RED,
    sceneryAccessibleParking: BLUE,
    sceneryBrick: BRICK,
    sceneryCanvasGreen: GREEN,
    sceneryConcrete: CONCRETE,
    sceneryCropGold: GOLD,
    sceneryFrame: DARK,
    sceneryPlaster: CREAM,
    sceneryTrim: TRIM,
    sceneryWood: WOOD,
    sceneryWoodDark: WOOD_DARK,
    serviceMetal: METAL,
} = sceneColors;

/** Creates a pallet of wood. */
export function createGoodsPallet(
    [x, y, z]: Place,
    [width, depth]: readonly [width: number, depth: number],
): Parts {
    return [
        box(WOOD, [width, 0.02, depth], [x, y + 0.05, z]),
        ...[-0.42, 0, 0.42].map((share) =>
            box(
                WOOD_DARK,
                [0.045, 0.04, depth],
                [x + share * width, y + 0.02, z],
            ),
        ),
    ];
}

/** Creates sacks in crossed layers on a pallet. */
export function createSackPallet(
    [x, y, z]: Place,
    layers: number,
    [sack, label]: readonly [sack: string, label: string],
): Parts {
    return [
        ...createGoodsPallet([x, y, z], [0.34, 0.3]),
        ...Array.from({ length: layers }, (_, layer) => {
            const isAcross: boolean = layer % 2 === 1;
            const sackY: number = y + 0.09 + layer * 0.06;

            return [-0.078, 0.078].flatMap((offset) => {
                const center: Place = isAcross
                    ? [x, sackY, z + offset * 0.9]
                    : [x + offset, sackY, z];

                return [
                    block(
                        sack,
                        isAcross ? [0.31, 0.058, 0.135] : [0.15, 0.058, 0.28],
                        center,
                        0,
                        0.022,
                    ),
                    box(
                        label,
                        isAcross ? [0.07, 0.008, 0.1] : [0.11, 0.008, 0.07],
                        [center[0], sackY + 0.029, center[2]],
                    ),
                ];
            });
        }).flat(),
    ];
}

/** Creates a stack of separate boards that lie along z on two bearers. */
export function createBoardStack(
    [x, y, z]: Place,
    [width, length]: readonly [width: number, length: number],
    layers: number,
): Parts {
    const count: number = getModelDetail() === 0 ? 4 : 1;
    const board: number = width / count;
    const tones: readonly string[] = [WOOD, GOLD, sceneColors.scenerySoil];

    return [
        ...[-0.32, 0.32].map((share) =>
            box(
                DARK,
                [width + 0.03, 0.03, 0.04],
                [x, y + 0.015, z + share * length],
            ),
        ),
        ...Array.from({ length: layers }, (_, layer) =>
            Array.from({ length: count }, (_, index) =>
                box(
                    tones[(layer * 2 + index) % tones.length],
                    [
                        board - 0.006,
                        0.034,
                        length - ((layer * 3 + index * 5) % 4) * 0.018,
                    ],
                    [
                        x + ((index + 0.5) / count - 0.5) * width,
                        y + 0.05 + layer * 0.039,
                        z,
                    ],
                ),
            ),
        ).flat(),
    ];
}

/** Creates a bundle of pipes along z in a cradle. */
export function createPipeBundle(
    [x, y, z]: Place,
    length: number,
    color: string = CONCRETE,
): Parts {
    const radius: number = 0.034;

    return [
        ...[0, 1, 2].flatMap((row) =>
            Array.from({ length: 4 - row }, (_, index) => {
                const center: Place = [
                    x + (index - (3 - row) / 2) * radius * 2,
                    y + 0.03 + radius + row * radius * 1.74,
                    z,
                ];

                return [
                    cylinder(color, radius, length, center, 8),
                    cylinder(DARK, radius * 0.66, length + 0.004, center, 8),
                ];
            }).flat(),
        ),
        ...[-0.3, 0.3].flatMap((share) => [
            box(
                WOOD_DARK,
                [0.32, 0.03, 0.04],
                [x, y + 0.015, z + share * length],
            ),
            ...[-1, 1].map((side) =>
                box(
                    WOOD_DARK,
                    [0.025, 0.14, 0.04],
                    [x + side * 0.155, y + 0.07, z + share * length],
                ),
            ),
        ]),
    ];
}

/** Creates a pallet with a block of bricks and two cords. */
export function createBrickPallet([x, y, z]: Place): Parts {
    return [
        ...createGoodsPallet([x, y, z], [0.32, 0.3]),
        box(BRICK, [0.28, 0.16, 0.26], [x, y + 0.14, z]),
        ...[-0.07, 0.07].map((offset) =>
            box(DARK, [0.012, 0.164, 0.264], [x + offset, y + 0.14, z]),
        ),
        box(BRICK, [0.14, 0.05, 0.12], [x - 0.05, y + 0.245, z + 0.03]),
    ];
}

/** Creates a ladder that leans on a wall at positive z. */
export function createLadder([x, y, z]: Place, height: number): Parts {
    const lean: number = 0.1;
    const rungs: number = Math.round(height / 0.075);

    return [
        ...[-1, 1].map((side) =>
            createBeam(
                GOLD,
                [x + side * 0.055, y, z - lean],
                [x + side * 0.055, y + height, z],
                [0.014, 0.022],
            ),
        ),
        ...Array.from({ length: rungs }, (_, index) => {
            const share: number = (index + 0.6) / rungs;

            return box(
                METAL,
                [0.11, 0.012, 0.012],
                [x, y + share * height, z - lean * (1 - share)],
            );
        }),
    ];
}

/** Creates a wheelbarrow that stands along x. */
export function createWheelbarrow([x, y, z]: Place, color: string): Parts {
    return [
        block(color, [0.2, 0.07, 0.15], [x, y + 0.13, z], 0.12),
        box(DARK, [0.17, 0.012, 0.12], [x + 0.004, y + 0.164, z], 0.12),
        cylinder(DARK, 0.045, 0.03, [x + 0.13, y + 0.045, z], 10),
        cylinder(METAL, 0.02, 0.034, [x + 0.13, y + 0.045, z], 8),
        ...[-1, 1].flatMap((side) => [
            createBeam(
                WOOD_DARK,
                [x + 0.13, y + 0.055, z + side * 0.03],
                [x - 0.2, y + 0.155, z + side * 0.075],
                [0.014, 0.016],
            ),
            box(
                METAL,
                [0.014, 0.1, 0.014],
                [x - 0.07, y + 0.05, z + side * 0.055],
            ),
        ]),
    ];
}

/** Creates a pyramid of paint cans. */
export function createPaintCans([x, y, z]: Place): Parts {
    const lids: readonly string[] = [RED, BLUE, GOLD, GREEN, TRIM, RED];

    return [0, 1, 2]
        .flatMap((row) =>
            Array.from({ length: 3 - row }, (_, index): Place => [
                x + (index - (2 - row) / 2) * 0.084,
                y + 0.036 + row * 0.072,
                z,
            ]),
        )
        .flatMap(([canX, canY, canZ], index) => [
            cylinder(METAL, 0.039, 0.068, [canX, canY, canZ], 10, 'y'),
            cylinder(lids[index], 0.0405, 0.036, [canX, canY, canZ], 10, 'y'),
        ]);
}

/** Creates a barrel with rakes, brooms, and spades. */
export function createToolBarrel([x, y, z]: Place): Parts {
    const tools: readonly (readonly [dx: number, dz: number, head: string])[] =
        [
            [-0.06, 0.01, RED],
            [0.055, 0.03, GREEN],
            [0.01, -0.05, METAL],
            [-0.01, 0.06, GOLD],
        ];

    return [
        cylinder(WOOD, 0.062, 0.15, [x, y + 0.075, z], 10, 'y', 0.068),
        ...[0.04, 0.115].map((ringY) =>
            cylinder(DARK, 0.069, 0.012, [x, y + ringY, z], 10, 'y'),
        ),
        ...tools.flatMap(([dx, dz, head], index) => {
            const top: number = y + 0.36 + (index % 2) * 0.03;

            return [
                createBeam(
                    WOOD_DARK,
                    [x + dx * 0.3, y + 0.1, z + dz * 0.3],
                    [x + dx, top, z + dz],
                    [0.011, 0.011],
                ),
                box(
                    head,
                    index % 2 === 0
                        ? [0.075, 0.016, 0.02]
                        : [0.05, 0.06, 0.012],
                    [x + dx, top + 0.01, z + dz],
                ),
            ];
        }),
    ];
}

/** Creates two cans for milk. */
export function createMilkCans([x, y, z]: Place): Parts {
    return [-0.055, 0.06].flatMap((offset, index) => [
        cylinder(
            METAL,
            0.045,
            0.12,
            [x + offset, y + 0.06, z - index * 0.03],
            10,
            'y',
        ),
        cylinder(
            METAL,
            0.045,
            0.04,
            [x + offset, y + 0.14, z - index * 0.03],
            10,
            'y',
            0.024,
        ),
        cylinder(
            DARK,
            0.032,
            0.016,
            [x + offset, y + 0.166, z - index * 0.03],
            10,
            'y',
        ),
    ]);
}

/** Creates a bale of straw with two cords. */
export function createStrawBale([x, y, z]: Place): Parts {
    return [
        block(GOLD, [0.24, 0.12, 0.15], [x, y + 0.06, z]),
        ...[-0.06, 0.06].map((offset) =>
            box(WOOD_DARK, [0.012, 0.125, 0.155], [x + offset, y + 0.06, z]),
        ),
    ];
}

/** Creates a low rack with boxes of seed packets or small tools. */
export function createCrateRack(
    [x, y, z]: Place,
    colors: readonly string[],
): Parts {
    return [
        ...[-1, 1].map((side) =>
            box(WOOD_DARK, [0.02, 0.2, 0.16], [x + side * 0.2, y + 0.1, z]),
        ),
        ...[0.07, 0.17].flatMap((shelfY, row) => [
            box(
                WOOD,
                [0.38, 0.014, 0.11],
                [x, y + shelfY, z - 0.02 + row * 0.045],
            ),
            ...colors.map((color, index) =>
                block(
                    color,
                    [0.38 / colors.length - 0.014, 0.05, 0.09],
                    [
                        x + ((index + 0.5) / colors.length - 0.5) * 0.38,
                        y + shelfY + 0.032,
                        z - 0.02 + row * 0.045,
                    ],
                ),
            ),
        ]),
        box(CREAM, [0.3, 0.05, 0.012], [x, y + 0.255, z + 0.065]),
        ...[-1, 1].map((side) =>
            box(
                WOOD_DARK,
                [0.014, 0.1, 0.012],
                [x + side * 0.15, y + 0.22, z + 0.068],
            ),
        ),
    ];
}
