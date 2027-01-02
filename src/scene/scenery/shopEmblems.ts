import type { BufferGeometry } from 'three';
import {
    cylinder,
    block,
    box,
    getModelDetail,
} from '#/scene/models/modelParts';
import {
    flatBox,
    flatDisc,
    flatShape,
    type FlatPoint,
} from '#/scene/scenery/flatParts';
import { createLettering } from '#/scene/scenery/signLettering';
import { sceneColors } from '#/shared/theme/colors';

/*
 * Signs with pictures of what a business sells. They name a shop for a player
 * who is too far away to read its letters.
 */

type Parts = readonly BufferGeometry[];

/** Names the picture on a sign. */
export type EmblemKind =
    | 'block'
    | 'book'
    | 'bread'
    | 'burger'
    | 'cheese'
    | 'cross'
    | 'cup'
    | 'flame'
    | 'flower'
    | 'gift'
    | 'jacket'
    | 'mirror'
    | 'mortar'
    | 'note'
    | 'scissors'
    | 'tools'
    | 'washer'
    | 'wheat';

/** Colours of a painted sign. */
export interface SignColors {
    readonly board: string;
    readonly border: string;
    readonly letters: string;
}

/** Colours of a round sign. */
export type EmblemColors = Pick<SignColors, 'board' | 'border'>;

const {
    blossomPink: PINK,
    foliageLight: LEAF,
    roadSignRed: RED,
    sceneryAccessibleParking: BLUE,
    sceneryCanvasGreen: GREEN,
    sceneryCanvasRed: RUST,
    sceneryCropGold: GOLD,
    sceneryFrame: DARK,
    sceneryTrim: CREAM,
    sceneryWater: WATER,
    sceneryWood: WOOD,
    sceneryWoodDark: WOOD_DARK,
    serviceMetal: METAL,
} = sceneColors;

/** Distance between two layers of a picture. */
const LAYER: number = 0.0035;
const QUARTER: number = Math.PI / 4;

