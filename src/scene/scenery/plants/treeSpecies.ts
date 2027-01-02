import { MathUtils } from 'three';
import type { CrownClump } from '#/scene/scenery/plants/crownShape';
import type {
    ConiferOptions,
    CrownOptions,
} from '#/scene/scenery/plants/plantFoliage';
import { createPlantRandom } from '#/scene/scenery/plants/plantRandom';
import type { TreeBranch, TreeWood } from '#/scene/scenery/plants/plantWood';
import { sceneColors } from '#/shared/theme/colors';

/** Describes the crown and the wood of a deciduous tree. */
export interface TreeShape {
    readonly clumps: readonly CrownClump[];
    readonly crown: Omit<CrownOptions, 'name' | 'tone'>;
    readonly wood: TreeWood;
}

/** Describes a conifer with its visible piece of trunk. */
export interface ConiferShape {
    readonly foliage: Omit<ConiferOptions, 'name' | 'tone'>;
    readonly trunkRadius: number;
}

/** Describes a circle of leaf groups around the trunk. */
type Ring = readonly [
    count: number,
    y: number,
    distance: number,
    radius: number,
];

interface CrownLayout {
    /** Height of a group of leaves, relative to its width. */
    readonly flatness: number;
    readonly name: string;
    readonly rings: readonly Ring[];
}

type DeciduousKind = 'birch-tree' | 'maple-tree' | 'round-tree';

const { barkBirch, barkBrown, barkGray } = sceneColors;

/** Number of branches that reach from the trunk into the crown. */
const BRANCH_COUNT: number = 7;

/** Rounded groups of leaves that almost touch each other. */
const DENSE: Omit<CrownOptions, 'maximumRadius' | 'name' | 'tone'> = {
    coreScale: 0.84,
    isAiry: true,
    tuftCounts: { 0: 96, 1: 44, 2: 9 },
    tuftSizes: { 0: 0.175, 1: 0.22, 2: 0.42 },
};
/** Separate groups of leaves with branches between them. */
const AIRY: typeof DENSE = {
    ...DENSE,
    coreScale: 0.78,
    tuftCounts: { 0: 84, 1: 48, 2: 9 },
};
/** Small tufts that hang from thin twigs. */
const HANGING: typeof DENSE = {
    ...AIRY,
    droop: 0.75,
    tuftCounts: { 0: 72, 1: 44, 2: 8 },
    tuftSizes: { 0: 0.13, 1: 0.165, 2: 0.3 },
};

/**
 * Three shapes of every deciduous tree. The species differ in their outline,
 * in the density of the crown, in the bark, and in the way they branch.
 */
export const TREE_SHAPES: Readonly<
    Record<DeciduousKind, readonly TreeShape[]>
