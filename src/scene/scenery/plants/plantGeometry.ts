import type { BufferGeometry } from 'three';
import type { Vector } from '#/scene/models/modelParts';
import {
    createConifer,
    createCrown,
    createHedgeFoliage,
} from '#/scene/scenery/plants/plantFoliage';
import { createTreeWood } from '#/scene/scenery/plants/plantWood';
import {
    CONIFER_SHAPES,
    TREE_SHAPES,
    YOUNG_TREE_SHAPE,
    type TreeShape,
} from '#/scene/scenery/plants/treeSpecies';
import type { PlantKind } from '#/scene/scenery/plants/plantLook';
import { HEDGE_SEGMENT_LENGTH } from '#/scenery/scenery';
import type { SiteArea } from '#/scenery/siteArea';
import { sceneColors } from '#/shared/theme/colors';

type Parts = readonly BufferGeometry[];

/** Leaves of a single plant get their tone from its instance. */
const NEUTRAL: string = '#ffffff';
const HEDGE_HEIGHT: number = 0.2;
const {
    barkBrown,
    leafAutumnGold,
    leafAutumnRust,
    leafHedge,
    leafLinden,
    leafShrub,
} = sceneColors;

/** Creates the parts of a plant that stands on the map as one object. */
export const PLANT_BUILDERS: Readonly<
    Record<PlantKind, (variant: number) => Parts>
> = {
    'birch-tree': (variant) =>
        createTreeParts(TREE_SHAPES['birch-tree'][variant], `birch:${variant}`),
    hedge: createHedgeSegment,
    'maple-tree': (variant) =>
        createTreeParts(TREE_SHAPES['maple-tree'][variant], `maple:${variant}`),
    'pine-tree': createPineTree,
    'round-tree': (variant) =>
        createTreeParts(TREE_SHAPES['round-tree'][variant], `round:${variant}`),
    shrub: createShrub,
};

function createTreeParts(
    { clumps, crown, wood }: TreeShape,
    name: string,
    tone: string = NEUTRAL,
): Parts {
    return [
        ...createTreeWood(wood),
        ...createCrown(clumps, { ...crown, name, tone }),
    ];
}

function createPineTree(variant: number): Parts {
    const { foliage, trunkRadius } = CONIFER_SHAPES[variant];

    return [
        ...createTreeWood({
            bark: 'bark',
            branches: [],
            color: barkBrown,
            lean: 0.004,
            rootSpread: 0.6,
            trunkHeight: foliage.bottom + 0.3,
            trunkRadius,
        }),
        ...createConifer({
            ...foliage,
            name: `pine:${variant}`,
            tone: NEUTRAL,
        }),
    ];
}

/** Creates a group of low shrubs, spreading or upright. */
function createShrub(variant: number): Parts {
    return createCrown(
        variant === 0
            ? [
                  { center: [-0.06, 0.11, 0.01], radii: [0.11, 0.1, 0.1] },
                  { center: [0.09, 0.09, -0.04], radii: [0.09, 0.08, 0.08] },
                  { center: [0.04, 0.08, 0.07], radii: [0.08, 0.07, 0.07] },
              ]
            : [
                  { center: [0, 0.125, 0], radii: [0.11, 0.115, 0.11] },
                  { center: [-0.08, 0.09, -0.05], radii: [0.08, 0.09, 0.08] },
                  { center: [0.08, 0.08, 0.05], radii: [0.08, 0.08, 0.08] },
              ],
        {
            cardCounts: { 0: 90, 1: 28, 2: 5 },
            cardSizes: { 0: 0.115, 1: 0.17, 2: 0.22 },
            coreScale: 0.84,
            maximumRadius: 0.2,
            name: `shrub:${variant}`,
            picture: 'fine',
            tone: NEUTRAL,
        },
    );
}

/** Creates a round clipped bush; the size changes along a row. */
export function createBush(
    x: number,
    z: number,
    index: number,
    tone: string = leafShrub,
): Parts {
    const size: number = [1, 0.84, 1.1, 0.92][index % 4];

    return createCrown(
        [
            {
                center: [0, 0.13, 0],
                radii: [0.125 * size, 0.115 * size, 0.115 * size],
            },
            {
                center: [0.02, 0.13 + 0.06 * size, -0.02],
                radii: [0.09 * size, 0.08 * size, 0.08 * size],
            },
        ],
        {
            cardCounts: { 0: 48, 1: 14, 2: 3 },
            cardSizes: { 0: 0.1, 1: 0.15, 2: 0.2 },
            coreScale: 0.86,
            maximumRadius: 0.17,
            name: `bush:${index}`,
            picture: 'fine',
            tone,
        },
    ).map((part) => part.translate(x, 0, z));
}

/** Creates the leaves of a small plant in a pot or a narrow bed. */
export function createPottedPlant(
    center: Vector,
    size: Vector,
    tone: string = leafShrub,
): Parts {
    const [width, height, depth] = size;
    // A tall plant needs more leaves.
    const count: number = Math.round(20 * Math.max(height / width, 1));

    return createCrown(
        [
            {
                center: [0, center[1], 0],
                radii: [width * 0.44, height * 0.46, depth * 0.44],
            },
        ],
        {
            cardCounts: { 0: count, 1: Math.ceil(count / 3), 2: 4 },
            cardSizes: {
                0: width * 0.5,
                1: width * 0.8,
                2: width,
            },
            coreScale: 0.84,
            maximumRadius: Math.max(width, depth) * 0.56,
            name: 'potted-plant',
            picture: 'fine',
            tone,
        },
    ).map((part) => part.translate(center[0], 0, center[2]));
}

/** Creates a small tree that fits on a parking island. */
export function createTree(
    x: number,
    z: number,
    variant: 0 | 1 | 2,
    scale: number = 1,
): Parts {
    return createTreeParts(
        YOUNG_TREE_SHAPE,
        `young-tree:${variant}`,
        [leafLinden, leafAutumnRust, leafAutumnGold][variant],
    ).map((part) => part.scale(scale, scale, scale).translate(x, 0, z));
}

/** Creates a clipped hedge along the longer side of an area. */
export function createHedge(
    { back, front, left, right }: SiteArea,
    tone: string = leafHedge,
): Parts {
    const isAlongX: boolean = right - left >= back - front;
    const x: number = (left + right) / 2;
    const z: number = (front + back) / 2;

    return createHedgeFoliage({
        height: HEDGE_HEIGHT,
        length: isAlongX ? right - left : back - front,
        thickness: isAlongX ? back - front : right - left,
        tone,
    }).map((part) =>
        (isAlongX ? part : part.rotateY(Math.PI / 2)).translate(x, 0, z),
    );
}

/** Creates a piece of hedge that the town puts between neighbours. */
function createHedgeSegment(variant: number): Parts {
    const half: number = HEDGE_SEGMENT_LENGTH / 2;
    const thickness: number = variant === 0 ? 0.17 : 0.2;

    return createHedge(
        {
            back: thickness / 2,
            front: -thickness / 2,
            left: -half,
            right: half,
        },
        NEUTRAL,
    );
}
