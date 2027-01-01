import {
    BufferGeometry,
    Color,
    ConeGeometry,
    Float32BufferAttribute,
    MathUtils,
    Vector3,
} from 'three';
import type { DetailLevel } from '#/scene/lod/detailLevels';
import { getModelDetail } from '#/scene/models/modelParts';
import { LEAF_PART, LEAF_SHADOW_PART } from '#/scene/models/plantParts';
import {
    createCrownShape,
    createCrownSurface,
    findCrownSurface,
    type CrownClump,
    type CrownShape,
} from '#/scene/scenery/plants/crownShape';
import { createPlantRandom } from '#/scene/scenery/plants/plantRandom';
import {
    getPlantUv,
    type PlantPicture,
} from '#/scene/scenery/plants/plantTexture';

type Parts = readonly BufferGeometry[];
type ByDetail<Value> = Readonly<Record<DetailLevel, Value>>;

/** Describes the leaves of a tree or a shrub. */
export interface CrownOptions {
    /** Share of the tufts that bloom, and the colour of the blossoms. */
    readonly blossom?: { readonly share: number; readonly tone: string };
    /** Size of the closed core below the tufts, relative to the crown. */
    readonly coreScale: number;
    /** How much the leaves hang down, from zero to one. */
    readonly droop?: number;
    /** Keeps gaps between the groups of leaves, so the branches show. */
    readonly isAiry?: boolean;
    /** Distance from the vertical axis that no leaf crosses. */
    readonly maximumRadius: number;
    /** Separates the random shapes of different plants. */
    readonly name: string;
    readonly tone: string;
    /** Number of tufts on the whole crown at each level. */
    readonly tuftCounts: ByDetail<number>;
    readonly tuftSizes: ByDetail<number>;
}

/** Describes a conifer with boughs in tiers. */
export interface ConiferOptions {
    readonly bottom: number;
    readonly boughCounts: ByDetail<number>;
    /** Change of height along a bough, relative to its length. */
    readonly boughSlope: number;
    readonly name: string;
    readonly radius: number;
    readonly tierCounts: ByDetail<number>;
    readonly tone: string;
    readonly top: number;
}

/** Describes a clipped hedge along the x axis with its middle at the origin. */
export interface HedgeOptions {
    readonly height: number;
    readonly length: number;
    readonly thickness: number;
    readonly tone: string;
}

/** Tells how much light a place of a plant gets. */
interface LeafLight {
    readonly hue: number;
    readonly normal: Vector3;
    readonly openness: number;
    /** Height in the plant, from zero to one. */
    readonly share: number;
}

/** Describes a domed mass of leaves that lies on the crown. */
interface Tuft {
    readonly center: Vector3;
    readonly facing: Vector3;
    readonly hue: number;
    readonly isBlossom: boolean;
    readonly openness: number;
    readonly pictureChoice: number;
    readonly radius: number;
    readonly right: Vector3;
    /** Height relative to the width. */
    readonly stretch: number;
    readonly top: Vector3;
}

interface Card {
    readonly center: Vector3;
    readonly getLight: (point: Vector3) => LeafLight;
    readonly halfHeight: number;
    readonly halfWidth: number;
    readonly picture: PlantPicture;
    readonly pictureChoice: number;
    readonly right: Vector3;
    readonly top: Vector3;
}

const GOLDEN_ANGLE: number = Math.PI * (3 - Math.sqrt(5));
const UP: Vector3 = new Vector3(0, 1, 0);
/** Lowest point of a leaf, which keeps it above lawns and beds. */
const MINIMUM_LEAF_Y: number = 0.015;

/** The core grows a little on a level with fewer tufts. */
const CORE_GROWTH: ByDetail<number> = { 0: 1, 1: 1.02, 2: 1.06 };
/**
 * The camera always looks from above, so nobody sees a tuft that looks more
 * steeply down than this.
 */
const LOWEST_TUFT_FACING: number = -0.5;
/** Number of corners of a tuft. */
const TUFT_SIDES: ByDetail<number> = { 0: 6, 1: 5, 2: 4 };
/** Height of the middle of a tuft relative to its radius. */
const TUFT_MIDDLE: number = 0.16;
/** Largest distance of the edge from the crown, relative to the radius. */
const TUFT_LOOSENESS: number = 0.06;
/**
 * Rings of a tuft: the distance from its middle and the height, relative to its
 * radius, and the distance in the picture, which follows the curve of the dome.
 * The edge bends down to the crown.
 */