> = {
    // A slender tree with a white trunk and hanging twigs.
    'birch-tree': [
        createTree(
            {
                flatness: 1.25,
                name: 'birch:0',
                rings: [
                    [3, 0.5, 0.13, 0.095],
                    [3, 0.67, 0.13, 0.1],
                    [3, 0.83, 0.1, 0.09],
                    [2, 0.97, 0.05, 0.085],
                    [1, 1.09, 0, 0.07],
                ],
            },
            { ...HANGING, maximumRadius: 0.3 },
            { lean: 0.015, trunkHeight: 0.98, trunkRadius: 0.032 },
        ),
        // Two trunks from one root.
        createTree(
            {
                flatness: 1.2,
                name: 'birch:1',
                rings: [
                    [4, 0.52, 0.17, 0.1],
                    [4, 0.7, 0.16, 0.1],
                    [3, 0.87, 0.11, 0.09],
                    [1, 1, 0.03, 0.085],
                ],
            },
            { ...HANGING, maximumRadius: 0.33 },
            {
                extraBranches: [
                    { end: [-0.13, 0.7, 0.05], forkY: 0.03, radius: 0.026 },
                ],
                lean: 0.03,
                trunkHeight: 0.86,
                trunkRadius: 0.03,
            },
        ),
        createTree(
            {
                flatness: 1.35,
                name: 'birch:2',
                rings: [
                    [4, 0.58, 0.14, 0.095],
                    [3, 0.78, 0.13, 0.095],
                    [3, 0.95, 0.07, 0.085],
                    [1, 1.08, 0.02, 0.075],
                ],
            },
            { ...HANGING, maximumRadius: 0.3 },
            { lean: 0.045, trunkHeight: 0.98, trunkRadius: 0.033 },
        ),
    ],
    // A short trunk forks low into a broad dome.
    'maple-tree': [
        createTree(
            {
                flatness: 0.82,
                name: 'maple:0',
                rings: [
                    [1, 0.68, 0.02, 0.16],
                    [6, 0.56, 0.255, 0.115],
                    [5, 0.73, 0.215, 0.115],
                    [2, 0.89, 0.115, 0.11],
                    [1, 0.99, 0.01, 0.1],
                ],
            },
            { ...DENSE, maximumRadius: 0.38 },
            {
                lean: 0.012,
                rootSpread: 0.6,
                trunkHeight: 0.5,
                trunkRadius: 0.05,
            },
        ),
        // Flat layers on long side branches.
        createTree(
            {
                flatness: 0.62,
                name: 'maple:1',
                rings: [
                    [5, 0.52, 0.26, 0.115],
                    [5, 0.69, 0.225, 0.115],
                    [3, 0.83, 0.13, 0.115],
                    [1, 0.94, 0, 0.115],
                ],
            },
            { ...AIRY, maximumRadius: 0.38 },
            {
                lean: 0.025,
                rootSpread: 0.6,
                trunkHeight: 0.72,
                trunkRadius: 0.047,
            },
        ),
        createTree(
            {
                flatness: 0.95,
                name: 'maple:2',
                rings: [
                    [1, 0.7, 0, 0.17],
                    [6, 0.58, 0.235, 0.115],
                    [4, 0.76, 0.2, 0.12],
                    [3, 0.92, 0.1, 0.11],
                    [1, 1.02, 0.03, 0.09],
                ],
            },
            { ...DENSE, maximumRadius: 0.38 },
            {
                lean: 0.03,
                rootSpread: 0.6,
                trunkHeight: 0.52,
                trunkRadius: 0.05,
            },
        ),
    ],
    'round-tree': [
        // A linden with a high full crown.
        createTree(
            {
                flatness: 0.86,
                name: 'round:0',
                rings: [
                    [1, 0.72, 0.02, 0.17],
                    [6, 0.61, 0.245, 0.115],
                    [5, 0.78, 0.215, 0.115],
                    [2, 0.95, 0.11, 0.115],
                    [1, 1.05, 0.01, 0.1],
                ],
            },
            { ...DENSE, maximumRadius: 0.375 },
            { lean: 0.014, trunkHeight: 0.6, trunkRadius: 0.044 },
        ),
        // A hornbeam with a narrow oval crown.
        createTree(
            {
                flatness: 1.15,
                name: 'round:1',
                rings: [
                    [1, 0.76, 0, 0.15],
                    [5, 0.57, 0.165, 0.1],
                    [5, 0.74, 0.175, 0.105],
                    [3, 0.91, 0.125, 0.1],
                    [1, 1.06, 0, 0.1],
                ],
            },
            { ...DENSE, maximumRadius: 0.33 },
            { lean: 0.01, trunkHeight: 0.62, trunkRadius: 0.04 },
        ),
        // An old oak with separate layers on strong branches.
        createTree(
            {
                flatness: 0.64,
                name: 'round:2',
                rings: [
                    [5, 0.55, 0.25, 0.12],
                    [4, 0.71, 0.215, 0.12],
                    [3, 0.85, 0.12, 0.12],
                    [1, 0.95, 0.01, 0.12],
                ],
            },
            { ...AIRY, maximumRadius: 0.375 },
            {
                lean: 0.022,
                rootSpread: 0.7,
                trunkHeight: 0.72,
                trunkRadius: 0.048,
            },
        ),
    ],
};

