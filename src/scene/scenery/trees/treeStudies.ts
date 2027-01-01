import {
    BufferGeometry,
    Color,
    Float32BufferAttribute,
    Vector3,
    type Material,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createLodModel, type LodModel } from '#/scene/lod/lodModel';
import { assembleModel, getModelDetail } from '#/scene/models/modelParts';
import { createLeafRandom } from '#/scene/scenery/leafGeometry';
import {
    createCrownShape,
    createCrownSurface,
    findCrownSurface,
    type CrownClump,
    type CrownShape,
} from '#/scene/scenery/trees/crownShape';
import {
    leafSurfaceMaterial,
    sprayMaterial,
} from '#/scene/scenery/trees/leafMaterial';
import { SPRAY_COLUMNS } from '#/scene/scenery/trees/leafTexture';
import {
    createTreeWood,
    type TreeBranch,
} from '#/scene/scenery/trees/treeWood';
import { sceneColors } from '#/shared/theme/colors';

/*
 * Three ways to draw the same broad deciduous tree. They exist only in the
 * asset gallery until one direction is chosen for all plants of the map.
 */

/** Names the ways to draw the tree. */
export const TREE_STUDIES = ['volume', 'balanced', 'airy'] as const;
export type TreeStudy = (typeof TREE_STUDIES)[number];

/** Number of green tones of every study. */
export const TREE_STUDY_TONES: number = 3;

/** Contains a model whose leaves need a material of their own. */
export interface TreeStudyModel {
    readonly foliage: LodModel;
    readonly foliageMaterial: Material;
    /** Wood and, if the study has one, the closed core of the crown. */
    readonly wood: LodModel;
}

interface SprayOptions {
    readonly count: number;
    readonly name: string;
    readonly size: number;
    readonly tone: number;
}

const GOLDEN_ANGLE: number = Math.PI * (3 - Math.sqrt(5));
const UP: Vector3 = new Vector3(0, 1, 0);
const { leafCool, leafMiddle, leafShade, leafSun, leafWarm } = sceneColors;
/** Basic colours from fresh over deep to warm green. */
const TONES: readonly (readonly [middle: string, sun: string])[] = [
    [leafMiddle, leafSun],
    [leafCool, leafMiddle],
    [leafWarm, leafSun],
];

const models: Map<string, TreeStudyModel> = new Map();

/** Returns the shared model of a study in one tone. */
export function getTreeStudyModel(
    study: TreeStudy,
    tone: number,
): TreeStudyModel {
    const key: string = `tree-study-${study}:${tone}`;
    let model: TreeStudyModel | undefined = models.get(key);
    if (model === undefined) {
        model = createStudyModel(study, key, tone);
        models.set(key, model);
    }

    return model;
}