const TUFT_RINGS: ByDetail<
    readonly (readonly [distance: number, height: number, picture: number])[]
> = {
    0: [
        [0.62, 0.02, 0.52],
        [1, -0.62, 1],
    ],
    1: [[1, -0.45, 1]],
    2: [[1, -0.4, 1]],
};
const CORE_SUBDIVISIONS: ByDetail<number> = { 0: 1, 1: 1, 2: 0 };
/** The core looks like the shade between the leaves. */
const CORE_BRIGHTNESS: ByDetail<number> = { 0: 0.78, 1: 0.8, 2: 0.9 };
/** Size of the picture of leaves on a core. */
const CORE_PICTURE_SIZE: number = 0.34;
/** The leaves around it let some light through to the crown. */
const SHADOW_SCALE: number = 0.88;

/*
 * Colours relative to the tone of a plant. The sun makes every tone warmer and
 * the shade makes it cooler, so they fit green and autumn leaves.
 */
const SHADE: Color = new Color(0.4, 0.47, 0.5);
const SUN: Color = new Color(2, 1.8, 1.3);
const COOL: Color = new Color(0.94, 1, 1.04);
const WARM: Color = new Color(1.08, 1.02, 0.94);

/**
 * Creates soft tufts of leaves around a dark core, and a closed shape for the
 * shadow.
 *
 * A dense crown is one soft volume. An airy crown has a volume for each group of
 * leaves. Far away, both are one volume, because the gaps are too small to see.
 */
export function createCrown(
    clumps: readonly CrownClump[],
    options: CrownOptions,
): Parts {
    const { coreScale, isAiry = false, maximumRadius, name, tone } = options;
    const detail: DetailLevel = getModelDetail();
    const isSplit: boolean = isAiry && detail < 2;
    const groups: readonly (readonly CrownClump[])[] = isSplit
        ? clumps.map((clump) => [clump])
        : [clumps];
    const bottom: number = Math.min(
        ...clumps.map(({ center, radii }) => center[1] - radii[1]),
    );
    const top: number = Math.max(
        ...clumps.map(({ center, radii }) => center[1] + radii[1]),
    );
    const getShare = (y: number): number =>
        MathUtils.clamp((y - bottom) / (top - bottom), 0, 1);

    return groups
        .flatMap((group, index) => {
            const shape = createCrownShape(group);
            const core = createCrownSurface(
                shape,
                isSplit ? 0 : CORE_SUBDIVISIONS[detail],
                coreScale * CORE_GROWTH[detail],
            );
            return [
                paintCore(core, shape, getShare, tone),
                createTuftSurface(
                    scatterTufts(shape, {
                        ...options,
                        count: Math.ceil(
                            options.tuftCounts[detail] / groups.length,
                        ),
                        name: `${name}:${index}`,
                        size: options.tuftSizes[detail],
                    }),
                    shape,
                    getShare,
                    options,
                ),
                ...(detail === 0
                    ? []
                    : [createCrownShadow(shape, isSplit || detail === 2)]),
            ];
        })
        .map((part) => limitPoints(part, maximumRadius));
}

/** No shadow shows the shape of the complete model, so level 0 has none. */
function createCrownShadow(
    shape: CrownShape,
    isSimple: boolean,
): BufferGeometry {
    const shadow = createCrownSurface(
        shape,
        isSimple ? 0 : 1,
        isSimple ? 1 : SHADOW_SCALE,
    );
    shadow.name = LEAF_SHADOW_PART;

    return shadow;
}

