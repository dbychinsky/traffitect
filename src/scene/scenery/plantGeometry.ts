import {
    ConeGeometry,
    CylinderGeometry,
    MathUtils,
    Quaternion,
    Vector3,
    type BufferGeometry,
} from 'three';
import {
    assembleModel,
    block,
    box,
    getModelDetail,
    paint,
    type Vector,
} from '#/scene/models/modelParts';
import {
    createLeafCrown,
    createLeafDirection,
    createLeafRandom,
    createLeaves,
    shadeCore,
    type Leaf,
    type LeafColors,
} from '#/scene/scenery/leafGeometry';
import { HEDGE_SEGMENT_LENGTH } from '#/scenery/scenery';
import type { SiteArea } from '#/scenery/siteArea';
import { sceneColors } from '#/shared/theme/colors';

type Parts = readonly BufferGeometry[];

const {
    foliageBirchBark,
    foliageBirchMark,
    foliageDark,
    foliageLight,
    foliageMapleGold,
    foliageMapleOrange,
    foliageMapleRed,
    foliageTrunk,
    sceneryCropGreen,
    sceneryHedge,
    sceneryPine,
    sceneryPineDark,
    sceneryPineLight,
} = sceneColors;

/** Creates a deciduous tree with a full crown on a forked trunk. */
export function createRoundTree(variant: number): BufferGeometry {
    const colors: LeafColors = [
        { dark: foliageDark, light: foliageLight },
        { dark: foliageLight, light: sceneryCropGreen },
        { dark: sceneryPineLight, light: foliageLight },
    ][variant];

    return assembleModel([
        ...createTrunk(foliageTrunk, 0.046, 0.5, [
            [-0.15, 0.62, 0.08],
            [0.15, 0.66, -0.03],
            [0.02, 0.66, -0.16],
        ]),
        ...createLeafCrown(
            [
                { center: [0, 0.6, 0], size: [0.62, 0.5, 0.6] },
                { center: [0.06, 0.82, -0.03], size: [0.44, 0.4, 0.42] },
                { center: [-0.18, 0.69, 0.12], size: [0.34, 0.32, 0.34] },
                { center: [0.18, 0.62, 0.14], size: [0.32, 0.3, 0.32] },
            ],
            {
                colors,
                leafSize: 0.125,
                maximumRadius: 0.375,
                name: 'round-tree',
            },
        ),
        ...createGrass('round-tree', 0.07),
    ]);
}

/** Creates a slender birch with hanging leaves and a pale trunk. */
export function createBirchTree(variant: number): BufferGeometry {
    const colors: LeafColors = [
        { dark: foliageLight, light: sceneryCropGreen },
        { dark: foliageDark, light: foliageLight },
        {
            accent: foliageMapleGold,
            dark: foliageMapleGold,
            light: sceneryCropGreen,
        },
    ][variant];

    return assembleModel([
        ...createTrunk(foliageBirchBark, 0.034, 0.62, [
            [-0.1, 0.62, 0.06],
            [0.1, 0.72, -0.04],
        ]),
        ...createBirchMarks(),
        ...createLeafCrown(
            [
                { center: [0, 0.68, 0], size: [0.42, 0.5, 0.4] },
                { center: [0.03, 0.97, -0.02], size: [0.3, 0.44, 0.29] },
                { center: [-0.11, 0.55, 0.08], size: [0.25, 0.28, 0.25] },
                { center: [0.11, 0.6, -0.08], size: [0.24, 0.3, 0.24] },
            ],
            { colors, droop: 0.8, leafSize: 0.1, name: 'birch-tree' },
        ),
        ...createGrass('birch-tree', 0.055),
    ]);
}