/** Outlines and colours in layers, on a square with a side of one. */
const PICTURES: Readonly<Record<EmblemKind, () => Parts>> = {
    block: () => [
        flatBox(BLUE, [0.42, 0.42], [-0.24, -0.2]),
        flatBox(RED, [0.42, 0.42], [0.24, -0.2]),
        flatBox(GOLD, [0.42, 0.42], [0, 0.26]),
        flatDisc(CREAM, 0.11, [-0.24, -0.2]),
        flatBox(CREAM, [0.2, 0.2], [0.24, -0.2]),
        flatShape(CREAM, [
            [-0.13, 0.16],
            [0.13, 0.16],
            [0, 0.38],
        ]),
    ],
    book: () => [
        flatShape(RUST, [
            [-0.5, -0.3],
            [0, -0.4],
            [0.5, -0.3],
            [0.5, 0.34],
            [0, 0.24],
            [-0.5, 0.34],
        ]),
        flatShape(CREAM, [
            [-0.44, -0.22],
            [-0.02, -0.31],
            [-0.02, 0.27],
            [-0.44, 0.37],
        ]),
        flatShape(CREAM, [
            [0.02, -0.31],
            [0.44, -0.22],
            [0.44, 0.37],
            [0.02, 0.27],
        ]),
        ...[0.16, 0.02, -0.12].flatMap((up) =>
            [-1, 1].map((side) =>
                flatBox(METAL, [0.28, 0.04], [side * 0.23, up], side * 0.21),
            ),
        ),
    ],
    bread: () => [
        flatShape(WOOD_DARK, loaf(0.5, 0.33)),
        flatShape(GOLD, loaf(0.45, 0.28)),
        ...[-0.22, 0, 0.22].map((right) =>
            flatBox(CREAM, [0.065, 0.3], [right, 0.03], -0.5),
        ),
    ],
    burger: () => [
        flatShape(GOLD, [
            [-0.44, 0.08],
            [0.44, 0.08],
            [0.4, 0.26],
            [0.24, 0.39],
            [0, 0.43],
            [-0.24, 0.39],
            [-0.4, 0.26],
        ]),
        flatBox(LEAF, [0.94, 0.1], [0, 0.03]),
        flatBox(WOOD_DARK, [0.86, 0.14], [0, -0.09]),
        flatBox(RED, [0.88, 0.045], [0, -0.015]),
        flatShape(GOLD, [
            [-0.42, -0.17],
            [-0.36, -0.36],
            [0.36, -0.36],
            [0.42, -0.17],
        ]),
        ...[-0.2, 0, 0.2].map((right) =>
            flatDisc(CREAM, 0.028, [right, 0.27 + (right === 0 ? 0.05 : 0)], {
                segments: 6,
            }),
        ),
    ],
    cheese: () => [
        flatShape(GOLD, [
            [-0.5, -0.3],
            [0.5, -0.3],
            [0.5, 0.02],
            [-0.5, 0.02],
        ]),
        flatShape(CREAM, [
            [-0.5, 0.02],
            [0.5, 0.02],
            [0.34, 0.36],
        ]),
        ...(
            [
                [-0.24, -0.14, 0.075],
                [0.06, -0.19, 0.055],
                [0.32, -0.11, 0.08],
            ] as const
        ).map(([right, up, radius]) =>
            flatDisc(WOOD, radius, [right, up], { segments: 8 }),
        ),
    ],
    cross: () => [flatBox(GREEN, [0.3, 0.88]), flatBox(GREEN, [0.88, 0.3])],
    cup: () => [
        flatDisc(CREAM, 0.17, [0.36, -0.05]),
        flatDisc(WOOD_DARK, 0.1, [0.36, -0.05]),
        flatShape(CREAM, [
            [-0.4, 0.14],
            [-0.3, -0.3],
            [0.2, -0.3],
            [0.32, 0.14],
        ]),
        flatBox(CREAM, [0.86, 0.07], [-0.03, -0.38]),
        ...[-0.2, 0, 0.18].map((right) =>
            flatBox(CREAM, [0.05, 0.22], [right - 0.03, 0.33], -0.25),
        ),
    ],
    flame: () => [
        flatShape(RED, [
            [0, -0.46],
            [0.3, -0.32],
            [0.36, -0.04],
            [0.2, 0.2],
            [0.14, 0.04],
            [0.02, 0.48],
            [-0.2, 0.22],
            [-0.36, -0.06],
            [-0.3, -0.32],
        ]),
        flatShape(GOLD, [
            [0, -0.4],
            [0.17, -0.28],
            [0.16, -0.08],
            [0.02, 0.16],
            [-0.17, -0.1],
            [-0.17, -0.28],
        ]),
    ],
    flower: () => [
        ...[0, 1, 2, 3, 4].map((index) => {
            const turn: number = (index * Math.PI * 2) / 5 + Math.PI / 2;

            return flatDisc(PINK, 0.19, [
                Math.cos(turn) * 0.24,
                Math.sin(turn) * 0.24 + 0.06,
            ]);
        }),
        flatDisc(GOLD, 0.13, [0, 0.06]),
        ...[-1, 1].map((side) =>
            flatDisc(LEAF, 0.19, [side * 0.28, -0.36], {
                segments: 8,
                stretch: 0.45,
                turnRadians: side * 0.5,
            }),
        ),
    ],
    gift: () => [
        flatBox(RUST, [0.72, 0.5], [0, -0.17]),
        flatBox(RED, [0.82, 0.16], [0, 0.1]),
        flatBox(GOLD, [0.13, 0.66], [0, -0.09]),
        ...[-1, 1].map((side) =>
            flatDisc(GOLD, 0.17, [side * 0.16, 0.29], {
                stretch: 0.6,
                turnRadians: side * 0.5,
            }),
        ),
    ],
    jacket: () => [
        flatShape(BLUE, [
            [-0.24, -0.42],
            [0.24, -0.42],
            [0.25, 0.08],
            [0.42, -0.2],
            [0.52, -0.1],
            [0.3, 0.36],
            [0.1, 0.42],
            [-0.1, 0.42],
            [-0.3, 0.36],
            [-0.52, -0.1],
            [-0.42, -0.2],
            [-0.25, 0.08],
        ]),
        flatShape(CREAM, [
            [-0.1, 0.42],
            [0, 0.16],
            [0.1, 0.42],
        ]),
        flatBox(CREAM, [0.03, 0.56], [0, -0.13]),
    ],
    mirror: () => [
        flatBox(GOLD, [0.1, 0.42], [0, -0.3]),
        flatDisc(GOLD, 0.33, [0, 0.15], { segments: 16 }),
        flatDisc(WATER, 0.25, [0, 0.15], { segments: 16 }),
        flatBox(CREAM, [0.05, 0.28], [0.04, 0.17], -0.6),
    ],
    mortar: () => [
        flatBox(WOOD_DARK, [0.1, 0.56], [0.17, 0.22], -0.55),
        flatShape(GREEN, [
            [-0.4, 0.1],
            [-0.3, -0.24],
            [-0.14, -0.34],
            [0.14, -0.34],
            [0.3, -0.24],
            [0.4, 0.1],
        ]),
        flatBox(GREEN, [0.92, 0.1], [0, 0.11]),
        flatBox(GREEN, [0.5, 0.1], [0, -0.38]),
        flatBox(CREAM, [0.1, 0.26], [0, -0.11]),
        flatBox(CREAM, [0.26, 0.1], [0, -0.11]),
    ],
    note: () => [
        ...[-0.26, 0.24].flatMap((right) => [
            flatDisc(CREAM, 0.15, [right - 0.08, -0.3], { stretch: 0.75 }),
            flatBox(CREAM, [0.06, 0.62], [right + 0.04, 0.02]),
        ]),
        flatShape(CREAM, [
            [-0.25, 0.22],
            [0.31, 0.32],
            [0.31, 0.46],
            [-0.25, 0.36],
        ]),
    ],
    scissors: () => [
        ...[-1, 1].flatMap((side) => [
            flatBox(CREAM, [0.085, 0.66], [side * 0.11, 0.14], -side * 0.34),
            flatDisc(GOLD, 0.17, [-side * 0.2, -0.3]),
            flatDisc(DARK, 0.09, [-side * 0.2, -0.3]),
        ]),
        flatDisc(DARK, 0.04, [0, -0.04], { segments: 6 }),
    ],
    tools: () => [
        // A wrench below a hammer.
        flatBox(METAL, [0.12, 0.72], [0, 0], QUARTER),
        flatDisc(METAL, 0.17, [-0.3, 0.3]),
        flatBox(DARK, [0.13, 0.17], [-0.37, 0.37], QUARTER),
        flatDisc(METAL, 0.12, [0.28, -0.28]),
        flatBox(GOLD, [0.11, 0.84], [-0.02, -0.02], -QUARTER),
        flatBox(CREAM, [0.46, 0.18], [0.28, 0.28], -QUARTER),
    ],
    washer: () => [
        flatBox(CREAM, [0.84, 0.94]),
        flatBox(WATER, [0.74, 0.12], [0, 0.35]),
        flatDisc(METAL, 0.33, [0, -0.09], { segments: 18 }),
        flatDisc(BLUE, 0.25, [0, -0.09], { segments: 18 }),
        flatShape(CREAM, [
            [-0.24, -0.11],
            [-0.1, -0.05],
            [0.08, -0.13],
            [0.24, -0.06],
            [0.15, -0.28],
            [-0.15, -0.28],
        ]),
    ],
    wheat: () => [
        flatBox(GOLD, [0.045, 0.92], [0, -0.04]),
        ...[0.26, 0.06, -0.14].flatMap((up) =>
            [-1, 1].map((side) =>
                flatDisc(GOLD, 0.15, [side * 0.14, up], {
                    segments: 8,
                    stretch: 0.45,
                    turnRadians: side * 0.9,
                }),
            ),
        ),
        flatDisc(GOLD, 0.13, [0, 0.42], {
            segments: 8,
            stretch: 0.5,
            turnRadians: Math.PI / 2,
        }),
    ],
};