/** Creates a dark cone with boughs of needles around it. */
export function createConifer({
    bottom,
    boughCounts,
    boughSlope,
    name,
    radius,
    tierCounts,
    tone,
    top,
}: ConiferOptions): Parts {
    const detail: DetailLevel = getModelDetail();
    const random = createPlantRandom(name);
    const tierCount: number = tierCounts[detail];
    const createCone = (scale: number, isOpen: boolean): BufferGeometry =>
        new ConeGeometry(
            radius * scale,
            top - bottom,
            detail === 0 ? 9 : 6,
            1,
            isOpen,
        ).translate(0, (top + bottom) / 2, 0);
    const shadow = createCone(0.92, false);
    shadow.name = LEAF_SHADOW_PART;
    const getShare = (y: number): number => (y - bottom) / (top - bottom);
    const core = createCone(detail === 2 ? 0.8 : 0.62, true);
    paintPart(
        core,
        tone,
        (point, normal) => ({
            hue: 0.5,
            normal,
            openness: 0.5,
            share: getShare(point.y),
        }),
        CORE_BRIGHTNESS[getModelDetail()],
    );
    setPicture(core, 'needles');

    const cards = Array.from({ length: tierCount }, (_, tier) => {
        const share: number = tier / Math.max(tierCount - 1, 1);
        const count: number = Math.round(
            boughCounts[detail] * (1 - 0.5 * share),
        );

        return Array.from({ length: count }, (__, index): Card => {
            const angle: number =
                ((index + (tier % 2) / 2 + (random() - 0.5) * 0.4) / count) *
                2 *
                Math.PI;
            const length: number =
                radius * (1 - 0.8 * share) * (0.92 + random() * 0.16);
            const outward = new Vector3(Math.cos(angle), 0, Math.sin(angle));
            const course = outward
                .clone()
                .setY(boughSlope - 0.45 * share)
                .normalize();
            const right = new Vector3()
                .crossVectors(course, UP)
                .normalize()
                .applyAxisAngle(course, (random() - 0.5) * 0.7);
            const start: number =
                bottom +
                (top - bottom) * (0.14 + 0.78 * share) +
                random() * 0.02;
            const hue: number = random();

            return {
                center: new Vector3(0, start, 0).addScaledVector(
                    course,
                    length / 2,
                ),
                getLight: (point) => {
                    const reach: number =
                        Math.hypot(point.x, point.z) / Math.max(length, 0.01);

                    return {
                        hue,
                        normal: outward.clone().setY(0.9).normalize(),
                        // The tips lie in the light, and the trunk in shade.
                        openness: MathUtils.clamp(reach * 1.1, 0.1, 1),
                        share: getShare(point.y),
                    };
                },
                halfHeight: length / 2,
                halfWidth: length * (detail === 2 ? 0.62 : 0.5),
                picture: 'bough',
                pictureChoice: 0,
                right,
                top: course,
            };
        });
    }).flat();

    return [core, createCards(cards, tone), shadow].map((part) =>
        limitPoints(part, radius),
    );
}

/** Length of one piece of the closed core of a hedge. */
const HEDGE_PIECE: number = 0.3;
const HEDGE_CARD_STEP: number = 0.085;
const HEDGE_CARD_SIZE: number = 0.13;
/**
 * Half of the outline of a hedge, from the ground to the middle of its top, as
 * shares of half the thickness and of the height. Shears leave a soft edge.
 */
const HEDGE_PROFILE: readonly (readonly [across: number, up: number])[] = [
    [1, 0],
    [0.97, 0.72],
    [0.74, 0.96],
    [0, 1],
];
/** Places of cards on the outline: a share of it and the lean of the leaves. */
const HEDGE_CARD_ROWS: readonly (readonly [
    across: number,
    up: number,
    slope: number,
])[] = [
    [0.96, 0.28, 0],
    [0.94, 0.66, 0.15],
    [0.8, 0.92, 1],
    [0.3, 0.98, 6],
];

/** Places of cards on both ends. */
const HEDGE_END_CARDS: readonly (readonly [across: number, up: number])[] = [
    [-0.5, 0.3],
    [0.5, 0.35],
    [-0.55, 0.78],
    [0.5, 0.82],
];

