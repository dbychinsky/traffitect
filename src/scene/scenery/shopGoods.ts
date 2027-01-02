import type { BufferGeometry } from 'three';
import type { WindowGoods, WindowStage } from '#/scene/scenery/shopWindows';
import { sceneColors } from '#/shared/theme/colors';

/*
 * What the shops of the town show behind their windows. Every display uses
 * large simple shapes, because a player sees it from above the street.
 */

type Parts = readonly BufferGeometry[];

/** Names the display of a shop. */
export type GoodsKind =
    | 'barber'
    | 'bread'
    | 'books'
    | 'clothes'
    | 'deli'
    | 'dining'
    | 'flowers'
    | 'gifts'
    | 'globes'
    | 'laundry'
    | 'medicine'
    | 'music'
    | 'salon'
    | 'tools'
    | 'toys';

const {
    blossomCream,
    blossomPink: PINK,
    foliageDark,
    foliageLight: LEAF,
    roadSignRed: RED,
    sceneryAccessibleParking: BLUE,
    sceneryCanvasRed: RUST,
    sceneryCropGold: GOLD,
    sceneryFrame: DARK,
    sceneryTrim: CREAM,
    sceneryWater: WATER,
    sceneryWood: WOOD,
    sceneryWoodDark: WOOD_DARK,
    serviceMetal: METAL,
    vehicleFront: LIGHT,
} = sceneColors;

const MARGIN: number = 0.02;

/** Places things in a row with equal distances, about as far apart as asked. */
function repeat(
    { width }: WindowStage,
    spacing: number,
    create: (right: number, index: number) => Parts,
): Parts {
    const inner: number = width - MARGIN * 2;
    const count: number = Math.max(Math.floor(inner / spacing), 1);

    return Array.from({ length: count }, (_, index) =>
        create(((index + 0.5) / count - 0.5) * inner, index),
    ).flat();
}

function createShelf(stage: WindowStage, up: number): BufferGeometry {
    return stage.box(WOOD, [stage.width - MARGIN, 0.012], [0, up]);
}

const pick = (colors: readonly string[], index: number): string =>
    colors[index % colors.length];