function createStudyModel(
    study: TreeStudy,
    key: string,
    tone: number,
): TreeStudyModel {
    const create = (
        createWood: () => BufferGeometry,
        createFoliage: () => BufferGeometry,
        foliageMaterial: Material,
    ): TreeStudyModel => ({
        foliage: createLodModel(`${key}-foliage`, createFoliage),
        foliageMaterial,
        wood: createLodModel(`${key}-wood`, createWood),
    });
    const branches: readonly TreeBranch[] = CROWN.slice(1, 6).map(
        ({ center: [x, y, z] }, index) => ({
            end: [x * 0.8, y - 0.02, z * 0.8],
            forkY: 0.24 + 0.03 * index,
            radius: 0.02,
        }),
    );
    const buildWood = (
        extra: () => readonly BufferGeometry[] = () => [],
    ): BufferGeometry =>
        assembleModel([
            ...createTreeWood({
                branches,
                lean: 0.014,
                trunkHeight: 0.6,
                trunkRadius: 0.045,
            }),
            ...extra(),
        ]);

    switch (study) {
        case 'volume':
            return create(
                () => buildWood(),
                () => {
                    const shape = createCrownShape(CROWN);

                    return finish([
                        paintCrown(
                            createCrownSurface(
                                shape,
                                ([7, 3, 1] as const)[getModelDetail()],
                            ),
                            shape,
                            tone,
                        ),
                    ]);
                },
                leafSurfaceMaterial,
            );
        case 'balanced':
            return create(
                () =>
                    buildWood(() => {
                        const shape = createCrownShape(CROWN);

                        return [
                            paintCrown(
                                createCrownSurface(
                                    shape,
                                    ([2, 1, 1] as const)[getModelDetail()],
                                    ([0.7, 0.74, 0.78] as const)[
                                        getModelDetail()
                                    ],
                                ),
                                shape,
                                tone,
                                0.72,
                            ),
                        ];
                    }),
                () =>
                    finish([
                        createSprays(createCrownShape(CROWN), {
                            count: [230, 70, 22][getModelDetail()],
                            name: 'balanced',
                            size: [0.19, 0.28, 0.42][getModelDetail()],
                            tone,
                        }),
                    ]),
                sprayMaterial,
            );
        case 'airy':
            return create(
                () =>
                    assembleModel([
                        ...createTreeWood({
                            branches: PADS.map(
                                ({ center: [x, y, z] }, index) => ({
                                    end: [x * 0.92, y - 0.03, z * 0.92],
                                    forkY: 0.24 + 0.035 * index,
                                    radius: 0.02,
                                }),
                            ),
                            lean: 0.022,
                            trunkHeight: 0.72,
                            trunkRadius: 0.043,
                        }),
                        ...PADS.map((pad) => {
                            const shape = createCrownShape([pad]);

                            return paintCrown(
                                createCrownSurface(shape, 0, 0.7),
                                shape,
                                tone,
                                0.62,
                            );
                        }),
                    ]),
                () =>
                    finish(
                        PADS.map((pad, index) =>
                            createSprays(createCrownShape([pad]), {
                                count: [26, 8, 3][getModelDetail()],
                                name: `airy:${index}`,
                                size: [0.18, 0.26, 0.4][getModelDetail()],
                                tone,
                            }),
                        ),
                    ),
                sprayMaterial,
            );
    }
}

/** Groups of leaves of a broad crown; the first one fills its middle. */
const CROWN: readonly CrownClump[] = createCrownClumps();

/** Flat layers of leaves at the ends of single branches. */
const PADS: readonly CrownClump[] = [
    { center: [0.25, 0.53, 0.08], radii: [0.17, 0.1, 0.15] },
    { center: [-0.24, 0.55, 0.12], radii: [0.17, 0.1, 0.15] },
    { center: [0.03, 0.56, -0.25], radii: [0.17, 0.1, 0.15] },
    { center: [0.02, 0.58, 0.25], radii: [0.17, 0.1, 0.14] },
    { center: [0.22, 0.7, -0.14], radii: [0.16, 0.1, 0.15] },
    { center: [-0.22, 0.71, -0.11], radii: [0.16, 0.1, 0.15] },
    { center: [0.19, 0.76, 0.14], radii: [0.15, 0.1, 0.14] },
    { center: [-0.12, 0.79, 0.16], radii: [0.15, 0.1, 0.14] },
    { center: [-0.01, 0.84, -0.12], radii: [0.16, 0.1, 0.14] },
    { center: [0.02, 0.92, 0.02], radii: [0.17, 0.11, 0.16] },
];

function createCrownClumps(): readonly CrownClump[] {
    const random = createLeafRandom('study-crown');
    const ring = (
        count: number,
        y: number,
        distance: number,
        radius: number,
        turn: number,
    ): readonly CrownClump[] =>
        Array.from({ length: count }, (_, index) => {
            const angle: number =
                ((index + turn + (random() - 0.5) * 0.35) / count) *
                2 *
                Math.PI;
            const reach: number = distance * (0.9 + random() * 0.2);
            const size: number = radius * (0.85 + random() * 0.3);

            return {
                center: [
                    Math.cos(angle) * reach,
                    y + (random() - 0.5) * 0.07,
                    Math.sin(angle) * reach,
                ],
                radii: [size * 1.06, size * 0.86, size * 1.06],
            };
        });

    return [
        { center: [0, 0.68, 0], radii: [0.25, 0.2, 0.25] },
        ...ring(6, 0.62, 0.25, 0.135, 0),
        ...ring(5, 0.79, 0.2, 0.13, 0.4),
        ...ring(3, 0.89, 0.1, 0.13, 0.2),
        ...ring(4, 0.52, 0.15, 0.11, 0.5),
    ];
}