/** Creates a hedge with even sides under a thin layer of cut leaves. */
export function createHedgeFoliage({
    height,
    length,
    thickness,
    tone,
}: HedgeOptions): Parts {
    const detail: DetailLevel = getModelDetail();
    const getLight = (point: Vector3, normal: Vector3): LeafLight => ({
        hue: 0.5 + 0.35 * Math.sin(point.x * 9 + point.z * 13),
        normal,
        openness: 0.75,
        share: MathUtils.clamp(point.y / height, 0, 1),
    });
    const count: number =
        detail === 2 ? 1 : Math.max(Math.round(length / HEDGE_PIECE), 1);
    const inset: number = detail === 0 ? 0.014 : 0.003;
    const core = createHedgeBody(
        length - inset * 2,
        height - inset,
        thickness - inset * 2,
        count,
    );
    paintPart(core, tone, getLight, detail === 0 ? 0.78 : 0.95);
    setPicture(core, 'leaves');
    const shadow = createHedgeBody(length, height, thickness, 1);
    shadow.name = LEAF_SHADOW_PART;
    const parts: BufferGeometry[] = [core, shadow];
    if (detail === 0) {
        parts.push(
            createCards(
                createHedgeCards(length, height, thickness, getLight),
                tone,
            ),
        );
    }

    return parts.map((part) =>
        clampPoints(part, ({ x, y, z }) => [
            MathUtils.clamp(x, -length / 2, length / 2),
            MathUtils.clamp(y, 0, height + 0.016),
            MathUtils.clamp(z, -thickness / 2, thickness / 2),
        ]),
    );
}

/** Extends the outline of a hedge along the x axis and closes both ends. */
function createHedgeBody(
    length: number,
    height: number,
    thickness: number,
    pieces: number,
): BufferGeometry {
    const outline: readonly (readonly [z: number, y: number])[] = [
        ...HEDGE_PROFILE,
        ...HEDGE_PROFILE.slice(0, -1)
            .reverse()
            .map(([across, up]) => [-across, up] as const),
    ].map(([across, up]) => [(across * thickness) / 2, up * height]);
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const addQuad = (first: number, second: number, next: number): void => {
        indices.push(first, next, second, second, next, next + 1);
    };
    const last: number = outline.length - 1;
    const lengths: number[] = [0];
    for (let index: number = 1; index <= last; index += 1) {
        lengths.push(
            lengths[index - 1] +
                Math.hypot(
                    outline[index][0] - outline[index - 1][0],
                    outline[index][1] - outline[index - 1][1],
                ),
        );
    }
    for (let piece: number = 0; piece < pieces; piece += 1) {
        const first: number = positions.length / 3;
        for (const end of [0, 1]) {
            outline.forEach(([z, y], index) => {
                positions.push(((piece + end) / pieces - 0.5) * length, y, z);
                // Every other piece mirrors the picture, so no seam shows.
                uvs.push((piece + end) % 2, lengths[index] / lengths[last]);
            });
        }
        for (let index: number = 0; index < last; index += 1) {
            addQuad(first + index, first + index + 1, first + index + last + 1);
        }
    }
    for (const side of [-1, 1]) {
        const first: number = positions.length / 3;
        for (const [z, y] of outline) {
            positions.push((side * length) / 2, y, z);
            uvs.push(0.5 + z / thickness, y / height);
        }
        for (let index: number = 1; index < last; index += 1) {
            indices.push(
                first,
                first + index + (side > 0 ? 1 : 0),
                first + index + (side > 0 ? 0 : 1),
            );
        }
    }

    const body = new BufferGeometry();
    body.setAttribute('position', new Float32BufferAttribute(positions, 3));
    body.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    body.setIndex(indices);
    body.computeVertexNormals();

    return body;
}

function createHedgeCards(
    length: number,
    height: number,
    thickness: number,
    getLight: (point: Vector3, normal: Vector3) => LeafLight,
): readonly Card[] {
    const random = createPlantRandom(`hedge:${length.toFixed(2)}`);
    const columns: number = Math.max(Math.round(length / HEDGE_CARD_STEP), 1);
    const create = (center: Vector3, normal: Vector3): Card => {
        // Cut leaves lie close to the surface.
        const facing = lean(normal, 0.12, random);

        return {
            ...getCardAxes(facing, random() * 2 * Math.PI),
            center,
            getLight: (point) => getLight(point, normal),
            halfHeight: HEDGE_CARD_SIZE / 2,
            halfWidth: HEDGE_CARD_SIZE / 2,
            picture: 'tuft',
            pictureChoice: random(),
        };
    };

    return [-1, 1].flatMap((side) => [
        ...HEDGE_CARD_ROWS.flatMap(([across, up, slope]) =>
            Array.from({ length: columns }, (_, column) =>
                create(
                    new Vector3(
                        ((column + 0.5 + (random() - 0.5) * 0.7) / columns -
                            0.5) *
                            length,
                        up * height,
                        (side * across * thickness) / 2,
                    ),
                    new Vector3(0, slope, side).normalize(),
                ),
            ),
        ),
        ...HEDGE_END_CARDS.map(([across, up]) =>
            create(
                new Vector3(
                    side * (length / 2 - 0.01),
                    up * height,
                    (across * thickness) / 2,
                ),
                new Vector3(side, 0, 0),
            ),
        ),
    ]);
}