/** A spruce, a slender fir, and an open pine with a visible trunk. */
export const CONIFER_SHAPES: readonly ConiferShape[] = [
    {
        foliage: {
            bottom: 0.13,
            boughCounts: { 0: 13, 1: 8, 2: 6 },
            boughSlope: -0.28,
            radius: 0.35,
            tierCounts: { 0: 11, 1: 6, 2: 4 },
            top: 1.16,
        },
        trunkRadius: 0.038,
    },
    {
        foliage: {
            bottom: 0.1,
            boughCounts: { 0: 11, 1: 7, 2: 5 },
            boughSlope: -0.1,
            radius: 0.27,
            tierCounts: { 0: 13, 1: 7, 2: 4 },
            top: 1.24,
        },
        trunkRadius: 0.034,
    },
    {
        foliage: {
            bottom: 0.3,
            boughCounts: { 0: 11, 1: 8, 2: 6 },
            boughSlope: 0.12,
            radius: 0.32,
            tierCounts: { 0: 8, 1: 5, 2: 3 },
            top: 1.12,
        },
        trunkRadius: 0.042,
    },
];

/** A young tree that fits on a parking island. */
export const YOUNG_TREE_SHAPE: TreeShape = createTree(
    {
        flatness: 1.2,
        name: 'young-tree',
        rings: [
            [1, 0.72, 0, 0.13],
            [5, 0.6, 0.095, 0.08],
            [4, 0.78, 0.09, 0.08],
            [1, 0.94, 0.01, 0.08],
        ],
    },
    {
        ...DENSE,
        maximumRadius: 0.205,
        tuftCounts: { 0: 48, 1: 28, 2: 6 },
        tuftSizes: { 0: 0.12, 1: 0.15, 2: 0.26 },
    },
    { lean: 0.008, trunkHeight: 0.6, trunkRadius: 0.026 },
);

function createTree(
    layout: CrownLayout,
    crown: TreeShape['crown'],
    {
        extraBranches = [],
        rootSpread = 0.5,
        ...wood
    }: Pick<TreeWood, 'lean' | 'trunkHeight' | 'trunkRadius'> & {
        readonly extraBranches?: readonly TreeBranch[];
        readonly rootSpread?: number;
    },
): TreeShape {
    const clumps = createClumps(layout);
    const isBirch: boolean = layout.name.startsWith('birch');

    return {
        clumps,
        crown,
        wood: {
            ...wood,
            bark: isBirch ? 'birch-bark' : 'bark',
            branches: [
                ...extraBranches,
                ...createBranches(clumps, wood.trunkHeight, wood.trunkRadius),
            ],
            color: isBirch
                ? barkBirch
                : layout.name.startsWith('maple')
                  ? barkGray
                  : barkBrown,
            rootSpread,
        },
    };
}

/** Places groups of leaves with slightly uneven angles and sizes. */
function createClumps({
    flatness,
    name,
    rings,
}: CrownLayout): readonly CrownClump[] {
    const random = createPlantRandom(name);

    return rings.flatMap(([count, y, distance, radius], ring) => {
        const turn: number = ring * 0.4 + random();

        return Array.from({ length: count }, (_, index): CrownClump => {
            const angle: number =
                ((index + turn + (random() - 0.5) * 0.55) / count) *
                2 *
                Math.PI;
            const reach: number = distance * (0.86 + random() * 0.22);
            const size: number = radius * (0.86 + random() * 0.24);

            return {
                center: [
                    Math.cos(angle) * reach,
                    y + (random() - 0.5) * 0.1,
                    Math.sin(angle) * reach,
                ],
                radii: [size, size * flatness, size],
            };
        });
    });
}

/** Leads a branch to each of the lowest outer groups of leaves. */
function createBranches(
    clumps: readonly CrownClump[],
    trunkHeight: number,
    trunkRadius: number,
): readonly TreeBranch[] {
    return clumps
        .filter(({ center }) => Math.hypot(center[0], center[2]) > 0.07)
        .sort((first, second) => first.center[1] - second.center[1])
        .slice(0, BRANCH_COUNT)
        .map(({ center: [x, y, z] }, index) => ({
            end: [x * 0.88, y - 0.02, z * 0.88],
            forkY: MathUtils.clamp(
                y - Math.hypot(x, z) * 1.05,
                trunkHeight * 0.36,
                trunkHeight * 0.9,
            ),
            radius: trunkRadius * (0.62 - index * 0.03),
        }));
}