/** Scatters cards with small leaves over a crown. */
function createSprays(
    shape: CrownShape,
    { count, name, size, tone }: SprayOptions,
): BufferGeometry {
    const random = createLeafRandom(name);
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let index: number = 0; index < count; index += 1) {
        const y: number = 1 - (2 * (index + 0.5)) / count;
        const ring: number = Math.sqrt(1 - y * y);
        const angle: number = index * GOLDEN_ANGLE + random() * 0.6;
        const surface = findCrownSurface(
            shape,
            new Vector3(Math.cos(angle) * ring, y, Math.sin(angle) * ring),
        );
        const normal = shape.getNormal(surface);
        const openness: number = shape.getOpenness(surface, normal);
        // Cards lean in all directions, so no edge shows a flat layer.
        const facing = normal
            .clone()
            .add(
                new Vector3(random() - 0.5, random() - 0.5, random() - 0.5)
                    .normalize()
                    .multiplyScalar(0.75),
            )
            .normalize();
        const right = new Vector3()
            .crossVectors(UP, facing)
            .normalize()
            .applyAxisAngle(facing, random() * 2 * Math.PI);
        const top = new Vector3().crossVectors(facing, right);
        const half: number = (size * (0.8 + random() * 0.4)) / 2;
        const hue: number = random();
        const column: number = Math.floor(random() * SPRAY_COLUMNS);
        const row: number = Math.floor(random() * SPRAY_COLUMNS);
        const center = surface.addScaledVector(normal, -0.008);
        const first: number = index * 4;
        for (const [x, z] of [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
        ] as const) {
            const point = center
                .clone()
                .addScaledVector(right, x * half)
                .addScaledVector(top, z * half);
            const lit = point
                .clone()
                .sub(shape.center)
                .normalize()
                .lerp(normal, 0.6)
                .normalize();
            const color = getCrownColor(point.y, lit, openness, hue, tone);
            positions.push(point.x, point.y, point.z);
            normals.push(lit.x, lit.y, lit.z);
            colors.push(color.r, color.g, color.b);
            uvs.push(
                (column + (x + 1) / 2) / SPRAY_COLUMNS,
                (row + (z + 1) / 2) / SPRAY_COLUMNS,
            );
        }
        indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);

    return geometry;
}

/** Gives a closed crown its greens and the soft shade between its groups. */
function paintCrown(
    geometry: BufferGeometry,
    shape: CrownShape,
    tone: number,
    brightness: number = 1,
): BufferGeometry {
    const positions = geometry.getAttribute('position');
    const normals = geometry.getAttribute('normal');
    const colors: number[] = [];
    for (let index: number = 0; index < positions.count; index += 1) {
        const point = new Vector3().fromBufferAttribute(positions, index);
        const normal = new Vector3().fromBufferAttribute(normals, index);
        const color = getCrownColor(
            point.y,
            normal,
            shape.getOpenness(point, normal),
            // Neighbouring groups have slightly different greens.
            0.5 +
                0.5 *
                    Math.sin(point.x * 11 + 1) *
                    Math.sin(point.z * 12 + point.y * 9),
            tone,
        ).multiplyScalar(brightness);
        colors.push(color.r, color.g, color.b);
    }
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));

    return geometry;
}

function getCrownColor(
    y: number,
    normal: Vector3,
    openness: number,
    hue: number,
    tone: number,
): Color {
    const [middle, sun] = TONES[tone];
    const height: number = Math.min(Math.max((y - 0.42) / 0.6, 0), 1);
    const light: number =
        (0.5 * height + 0.5 * (normal.y * 0.5 + 0.5)) *
        (0.35 + 0.65 * openness);
    const color = new Color(leafShade).lerp(
        new Color(middle),
        Math.min(light * 2.2, 1),
    );

    return color
        .lerp(new Color(sun), Math.min(Math.max(light - 0.35, 0) * 1.5, 1))
        .lerp(
            new Color(hue < 0.5 ? leafCool : leafWarm),
            Math.abs(hue - 0.5) * 0.45,
        );
}

/** Joins foliage without the shade at the ground that other models get. */
function finish(parts: BufferGeometry[]): BufferGeometry {
    const geometry: BufferGeometry = mergeGeometries(parts);
    parts.forEach((part) => part.dispose());
    geometry.computeBoundingSphere();

    return geometry;
}