/** Scatters tufts over a crown. */
function scatterTufts(
    shape: CrownShape,
    {
        blossom,
        count,
        droop = 0,
        name,
        size,
    }: Pick<CrownOptions, 'blossom' | 'droop' | 'name'> & {
        readonly count: number;
        readonly size: number;
    },
): readonly Tuft[] {
    const random = createPlantRandom(name);

    return Array.from({ length: count }, (_, index): Tuft => {
        const y: number = 1 - (2 * (index + 0.5)) / count;
        const ring: number = Math.sqrt(1 - y * y);
        const angle: number = index * GOLDEN_ANGLE + random() * 0.6;
        const surface = findCrownSurface(
            shape,
            new Vector3(Math.cos(angle) * ring, y, Math.sin(angle) * ring),
        );
        const normal = shape.getNormal(surface);
        const openness: number = shape.getOpenness(surface, normal);
        const facing = lean(
            normal
                .clone()
                .setY(normal.y * (1 - droop))
                .normalize(),
            0.2,
            random,
        );
        const radius: number = (size * (0.8 + random() * 0.45)) / 2;

        return {
            center: surface.addScaledVector(UP, -droop * radius * 0.5),
            facing,
            hue: random(),
            // Flowers open in the light.
            isBlossom:
                blossom !== undefined &&
                normal.y > -0.2 &&
                random() < blossom.share,
            openness,
            pictureChoice: random(),
            radius,
            // The lit side of the picture stays above.
            ...getCardAxes(facing, (random() - 0.5) * 0.7),
            stretch: 1 + 0.45 * droop,
        };
    }).filter(({ facing }) => facing.y > LOWEST_TUFT_FACING);
}

/**
 * Creates a low dome for each tuft. The picture cuts its edge out, and the
 * normals spread to all sides, so the light shows a rounded mass.
 */
function createTuftSurface(
    tufts: readonly Tuft[],
    shape: CrownShape,
    getShare: (y: number) => number,
    { blossom, tone }: Pick<CrownOptions, 'blossom' | 'tone'>,
): BufferGeometry {
    const detail: DetailLevel = getModelDetail();
    const sides: number = TUFT_SIDES[detail];
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const leafTone = new Color(tone);
    const blossomTone = new Color(blossom?.tone ?? tone);
    for (const tuft of tufts) {
        const { facing, hue, isBlossom, openness, radius } = tuft;
        const first: number = positions.length / 3;
        const addPoint = (
            x: number,
            y: number,
            distance: number,
            height: number,
            picture: number,
        ): void => {
            const outward = new Vector3()
                .addScaledVector(tuft.right, x)
                .addScaledVector(tuft.top, y * tuft.stretch);
            const point = tuft.center
                .clone()
                .addScaledVector(outward, radius)
                .addScaledVector(facing, height * radius);
            if (height < 0) {
                // A loose edge would show as a thin strip beside the crown.
                const excess: number =
                    shape.getDistance(point) - TUFT_LOOSENESS * radius;
                if (excess > 0) {
                    point.addScaledVector(shape.getNormal(point), -excess);
                }
            }
            const normal = facing.clone().addScaledVector(outward, 0.9);
            normal.normalize();
            const color = getLeafColor({
                hue,
                normal,
                openness,
                share: getShare(point.y),
            }).multiply(isBlossom ? blossomTone : leafTone);
            positions.push(point.x, point.y, point.z);
            normals.push(normal.x, normal.y, normal.z);
            colors.push(color.r, color.g, color.b);
            uvs.push(
                ...getPlantUv(
                    isBlossom ? 'blossom' : 'tuft',
                    (x * picture + 1) / 2,
                    (y * picture + 1) / 2,
                    tuft.pictureChoice,
                ),
            );
        };
        addPoint(0, 0, 0, TUFT_MIDDLE, 1);
        TUFT_RINGS[detail].forEach(([distance, height, picture], ring) => {
            for (let side: number = 0; side < sides; side += 1) {
                const angle: number = ((side + 0.5) / sides) * 2 * Math.PI;
                addPoint(
                    Math.cos(angle) * distance,
                    Math.sin(angle) * distance,
                    distance,
                    height,
                    picture / distance,
                );
                const start: number = first + 1 + ring * sides;
                const next: number = (side + 1) % sides;
                if (ring === 0) {
                    indices.push(first, start + side, start + next);
                } else {
                    const inner: number = start - sides;
                    indices.push(
                        inner + side,
                        start + side,
                        start + next,
                        inner + side,
                        start + next,
                        inner + next,
                    );
                }
            }
        });
    }

    return createLeafGeometry({ colors, indices, normals, positions, uvs });
}