/** Creates a maple with a broad crown in autumn colours and fallen leaves. */
export function createMapleTree(variant: number): BufferGeometry {
    const colors: LeafColors = [
        {
            accent: foliageMapleRed,
            dark: foliageMapleOrange,
            light: foliageMapleGold,
        },
        {
            accent: foliageMapleGold,
            dark: foliageMapleRed,
            light: foliageMapleOrange,
        },
        {
            accent: foliageMapleOrange,
            dark: foliageMapleGold,
            light: sceneryCropGreen,
        },
    ][variant];

    return assembleModel([
        ...createTrunk(foliageTrunk, 0.052, 0.42, [
            [-0.2, 0.56, 0.1],
            [0.2, 0.56, 0.06],
            [0.02, 0.58, -0.2],
        ]),
        ...createLeafCrown(
            [
                { center: [0, 0.56, 0], size: [0.64, 0.38, 0.62] },
                { center: [0.02, 0.76, -0.01], size: [0.5, 0.36, 0.48] },
                { center: [-0.17, 0.55, 0.12], size: [0.38, 0.34, 0.36] },
                { center: [0.18, 0.55, 0.09], size: [0.36, 0.33, 0.36] },
                { center: [0.03, 0.57, -0.19], size: [0.36, 0.33, 0.34] },
            ],
            { colors, leafSize: 0.13, maximumRadius: 0.38, name: 'maple-tree' },
        ),
        ...createFallenLeaves(colors),
    ]);
}

/** Creates a conifer with tiers of hanging boughs. */
export function createPineTree(variant: number): BufferGeometry {
    const colors: LeafColors = [
        { dark: sceneryPineDark, light: sceneryPineLight },
        { dark: sceneryPine, light: foliageLight },
        { dark: sceneryPineDark, light: sceneryPine },
    ][variant];
    const getLight = (y: number): number => 0.15 + 0.6 * (y / 1.16);
    if (getModelDetail() === 2) {
        return assembleModel([
            shadeCore(
                createCone(colors.dark, 0.29, 0.08, 1.08),
                colors,
                getLight,
            ),
        ]);
    }
    if (getModelDetail() === 1) {
        return assembleModel([
            createLimb(foliageTrunk, [0, 0, 0], [0, 0.24, 0], 0.045, 0.045),
            ...(
                [
                    [0.31, 0.14, 0.5],
                    [0.25, 0.42, 0.44],
                    [0.17, 0.7, 0.45],
                ] as const
            ).map(([radius, bottom, height]) =>
                shadeCore(
                    createCone(colors.dark, radius, bottom, height),
                    colors,
                    getLight,
                ),
            ),
        ]);
    }

    return assembleModel([
        ...createTrunk(foliageTrunk, 0.042, 0.24, []),
        shadeCore(
            createCone(colors.dark, 0.19, 0.17, 0.94),
            colors,
            () => -0.3,
        ),
        createLeaves(createBoughs(), colors, 'pine-tree'),
    ]);
}

/** Returns boughs in tiers, each with a middle and two side branches. */
function createBoughs(): readonly Leaf[] {
    const random = createLeafRandom('pine-tree');
    const tierCount: number = 9;

    return Array.from({ length: tierCount }, (_, tier) => tier).flatMap(
        (tier) => {
            const share: number = tier / (tierCount - 1);
            const radius: number = 0.34 - 0.28 * share;
            const count: number = Math.round(11 - 5 * share);
            const y: number = 0.33 + 0.76 * share;

            return Array.from({ length: count }, (_, index) => {
                const angle: number =
                    ((index + (tier % 2) / 2 + (random() - 0.5) * 0.35) /
                        count) *
                    2 *
                    Math.PI;
                const length: number = radius * (0.86 + random() * 0.2);
                const outward = new Vector3(
                    Math.cos(angle),
                    0,
                    Math.sin(angle),
                );
                const direction = outward
                    .clone()
                    .setY(-0.5 - 0.35 * share)
                    .normalize();
                const normal = outward.clone().setY(1.1).normalize();
                const stem = new Vector3(0, y + random() * 0.02, 0);
                const light: number = 0.2 + 0.45 * share + random() * 0.35;

                return [
                    {
                        direction,
                        light,
                        normal,
                        size: length,
                        stem,
                        width: 0.5,
                    },
                    // The tips of the side branches make the edge ragged.
                    ...[-1, 1].map((side) => ({
                        direction: direction
                            .clone()
                            .applyAxisAngle(normal, side * 0.42),
                        light: light - 0.15,
                        normal,
                        size: length * 0.58,
                        stem: stem
                            .clone()
                            .addScaledVector(direction, length * 0.34),
                        width: 0.5,
                    })),
                ];
            }).flat();
        },
    );
}