const GOODS: Readonly<Record<GoodsKind, WindowGoods>> = {
    barber: (stage) =>
        repeat(stage, 0.2, (right) => [
            // A mirror behind a chair with a foot of metal.
            stage.box(WOOD_DARK, [0.13, 0.155], [right, 0.245]),
            stage.box(CREAM, [0.105, 0.13], [right, 0.245], 2),
            stage.box(METAL, [0.025, 0.07], [right, 0.045]),
            stage.box(METAL, [0.09, 0.014], [right, 0.012]),
            stage.box(RED, [0.12, 0.04], [right, 0.085], 3),
            stage.box(RED, [0.085, 0.11], [right, 0.155], 3),
            stage.box(RED, [0.05, 0.03], [right, 0.228], 3),
            stage.box(METAL, [0.14, 0.012], [right, 0.115], 4),
        ]),
    books: (stage) => [
        ...[0.03, 0.155].flatMap((up, row) => [
            createShelf(stage, up),
            ...repeat(stage, 0.03, (right, index) => {
                const height: number = 0.07 + ((index * 5 + row) % 4) * 0.009;

                return [
                    stage.box(
                        pick(
                            [RUST, GOLD, BLUE, foliageDark, CREAM],
                            index + row,
                        ),
                        [0.025, height],
                        [right, up + 0.006 + height / 2],
                    ),
                ];
            }),
        ]),
    ],
    bread: (stage) => [
        createShelf(stage, 0.03),
        ...repeat(stage, 0.085, (right, index) =>
            index % 3 === 2
                ? // A basket with long loaves.
                  [
                      ...[-0.02, 0, 0.02].map((offset, loaf) =>
                          stage.box(
                              pick([GOLD, WOOD], loaf),
                              [0.018, 0.12],
                              [right + offset, 0.11],
                              1,
                              -offset * 6,
                          ),
                      ),
                      stage.box(WOOD_DARK, [0.066, 0.055], [right, 0.064], 2),
                  ]
                : [
                      stage.disc(WOOD, 0.037, [right, 0.056], 1, 0.66),
                      stage.disc(GOLD, 0.03, [right, 0.06], 2, 0.6),
                  ],
        ),
        createShelf(stage, 0.17),
        // Cakes on the upper shelf.
        ...repeat(stage, 0.1, (right, index) => [
            stage.box(
                pick([CREAM, PINK, WOOD_DARK], index),
                [0.066, 0.034],
                [right, 0.193],
            ),
            stage.box(
                pick([PINK, CREAM, CREAM], index),
                [0.046, 0.024],
                [right, 0.221],
            ),
            stage.disc(RED, 0.01, [right, 0.24]),
        ]),
    ],
    clothes: (stage) =>
        repeat(stage, 0.15, (right, index) => {
            const color: string = pick([BLUE, RUST, GOLD, foliageDark], index);

            return [
                stage.box(METAL, [0.01, 0.1], [right, 0.055]),
                stage.box(METAL, [0.06, 0.01], [right, 0.01]),
                stage.shape(
                    color,
                    [
                        [-0.045, 0],
                        [0.045, 0],
                        [0.03, 0.08],
                        [0.045, 0.14],
                        [-0.045, 0.14],
                        [-0.03, 0.08],
                    ],
                    [right, 0.09],
                    2,
                ),
                stage.disc(CREAM, 0.02, [right, 0.255], 2, 1.2),
            ];
        }),
    deli: (stage) => [
        createShelf(stage, 0.03),
        // Wheels of cheese, then hams and sausages on a rail.
        ...repeat(stage, 0.1, (right, index) => [
            stage.disc(
                pick([GOLD, RUST, CREAM], index),
                0.042,
                [right, 0.072],
                1,
                0.85,
            ),
            stage.shape(
                GOLD,
                [
                    [0, 0],
                    [0.036, 0.006],
                    [0.028, 0.026],
                ],
                [right, 0.07],
                2,
            ),
        ]),
        stage.box(METAL, [stage.width - MARGIN, 0.008], [0, 0.27]),
        ...repeat(stage, 0.06, (right, index) => [
            index % 3 === 0
                ? stage.disc(RUST, 0.022, [right, 0.215], 1, 1.9)
                : stage.box(
                      pick([RUST, WOOD_DARK], index),
                      [0.016, 0.085],
                      [right, 0.222],
                  ),
        ]),
    ],
    dining: (stage) => [
        // Lamps above tables between high red benches.
        ...repeat(stage, 0.24, (right) => [
            stage.box(DARK, [0.006, 0.07], [right, stage.height - 0.045]),
            stage.shape(
                GOLD,
                [
                    [-0.038, 0],
                    [0.038, 0],
                    [0.014, 0.034],
                    [-0.014, 0.034],
                ],
                [right, stage.height - 0.105],
                2,
            ),
            stage.disc(LIGHT, 0.015, [right, stage.height - 0.108], 3),
            stage.box(CREAM, [0.1, 0.014], [right, 0.085], 2),
            stage.box(METAL, [0.014, 0.08], [right, 0.042]),
            ...[-1, 1].map((side) =>
                stage.box(RUST, [0.034, 0.14], [right + side * 0.088, 0.07]),
            ),
            stage.box(RED, [0.012, 0.03], [right + 0.022, 0.107], 2),
        ]),
    ],
    flowers: (stage) =>
        repeat(stage, 0.09, (right, index) => {
            const isHigh: boolean = index % 2 === 1;
            const base: number = isHigh ? 0.09 : 0;
            const color: string = pick([PINK, blossomCream, RUST, GOLD], index);

            return [
                ...(isHigh
                    ? [stage.box(WOOD, [0.085, 0.09], [right, 0.045])]
                    : []),
                stage.disc(LEAF, 0.05, [right, base + 0.1], 2, 0.9),
                ...[
                    [-0.026, 0.1],
                    [0.026, 0.104],
                    [0, 0.13],
                    [0.002, 0.092],
                ].map(([dx, dy]) =>
                    stage.disc(color, 0.0165, [right + dx, base + dy], 3),
                ),
                stage.shape(
                    METAL,
                    [
                        [-0.02, 0],
                        [0.02, 0],
                        [0.03, 0.062],
                        [-0.03, 0.062],
                    ],
                    [right, base],
                    4,
                ),
            ];
        }),
    gifts: (stage) => [
        ...[0, 0.15].flatMap((base, row) => [
            createShelf(stage, base + 0.01),
            ...repeat(stage, 0.105, (right, index) => {
                const size: number = 0.06 + ((index + row) % 3) * 0.014;
                const up: number = base + 0.016 + size / 2;

                return [
                    stage.box(
                        pick([RUST, WATER, foliageDark, PINK], index + row),
                        [0.08, size],
                        [right, up],
                    ),
                    stage.box(GOLD, [0.014, size], [right, up], 2),
                    ...[-1, 1].map((side) =>
                        stage.disc(
                            GOLD,
                            0.014,
                            [right + side * 0.013, up + size / 2 + 0.006],
                            2,
                            0.7,
                        ),
                    ),
                ];
            }),
        ]),
    ],
    globes: (stage) =>
        // Glass vessels with coloured water, the old sign of a pharmacist.
        repeat(stage, 0.17, (right, index) => {
            const color: string = pick([RED, foliageDark, BLUE], index);

            return [
                stage.box(WOOD_DARK, [0.1, 0.05], [right, 0.025]),
                stage.box(GOLD, [0.05, 0.026], [right, 0.063]),
                stage.disc(color, 0.055, [right, 0.126], 2),
                stage.box(color, [0.02, 0.06], [right, 0.2]),
                stage.disc(GOLD, 0.017, [right, 0.236], 2),
                stage.box(CREAM, [0.008, 0.05], [right + 0.026, 0.134], 3, 0.5),
            ];
        }),
    laundry: (stage) => [
        ...[0, 0.155].flatMap((base, row) =>
            repeat(stage, 0.135, (right, index) => [
                stage.box(CREAM, [0.125, 0.15], [right, base + 0.077]),
                stage.box(
                    row === 0 ? WATER : METAL,
                    [0.112, 0.022],
                    [right, base + 0.134],
                    2,
                ),
                stage.disc(METAL, 0.049, [right, base + 0.064], 2),
                stage.disc(DARK, 0.037, [right, base + 0.064], 3),
                stage.disc(
                    pick([WATER, PINK, GOLD, LEAF], index + row * 2),
                    0.027,
                    [right, base + 0.055],
                    4,
                    0.62,
                ),
            ]),
        ),
    ],
    medicine: (stage) => [
        ...[0.02, 0.135].flatMap((up, row) => [
            createShelf(stage, up),
            ...repeat(stage, 0.05, (right, index) => {
                const color: string = pick(
                    [CREAM, LEAF, WATER, CREAM, RUST, GOLD],
                    index + row * 2,
                );

                return (index + row) % 3 === 0
                    ? [
                          stage.box(CREAM, [0.018, 0.018], [right, up + 0.078]),
                          stage.box(color, [0.034, 0.062], [right, up + 0.038]),
                      ]
                    : [
                          stage.box(color, [0.041, 0.052], [right, up + 0.033]),
                          stage.box(
                              CREAM,
                              [0.041, 0.014],
                              [right, up + 0.034],
                              2,
                          ),
                      ];
            }),
        ]),
    ],
    music: (stage) =>
        // Guitars on stands between records on the wall.
        repeat(stage, 0.13, (right, index) =>
            index % 2 === 0
                ? [
                      stage.box(WOOD_DARK, [0.016, 0.13], [right, 0.2]),
                      stage.box(DARK, [0.026, 0.03], [right, 0.275]),
                      stage.disc(pick([GOLD, RUST], index / 2), 0.045, [
                          right,
                          0.065,
                      ]),
                      stage.disc(pick([GOLD, RUST], index / 2), 0.033, [
                          right,
                          0.118,
                      ]),
                      stage.disc(DARK, 0.013, [right, 0.088], 2),
                  ]
                : [
                      stage.box(CREAM, [0.095, 0.095], [right, 0.225]),
                      stage.disc(DARK, 0.042, [right, 0.225], 2),
                      stage.disc(RED, 0.014, [right, 0.225], 3),
                      stage.box(BLUE, [0.095, 0.095], [right, 0.1]),
                      stage.disc(DARK, 0.042, [right, 0.1], 2),
                      stage.disc(GOLD, 0.014, [right, 0.1], 3),
                  ],
        ),
    salon: (stage) =>
        repeat(stage, 0.2, (right) => [
            stage.disc(GOLD, 0.068, [right, 0.24], 1, 1.15),
            stage.disc(CREAM, 0.055, [right, 0.24], 2, 1.15),
            stage.box(METAL, [0.02, 0.07], [right, 0.04]),
            stage.box(PINK, [0.115, 0.036], [right, 0.085], 3),
            stage.disc(PINK, 0.05, [right, 0.14], 3),
            stage.box(METAL, [0.08, 0.012], [right, 0.01]),
        ]),
    tools: (stage) => [
        // Tools hang above cans of paint.
        stage.box(WOOD, [stage.width - MARGIN, 0.17], [0, 0.22]),
        ...repeat(stage, 0.09, (right, index) => {
            switch (index % 3) {
                case 0:
                    return [
                        stage.box(GOLD, [0.014, 0.12], [right, 0.21], 2),
                        stage.box(DARK, [0.058, 0.026], [right, 0.27], 3),
                    ];
                case 1:
                    return [
                        stage.shape(
                            CREAM,
                            [
                                [-0.014, -0.05],
                                [0.012, -0.05],
                                [0.03, 0.05],
                                [-0.014, 0.05],
                            ],
                            [right, 0.205],
                            2,
                        ),
                        stage.box(
                            RUST,
                            [0.046, 0.03],
                            [right + 0.008, 0.27],
                            2,
                        ),
                    ];
                default:
                    return [
                        stage.box(METAL, [0.015, 0.12], [right, 0.21], 2),
                        stage.disc(METAL, 0.024, [right, 0.272], 2),
                        stage.box(WOOD, [0.018, 0.024], [right, 0.285], 3),
                    ];
            }
        }),
        ...repeat(stage, 0.062, (right, index) => [
            stage.box(METAL, [0.05, 0.056], [right, 0.03]),
            stage.box(
                pick([RED, BLUE, GOLD, foliageDark], index),
                [0.05, 0.03],
                [right, 0.03],
                2,
            ),
        ]),
    ],
    toys: (stage) => [
        createShelf(stage, 0.012),
        ...repeat(stage, 0.13, (right, index) =>
            index % 2 === 0
                ? // A bear, then a tower of blocks.
                  [
                      stage.disc(WOOD, 0.044, [right, 0.06]),
                      stage.disc(WOOD, 0.034, [right, 0.122]),
                      ...[-1, 1].map((side) =>
                          stage.disc(WOOD, 0.014, [right + side * 0.027, 0.15]),
                      ),
                      stage.disc(CREAM, 0.022, [right, 0.056], 2),
                      stage.disc(CREAM, 0.012, [right, 0.113], 2),
                  ]
                : [
                      stage.box(RED, [0.05, 0.05], [right - 0.027, 0.045]),
                      stage.box(BLUE, [0.05, 0.05], [right + 0.027, 0.045]),
                      stage.box(GOLD, [0.05, 0.05], [right, 0.096]),
                      stage.disc(LEAF, 0.022, [right, 0.143]),
                  ],
        ),
    ],
};

/** Returns the display of a kind for a shop window. */
export function getGoods(kind: GoodsKind): WindowGoods {
    return GOODS[kind];
}