/** Returns the outline of a loaf of bread. */
function loaf(halfWidth: number, halfHeight: number): readonly FlatPoint[] {
    return Array.from({ length: 14 }, (_, index) => {
        const turn: number = (index * Math.PI * 2) / 14;
        const up: number = Math.sin(turn) * halfHeight;

        // The bottom of a loaf is flatter than its top.
        return [Math.cos(turn) * halfWidth, up < 0 ? up * 0.7 : up];
    });
}

/**
 * Creates a picture of a given size in front of a surface at a depth. Later
 * parts of a picture lie on earlier ones.
 */
export function createEmblem(
    kind: EmblemKind,
    [x, y, z]: readonly [x: number, y: number, z: number],
    size: number,
): Parts {
    if (getModelDetail() === 2) return [];

    return PICTURES[kind]().map((part, index) =>
        part
            .scale(size, size, 1)
            .translate(x, y, z - 0.002 - index * (LAYER / 4)),
    );
}

/** Creates a round board with a picture. */
export function createRoundSign(
    kind: EmblemKind,
    [x, y]: readonly [x: number, y: number],
    radius: number,
    { board, border }: EmblemColors,
): Parts {
    return [
        cylinder(border, radius, 0.04, [x, y, -0.02], 22),
        cylinder(board, radius * 0.87, 0.05, [x, y, -0.022], 22),
        ...createEmblem(kind, [x, y, -0.047], radius * 1.25),
    ];
}