/** Creates a group of low shrubs. */
export function createShrub(variant: number): BufferGeometry {
    const colors: LeafColors =
        variant === 0
            ? { dark: foliageDark, light: foliageLight }
            : { dark: foliageLight, light: sceneryCropGreen };

    return assembleModel(
        createLeafCrown(
            [
                { center: [-0.05, 0.12, 0.01], size: [0.29, 0.26, 0.27] },
                { center: [0.1, 0.09, -0.03], size: [0.22, 0.2, 0.22] },
                { center: [0.05, 0.08, 0.07], size: [0.2, 0.17, 0.15] },
            ],
            { colors, leafSize: 0.09, maximumRadius: 0.212, name: 'shrub' },
        ),
    );
}

/** Creates a round bush; the size changes along a row. */
export function createBush(
    x: number,
    z: number,
    index: number,
    color: string = foliageDark,
): Parts {
    const size: number = [1, 0.84, 1.1, 0.92][index % 4];

    return createLeafCrown(
        [
            {
                center: [0, 0.15, 0],
                size: [0.28 * size, 0.25 * size, 0.23 * size],
            },
            {
                center: [0.03, 0.15 + 0.07 * size, -0.03],
                size: [0.18 * size, 0.15 * size, 0.15 * size],
            },
        ],
        {
            colors: {
                dark: color,
                light: color === foliageLight ? sceneryCropGreen : foliageLight,
            },
            leafSize: 0.11,
            maximumRadius: 0.18,
            name: `bush:${index}`,
        },
    ).map((part) => part.translate(x, 0, z));
}

/** Creates the leaves of a small plant in a pot or a narrow bed. */
export function createPottedPlant(
    center: Vector,
    size: Vector,
    color: string = foliageDark,
): Parts {
    return createLeafCrown([{ center, size }], {
        colors: { dark: color, light: foliageLight },
        leafSize: 0.08,
        name: 'potted-plant',
    });
}

/** Creates a small tree that fits on a parking island. */
export function createTree(
    x: number,
    z: number,
    variant: 0 | 1 | 2,
    scale: number = 1,
): Parts {
    const colors: LeafColors = [
        { dark: foliageDark, light: foliageLight },
        {
            accent: foliageMapleRed,
            dark: foliageMapleOrange,
            light: foliageMapleGold,
        },
        {
            accent: foliageMapleOrange,
            dark: foliageMapleGold,
            light: sceneryCropGreen,
        },
    ][variant];

    return [
        createLimb(foliageTrunk, [0, 0.06, 0], [0, 0.6, 0], 0.03, 0.018),
        ...createLeafCrown(
            [
                { center: [0, 0.66, 0], size: [0.42, 0.42, 0.42] },
                { center: [0.04, 0.86, -0.03], size: [0.3, 0.32, 0.3] },
                { center: [-0.07, 0.72, 0.07], size: [0.26, 0.26, 0.26] },
            ],
            {
                colors,
                leafSize: 0.12,
                maximumRadius: 0.205,
                name: `small-tree:${variant}`,
            },
        ),
    ].map((part) => part.scale(scale, scale, scale).translate(x, 0, z));
}

/** Length of one clipped piece of a hedge. */
const HEDGE_PIECE: number = 0.34;
const HEDGE_HEIGHT: number = 0.2;
const HEDGE_LEAF_SIZE: number = 0.085;
/** Distance between leaves on the surface of a hedge. */
const HEDGE_LEAF_STEP: number = 0.06;
const HEDGE_COLORS: LeafColors = { dark: sceneryHedge, light: foliageLight };

/** Creates a clipped hedge along the longer side of an area. */
export function createHedge({ back, front, left, right }: SiteArea): Parts {
    const isAlongX: boolean = right - left >= back - front;
    const length: number = isAlongX ? right - left : back - front;
    const thickness: number = isAlongX ? back - front : right - left;
    const x: number = (left + right) / 2;
    const z: number = (front + back) / 2;
    const toSite = (part: BufferGeometry): BufferGeometry =>
        (isAlongX ? part : part.rotateY(Math.PI / 2)).translate(x, 0, z);
    const getLight = (y: number): number => y / HEDGE_HEIGHT - 0.55;
    if (getModelDetail() > 0) {
        // One piece shows a distant hedge.
        const count: number =
            getModelDetail() > 1
                ? 1
                : Math.max(1, Math.round(length / HEDGE_PIECE));
        const piece: number = length / count;

        return Array.from({ length: count }, (_, index) => {
            // Uneven tops look clipped by hand.
            const height: number = HEDGE_HEIGHT + (index % 3) * 0.012;

            return toSite(
                shadeCore(
                    block(
                        sceneryHedge,
                        [piece, height, thickness],
                        [(index + 0.5) * piece - length / 2, height / 2, 0],
                    ),
                    HEDGE_COLORS,
                    getLight,
                ),
            );
        });
    }

    return [
        shadeCore(
            // The leaves cover the sharp edges.
            box(
                sceneryHedge,
                [length - 0.036, HEDGE_HEIGHT - 0.02, thickness - 0.04],
                [0, HEDGE_HEIGHT / 2 - 0.01, 0],
            ),
            HEDGE_COLORS,
            getLight,
            0.8,
        ),
        shearLeaves(
            createLeaves(
                createHedgeLeaves(length, thickness, getLight),
                HEDGE_COLORS,
                'hedge',
            ),
            length / 2,
            thickness / 2,
        ),
    ].map(toSite);
}