/** Returns a direction near another one. */
function lean(
    direction: Vector3,
    amount: number,
    random: () => number,
): Vector3 {
    return direction
        .clone()
        .add(
            new Vector3(random() - 0.5, random() - 0.5, random() - 0.5)
                .normalize()
                .multiplyScalar(amount),
        )
        .normalize();
}

function getCardAxes(
    facing: Vector3,
    turn: number,
): { readonly right: Vector3; readonly top: Vector3 } {
    const right = new Vector3().crossVectors(
        Math.abs(facing.y) > 0.98 ? new Vector3(0, 0, 1) : UP,
        facing,
    );
    right.normalize().applyAxisAngle(facing, turn);

    return { right, top: new Vector3().crossVectors(facing, right) };
}

/** Creates two triangles for each card. */
function createCards(cards: readonly Card[], tone: string): BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const base = new Color(tone);
    cards.forEach((card, index) => {
        for (const [x, y] of [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
        ] as const) {
            const point = card.center
                .clone()
                .addScaledVector(card.right, x * card.halfWidth)
                .addScaledVector(card.top, y * card.halfHeight);
            const light = card.getLight(point);
            const { normal } = light;
            const color = getLeafColor(light).multiply(base);
            positions.push(point.x, point.y, point.z);
            normals.push(normal.x, normal.y, normal.z);
            colors.push(color.r, color.g, color.b);
            uvs.push(
                ...getPlantUv(
                    card.picture,
                    (x + 1) / 2,
                    (y + 1) / 2,
                    card.pictureChoice,
                ),
            );
        }
        const first: number = index * 4;
        indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    });

    return createLeafGeometry({ colors, indices, normals, positions, uvs });
}

function createLeafGeometry({
    colors,
    indices,
    normals,
    positions,
    uvs,
}: Readonly<
    Record<
        'colors' | 'indices' | 'normals' | 'positions' | 'uvs',
        readonly number[]
    >
>): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute(
        'position',
        new Float32BufferAttribute([...positions], 3),
    );
    geometry.setAttribute(
        'normal',
        new Float32BufferAttribute([...normals], 3),
    );
    geometry.setAttribute('color', new Float32BufferAttribute([...colors], 3));
    geometry.setAttribute('uv', new Float32BufferAttribute([...uvs], 2));
    geometry.setIndex([...indices]);
    geometry.name = LEAF_PART;

    return geometry;
}

/** Gives the core of a crown soft shade and a picture of leaves. */
function paintCore(
    core: BufferGeometry,
    shape: CrownShape,
    getShare: (y: number) => number,
    tone: string,
): BufferGeometry {
    paintPart(
        core,
        tone,
        (point, normal) => ({
            hue: 0.5,
            normal,
            openness: shape.getOpenness(
                findCrownSurface(
                    shape,
                    point.clone().sub(shape.center).normalize(),
                ),
                normal,
            ),
            share: getShare(point.y),
        }),
        CORE_BRIGHTNESS[getModelDetail()],
    );
    const surface: BufferGeometry = core.toNonIndexed();
    core.dispose();
    projectPicture(surface);
    setPicture(surface, 'leaves');

    return surface;
}