/**
 * Creates a round sign that hangs from a bracket across the wall, for people on
 * the walkway and for a camera beside the building.
 */
export function createBladeSign(
    kind: EmblemKind,
    [x, y]: readonly [x: number, y: number],
    radius: number,
    { board, border }: EmblemColors,
): Parts {
    const z: number = -radius - 0.06;
    const thickness: number = 0.028;
    const turn = (part: BufferGeometry, side: -1 | 1): BufferGeometry =>
        part.rotateY((side * Math.PI) / 2).translate(x, y, z);

    return [
        box(
            DARK,
            [0.016, 0.016, radius * 2 + 0.1],
            [x, y + radius + 0.04, z + 0.02],
        ),
        box(DARK, [0.03, 0.09, 0.016], [x, y + radius + 0.02, -0.008]),
        ...[-1, 1].map((side) =>
            box(
                DARK,
                [0.01, 0.045, 0.01],
                [x, y + radius + 0.018, z + side * radius * 0.5],
            ),
        ),
        turn(cylinder(border, radius, thickness, [0, 0, 0], 20), 1),
        turn(
            cylinder(board, radius * 0.86, thickness + 0.008, [0, 0, 0], 20),
            1,
        ),
        ...([-1, 1] as const).flatMap((side) =>
            createEmblem(
                kind,
                [0, 0, -thickness / 2 - 0.004],
                radius * 1.2,
            ).map((part) => turn(part, side)),
        ),
    ];
}

/** Creates a painted board with a border, raised letters, and a picture. */
export function createNameSign({
    center: [x, y],
    colors: { board, border, letters },
    emblem,
    height = 0.17,
    letterScale = 1.4,
    text,
    width,
}: {
    readonly center: readonly [x: number, y: number];
    readonly colors: SignColors;
    /** Picture at the left end for a reader. */
    readonly emblem?: EmblemKind;
    readonly height?: number;
    /** Size of the letters relative to those of a mall. */
    readonly letterScale?: number;
    readonly text: string;
    readonly width: number;
}): Parts {
    const pictureWidth: number = emblem === undefined ? 0 : height * 0.95;
    const textWidth: number = width - pictureWidth - 0.1;

    return [
        block(border, [width, height, 0.045], [x, y, -0.02]),
        block(board, [width - 0.03, height - 0.03, 0.045], [x, y, -0.029]),
        ...createLettering(
            text,
            [0, 0, 0],
            textWidth / letterScale,
            letters,
        ).map((part) =>
            part
                .scale(letterScale, letterScale, 1)
                .translate(x - pictureWidth / 2, y, -0.0535),
        ),
        ...(emblem === undefined
            ? []
            : createEmblem(
                  emblem,
                  [x + width / 2 - pictureWidth / 2 - 0.035, y, -0.0515],
                  height * 0.72,
              )),
    ];
}