/** Returns leaves on the top and the sides, which shears have cut evenly. */
function createHedgeLeaves(
    length: number,
    thickness: number,
    getLight: (y: number) => number,
): readonly Leaf[] {
    const random = createLeafRandom(`hedge:${length.toFixed(2)}`);
    const halfThickness: number = thickness / 2 - 0.016;
    const columns: number = Math.round(length / HEDGE_LEAF_STEP);
    const sideRows: readonly number[] = [0.06, 0.115, 0.17];
    const create = (point: Vector3, normal: Vector3): Leaf => {
        const size: number = HEDGE_LEAF_SIZE * (0.8 + random() * 0.4);
        const direction = createLeafDirection(
            normal,
            // A leaf on the top can point anywhere.
            (random() - 0.5) * (normal.y > 0 ? 2 * Math.PI : 2.4),
            0,
            // Cut leaves lie close to the surface.
            0.12,
        );

        return {
            direction,
            light: getLight(point.y) + random() * 0.6,
            normal,
            size,
            stem: point,
        };
    };

    return [
        ...Array.from({ length: columns }, (_, column) => column).flatMap(
            (column) => {
                const getX = (row: number): number =>
                    ((column + ((row % 2) + random()) / 2) / columns - 0.5) *
                    (length - 0.03);

                return [
                    ...[-0.75, 0, 0.75].map((side, row) =>
                        create(
                            new Vector3(
                                getX(row),
                                HEDGE_HEIGHT - random() * 0.01,
                                side * halfThickness,
                            ),
                            new Vector3(0, 1, 0),
                        ),
                    ),
                    ...[-1, 1].flatMap((side) =>
                        sideRows.map((y, row) =>
                            create(
                                new Vector3(
                                    getX(row),
                                    y + random() * 0.03,
                                    side * halfThickness,
                                ),
                                new Vector3(0, 0, side),
                            ),
                        ),
                    ),
                ];
            },
        ),
        ...[-1, 1].flatMap((end) =>
            sideRows.flatMap((y) =>
                [-0.5, 0.5].map((side) =>
                    create(
                        new Vector3(
                            end * (length / 2 - 0.014),
                            y + random() * 0.03,
                            side * halfThickness,
                        ),
                        new Vector3(end, 0, 0),
                    ),
                ),
            ),
        ),
    ];
}

/** Cuts leaves at the edges, so a hedge has straight sides and a fixed size. */
function shearLeaves(
    geometry: BufferGeometry,
    halfLength: number,
    halfThickness: number,
): BufferGeometry {
    const positions = geometry.getAttribute('position');
    for (let index: number = 0; index < positions.count; index += 1) {
        positions.setX(
            index,
            MathUtils.clamp(positions.getX(index), -halfLength, halfLength),
        );
        positions.setZ(
            index,
            MathUtils.clamp(
                positions.getZ(index),
                -halfThickness,
                halfThickness,
            ),
        );
    }

    return geometry;
}

/** Creates a piece of hedge that the town puts between neighbours. */
export function createHedgeSegment(variant: number): BufferGeometry {
    const half: number = HEDGE_SEGMENT_LENGTH / 2;
    const thickness: number = variant === 0 ? 0.17 : 0.2;

    return assembleModel(
        createHedge({
            back: thickness / 2,
            front: -thickness / 2,
            left: -half,
            right: half,
        }),
    );
}