/**
 * Projects the picture on each face from the side that it looks to. The seams
 * between faces are not visible in a picture of leaves, but stretching is.
 */
function projectPicture(surface: BufferGeometry): void {
    const positions = surface.getAttribute('position');
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let first: number = 0; first < positions.count; first += 3) {
        const corners: readonly Vector3[] = [0, 1, 2].map((step) =>
            new Vector3().fromBufferAttribute(positions, first + step),
        );
        const facing = corners[1]
            .clone()
            .sub(corners[0])
            .cross(corners[2].clone().sub(corners[0]));
        const sizes: readonly number[] = facing.toArray().map(Math.abs);
        const axis: number = sizes.indexOf(Math.max(...sizes));
        for (const plane of [(axis + 1) % 3, (axis + 2) % 3]) {
            const values = corners.map((corner) => corner.getComponent(plane));
            const start: number = Math.min(...values);
            // Each face shows its own part of the picture.
            const offset: number =
                ((Math.abs(start) * 7) % 1) *
                Math.max(
                    1 - (Math.max(...values) - start) / CORE_PICTURE_SIZE,
                    0,
                );
            values.forEach((value, step) => {
                uvs[(first + step) * 2 + (plane === (axis + 1) % 3 ? 0 : 1)] =
                    (value - start) / CORE_PICTURE_SIZE + offset;
            });
        }
        indices.push(first, first + 1, first + 2);
    }
    surface.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    surface.setIndex(indices);
}

function paintPart(
    part: BufferGeometry,
    tone: string,
    getLight: (point: Vector3, normal: Vector3) => LeafLight,
    brightness: number,
): void {
    const positions = part.getAttribute('position');
    const normals = part.getAttribute('normal');
    const base = new Color(tone);
    const colors: number[] = [];
    for (let index: number = 0; index < positions.count; index += 1) {
        const color = getLeafColor(
            getLight(
                new Vector3().fromBufferAttribute(positions, index),
                new Vector3().fromBufferAttribute(normals, index),
            ),
        )
            .multiply(base)
            .multiplyScalar(brightness);
        colors.push(color.r, color.g, color.b);
    }
    part.setAttribute('color', new Float32BufferAttribute(colors, 3));
}

/** Maps texture coordinates from zero to one to a picture. */
function setPicture(part: BufferGeometry, picture: PlantPicture): void {
    const uvs = part.getAttribute('uv');
    for (let index: number = 0; index < uvs.count; index += 1) {
        const [u, v] = getPlantUv(
            picture,
            MathUtils.clamp(uvs.getX(index), 0, 1),
            MathUtils.clamp(uvs.getY(index), 0, 1),
        );
        uvs.setXY(index, u, v);
    }
    part.name = LEAF_PART;
}

function getLeafColor({ hue, normal, openness, share }: LeafLight): Color {
    const light: number =
        (0.5 * share + 0.5 * (normal.y * 0.5 + 0.5)) * (0.35 + 0.65 * openness);
    const color = SHADE.clone().lerp(
        new Color(1, 1, 1),
        Math.min(light * 2.2, 1),
    );

    return color
        .lerp(SUN, MathUtils.clamp((light - 0.35) * 1.4, 0, 1))
        .multiply(COOL.clone().lerp(WARM, hue));
}

/** Keeps leaves above the ground and within a distance of the trunk. */
function limitPoints(
    part: BufferGeometry,
    maximumRadius: number,
): BufferGeometry {
    return clampPoints(part, ({ x, y, z }) => {
        const scale: number = Math.min(
            maximumRadius / Math.max(Math.hypot(x, z), 0.001),
            1,
        );

        return [x * scale, Math.max(y, MINIMUM_LEAF_Y), z * scale];
    });
}

function clampPoints(
    part: BufferGeometry,
    clamp: (point: Vector3) => readonly [x: number, y: number, z: number],
): BufferGeometry {
    const positions = part.getAttribute('position');
    for (let index: number = 0; index < positions.count; index += 1) {
        positions.setXYZ(
            index,
            ...clamp(new Vector3().fromBufferAttribute(positions, index)),
        );
    }

    return part;
}