/** Creates a trunk with wide roots and branches that reach into the crown. */
function createTrunk(
    color: string,
    radius: number,
    height: number,
    branchEnds: readonly Vector[],
): Parts {
    if (getModelDetail() > 0) {
        return [createLimb(color, [0, 0, 0], [0, height, 0], radius, radius)];
    }
    const rootHeight: number = 0.07;
    const fork: number = height * 0.72;

    return [
        createLimb(color, [0, 0, 0], [0, rootHeight, 0], radius * 1.55, radius),
        createLimb(
            color,
            [0, rootHeight, 0],
            [0, height, 0],
            radius,
            radius * 0.62,
        ),
        ...branchEnds.map((end) =>
            createLimb(color, [0, fork, 0], end, radius * 0.5, radius * 0.25),
        ),
    ];
}

/** Creates a tapering piece of wood without its hidden ends. */
function createLimb(
    color: string,
    from: Vector,
    to: Vector,
    radius: number,
    endRadius: number,
): BufferGeometry {
    const start = new Vector3(...from);
    const course = new Vector3(...to).sub(start);

    return paint(
        new CylinderGeometry(
            endRadius,
            radius,
            course.length(),
            getModelDetail() > 0 ? 4 : 7,
            1,
            true,
        )
            .translate(0, course.length() / 2, 0)
            .applyQuaternion(
                new Quaternion().setFromUnitVectors(
                    new Vector3(0, 1, 0),
                    course.normalize(),
                ),
            )
            .translate(...from),
        color,
    );
}

/** Creates a pointed layer of a conifer. */
function createCone(
    color: string,
    radius: number,
    bottom: number,
    height: number,
): BufferGeometry {
    return paint(
        new ConeGeometry(radius, height, 6).translate(
            0,
            bottom + height / 2,
            0,
        ),
        color,
    );
}

/** Creates dark patches that reach around a part of the trunk. */
function createBirchMarks(): Parts {
    if (getModelDetail() > 0) return [];
    const random = createLeafRandom('birch-marks');

    return [0.09, 0.14, 0.2, 0.25, 0.31, 0.37, 0.42].map((y, index) =>
        paint(
            new CylinderGeometry(
                0.0345,
                0.0345,
                0.012 + random() * 0.014,
                4,
                1,
                true,
                index * 2.4,
                1.3 + random() * 1.6,
            ).translate(0, y, 0),
            foliageBirchMark,
        ),
    );
}

/** Creates blades of grass that the mower left around a trunk. */
function createGrass(name: string, radius: number): Parts {
    if (getModelDetail() > 0) return [];
    const random = createLeafRandom(`${name}:grass`);
    const count: number = 11;

    return [
        createLeaves(
            Array.from({ length: count }, (_, index): Leaf => {
                const angle: number =
                    ((index + random() * 0.6) / count) * 2 * Math.PI;
                const outward = new Vector3(
                    Math.cos(angle),
                    0,
                    Math.sin(angle),
                );

                return {
                    direction: outward
                        .clone()
                        .setY(1 + random())
                        .normalize(),
                    light: 0.4 + random() * 0.6,
                    normal: outward.clone().setY(0.6).normalize(),
                    size: 0.07 + random() * 0.05,
                    stem: outward.clone().multiplyScalar(radius),
                    width: 0.3,
                };
            }),
            { dark: foliageDark, light: foliageLight },
            name,
        ),
    ];
}

/** Creates single leaves that lie on the ground below a crown. */
function createFallenLeaves(colors: LeafColors): Parts {
    if (getModelDetail() > 0) return [];
    const random = createLeafRandom('fallen-leaves');

    return [
        createLeaves(
            Array.from({ length: 22 }, (): Leaf => {
                const angle: number = random() * 2 * Math.PI;
                const turn: number = random() * 2 * Math.PI;
                const distance: number = 0.09 + Math.sqrt(random()) * 0.24;

                return {
                    direction: new Vector3(
                        Math.cos(turn),
                        0.12,
                        Math.sin(turn),
                    ).normalize(),
                    light: random(),
                    normal: new Vector3(0, 1, 0),
                    size: 0.04 + random() * 0.03,
                    stem: new Vector3(
                        Math.cos(angle) * distance,
                        0.014,
                        Math.sin(angle) * distance,
                    ),
                };
            }),
            colors,
            'fallen-leaves',
        ),
    ];
}
