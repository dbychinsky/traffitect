import { STATION_APRON_WIDTHS } from '#/scenery/siteGround';
import {
    BufferAttribute,
    BufferGeometry,
    ConeGeometry,
    CylinderGeometry,
    PlaneGeometry,
} from 'three';
import type { DetailLevel } from '#/scene/lod/detailLevels';
import {
    assembleModel,
    blob,
    foliage,
    block,
    box,
    cylinder,
    getModelDetail,
    hull,
    paint,
    wheels,
    type Vector,
} from '#/scene/models/modelParts';
import { ROAD_ELEVATION } from '#/scene/roads/roadRenderGeometry';
import {
    ROAD_SIDEWALK_HEIGHT,
    ROAD_SIDEWALK_WIDTH,
} from '#/scene/roads/roadsideRenderGeometry';
import {
    houseColors,
    sceneColors,
    vehiclePaintColors,
} from '#/shared/theme/colors';
import { HEDGE_SEGMENT_LENGTH } from '#/scenery/scenery';
import type { SiteArea } from '#/scenery/siteArea';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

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
    roadCurbTop,
    roadMarking,
    sceneryConcrete,
    sceneryCropGold,
    sceneryCropGreen,
    sceneryDriveway,
    sceneryFence,
    sceneryLot,
    sceneryPine,
    sceneryPineDark,
    sceneryPineLight,
    scenerySand,
    sceneryWalk,
    sceneryWalkJoint,
    scenerySoil,
    sceneryTrim,
    sceneryWater,
    sceneryWaterLight,
} = sceneColors;

/**
 * Tops of the flat layers. Roads and depot lots lie above them, so a road that
 * crosses scenery always stays visible.
 */
const LAYERS = Object.freeze({
    access: 0.016,
    detail: 0.034,
    surface: 0.024,
    water: 0.03,
});

/**
 * Creates a garden with a driveway and a path; its lawn is the common ground.
 *
 * The first bit of the variant selects the garden, and each variant has another
 * car or none.
 */
export function createHouseYard(variant: number): BufferGeometry {
    const hasShed: boolean = variant % 2 === 0;
    const carPaint: number | undefined = [2, 6, undefined, 1][variant];
    const halfWidth: number = 2.2;
    const front: number = -2.4;
    const back: number = 2.4;
    const fence: Parts = hasShed
        ? createFence(
              [
                  [-halfWidth + 0.05, front + 0.1],
                  [0.2, front + 0.1],
              ],
              7,
          )
        : [
              ...[-1.9, -1.45, -1, -0.55].map((x) =>
                  foliage(
                      foliageDark,
                      [0.5, 0.24, 0.24],
                      [x, 0.1, front + 0.14],
                  ),
              ),
          ];

    return mergeGeometries([
        flat(sceneryDriveway, [0.72, 2.7], [1.05, front + 1.35], 'detail'),
        flat(sceneryDriveway, [0.2, 1.7], [0.32, front + 0.85], 'detail'),
        assembleModel([
            ...fence,
            ...createFence(
                [
                    [-halfWidth + 0.05, back - 0.05],
                    [halfWidth - 0.05, back - 0.05],
                ],
                9,
            ),
            // Garden behind the house.
            ...(hasShed
                ? [
                      block(
                          houseColors[2].roof,
                          [0.5, 0.3, 0.4],
                          [-1.55, 0.15, 1.85],
                      ),
                      block(
                          houseColors[2].wall,
                          [0.56, 0.05, 0.46],
                          [-1.55, 0.32, 1.85],
                      ),
                  ]
                : [
                      block(sceneryTrim, [1.1, 0.05, 0.66], [-1.2, 0.03, 1.8]),
                      box(sceneryWater, [0.96, 0.01, 0.52], [-1.2, 0.058, 1.8]),
                  ]),
            ...(carPaint === undefined
                ? []
                : createParkedCar(carPaint, [1.05, -1.35])),
            ...[-0.35, 0, 0.75].map((x, index) =>
                foliage(
                    index === 1 ? foliageLight : foliageDark,
                    [0.22, 0.2, 0.2],
                    [x - 0.75, 0.08, -0.72],
                ),
            ),
        ]),
    ]);
}

/**
 * Creates a parking area.
 *
 * The first variant is full, the second is long-stay and half empty, and the
 * third has no cars, so that vehicles of the traffic can use it.
 */
export function createParkingLot(variant: number): BufferGeometry {
    const spaceCount: number = 9;
    const spaceWidth: number = 0.52;
    const left: number = (-spaceCount * spaceWidth) / 2;
    const occupied: readonly (readonly [number, number, number])[] =
        variant === 0
            ? [
                  [0, 0, 1],
                  [2, 0, 0],
                  [3, 0, 5],
                  [6, 0, 3],
                  [8, 0, 6],
                  [1, 1, 8],
                  [4, 1, 2],
                  [5, 1, 9],
                  [7, 1, 0],
              ]
            : variant === 1
              ? [
                    [1, 0, 6],
                    [5, 0, 1],
                    [6, 0, 5],
                    [3, 1, 0],
                    [8, 1, 4],
                ]
              : [];
    const rowZ = (row: number): number => (row === 0 ? -1.1 : 1.1);

    return mergeGeometries([
        flat(sceneryLot, [4.94, 3.34], [0, 0]),
        ...[0, 1].flatMap((row) =>
            Array.from({ length: spaceCount + 1 }, (_, index) =>
                flat(
                    roadMarking,
                    [0.035, 0.95],
                    [left + index * spaceWidth, rowZ(row)],
                    'detail',
                ),
            ),
        ),
        assembleModel([
            ...[-1, 1].flatMap((side) => [
                block(roadCurbTop, [5, 0.07, 0.07], [0, 0.035, side * 1.665]),
                block(
                    roadCurbTop,
                    [0.07, 0.07, 1.1],
                    [side * 2.465, 0.035, -1.1],
                ),
                block(
                    roadCurbTop,
                    [0.07, 0.07, 1.1],
                    [side * 2.465, 0.035, 1.1],
                ),
            ]),
            ...occupied.flatMap(([space, row, paint]) =>
                createParkedCar(paint, [
                    left + (space + 0.5) * spaceWidth,
                    rowZ(row),
                ]),
            ),
        ]),
    ]);
}

/** Creates a paved strip between a road and a parking or loading area. */
export function createDriveway(): BufferGeometry {
    return flat(sceneryLot, [1.1, 2], [0, 0], 'access');
}

/**
 * Creates a paved entrance from a parking lot to a road.
 *
 * The asphalt rises gently from the lot to the sidewalk, which continues across
 * the entrance and slopes down to the road at the front.
 */
export function createParkingEntrance(): BufferGeometry {
    const lotEdge: number = -1.235;
    /** The pavement of the road starts here, below the front of the slope. */
    const roadEdge: number = 1.155;
    const sidewalkEdge: number = roadEdge - ROAD_SIDEWALK_WIDTH;
    const sidewalkTop: number = ROAD_ELEVATION + ROAD_SIDEWALK_HEIGHT + 0.003;
    const length: number = sidewalkEdge - lotEdge;
    const rise: number = sidewalkTop - LAYERS.detail;
    const pitch: number = Math.atan2(rise, length);
    const thickness: number = 0.1;
    const centerX: number = (sidewalkEdge + lotEdge) / 2;
    const centerY: number = LAYERS.detail + (rise - thickness) / 2;

    // The parts are built along x, with the road at the positive end.
    return mergeGeometries([
        box(sceneryLot, [length + 0.02, thickness, 1.1], [0, 0, 0])
            .rotateZ(pitch)
            .translate(centerX, centerY, 0),
        ...[-1, 1].map((side) =>
            block(
                roadCurbTop,
                [length, thickness, 0.07],
                [centerX, centerY + 0.04, side * 0.585],
                pitch,
            ),
        ),
    ]).rotateY(Math.PI / 2);
}

/**
 * Creates the driveway and the garden path of a home.
 *
 * The second variant has room for two cars beside each other. The driveway ends
 * below the sidewalk, so it also fits the curved sidewalk of a turning circle.
 */
export function createHomeDriveway(variant: number): BufferGeometry {
    const width: number = variant === 0 ? 0.54 : 1;

    return mergeGeometries([
        flat(sceneryDriveway, [width, 1.42], [0.62, -0.14], 'detail'),
        ...createWalk(0.2, 1.45, [-0.04, 0.15], [-0.2, 0.15, 0.5]),
    ]);
}

/** Creates the paved area in front of a shop with three parking spaces. */
export function createShopForecourt(): BufferGeometry {
    return mergeGeometries([
        flat(sceneryLot, [1.6, 1.8], [0.4, 0.15], 'detail'),
        ...[-0.35, 0.15, 0.65, 1.15].map((x) =>
            box(roadMarking, [0.03, 0.012, 0.9], [x, 0.036, 0.52]),
        ),
        ...createWalk(0.6, 1.8, [-0.75, 0.15], [-0.3, 0.15, 0.6]),
    ]);
}

/**
 * Creates the paved exit of a police, fire, or ambulance station.
 *
 * The second variant is as narrow as one driveway.
 */
export function createStationApron(variant: number): BufferGeometry {
    return flat(
        sceneryLot,
        [STATION_APRON_WIDTHS[variant], 1.48],
        [0, 0.16],
        'detail',
    );
}

/** Creates a path from the sidewalk to the door of a building. */
export function createFootpath(): BufferGeometry {
    return mergeGeometries([...createWalk(0.56, 1.5, [0, 0.15], [-0.1, 0.4])]);
}

/** Creates a concrete walk along z, in the material of all paths of a town. */
function createWalk(
    width: number,
    length: number,
    [x, z]: readonly [x: number, z: number],
    joints: readonly number[],
): Parts {
    return [
        flat(sceneryWalk, [width, length], [x, z], 'detail'),
        // Expansion joints of the concrete.
        ...joints.map((jointZ) =>
            createPanel(
                sceneryWalkJoint,
                [width, 0.007],
                [x, LAYERS.detail + 0.001, jointZ],
            ),
        ),
    ];
}

/** Creates a concrete yard with containers, pallets, and a fence. */
export function createStorageYard(): BufferGeometry {
    const colors: readonly string[] = [
        houseColors[0].roof,
        houseColors[1].roof,
        sceneColors.depotRoof,
        sceneColors.serviceCargo,
    ];

    return mergeGeometries([
        flat(sceneryConcrete, [4.36, 3.16], [0, 0]),
        assembleModel([
            ...(
                [
                    [-1.35, 1.15, 0.02, 0],
                    [-1.35, 0.75, 0.02, 1],
                    [-1.35, 0.95, 0.34, 2],
                    [0.05, 1.15, 0.02, 3],
                    [0.05, 0.75, 0.02, 0],
                    [1.45, 1.1, 0.02, 1],
                ] as const
            ).flatMap(([x, z, y, color]) => [
                block(colors[color], [1.2, 0.31, 0.34], [x, y + 0.155, z]),
                ...(getModelDetail() === 0
                    ? [-0.4, -0.2, 0, 0.2, 0.4]
                    : []
                ).map((offset) =>
                    box(
                        colors[color],
                        [0.05, 0.24, 0.36],
                        [x + offset, y + 0.155, z],
                    ),
                ),
            ]),
            ...(
                [
                    [-1.7, -0.9],
                    [-1.3, -0.95],
                    [1.6, -0.2],
                    [1.65, -0.65],
                ] as const
            ).flatMap(([x, z]) => [
                box(foliageTrunk, [0.3, 0.05, 0.3], [x, 0.045, z]),
                block(
                    sceneColors.serviceCargo,
                    [0.26, 0.2, 0.26],
                    [x, 0.17, z],
                ),
            ]),
            ...createFence(
                [
                    [-2.14, 1.54],
                    [2.14, 1.54],
                ],
                9,
                sceneColors.serviceMetal,
            ),
        ]),
    ]);
}

/** Creates the town park with crossing paths, a fountain, and benches. */
export function createPark(): BufferGeometry {
    return mergeGeometries([
        flat(sceneryWalk, [5.96, 0.42], [0, 0], 'detail'),
        flat(sceneryWalk, [0.42, 5.96], [0, 0], 'detail'),
        assembleModel([
            cylinder(sceneryWalk, 1.12, 0.04, [0, 0.02, 0], 28, 'y'),
            cylinder(sceneryTrim, 0.62, 0.15, [0, 0.075, 0], 24, 'y'),
            cylinder(sceneryWater, 0.53, 0.02, [0, 0.146, 0], 24, 'y'),
            cylinder(sceneryTrim, 0.09, 0.34, [0, 0.24, 0], 12, 'y'),
            cylinder(sceneryTrim, 0.1, 0.06, [0, 0.4, 0], 18, 'y', 0.26),
            cylinder(sceneryWaterLight, 0.22, 0.012, [0, 0.434, 0], 18, 'y'),
        ]),
        assembleModel([
            ...[0, 1, 2, 3].flatMap((side) =>
                [
                    block(foliageTrunk, [0.5, 0.03, 0.14], [1.7, 0.12, 0.36]),
                    block(foliageTrunk, [0.5, 0.12, 0.03], [1.7, 0.2, 0.43]),
                    box(sceneryLot, [0.03, 0.12, 0.12], [1.5, 0.06, 0.36]),
                    box(sceneryLot, [0.03, 0.12, 0.12], [1.9, 0.06, 0.36]),
                    ...createFlowers(1.45, -1.45),
                ].map((part) => part.rotateY((side * Math.PI) / 2)),
            ),
        ]),
    ]);
}

/** Creates rows of crops or of young plants beside the town. */
export function createField(variant: number): BufferGeometry {
    const [soil, crop] = (
        [
            [sceneryCropGold, sceneryCropGold],
            [scenerySoil, sceneryCropGreen],
        ] as const
    )[variant];
    const rowCount: number = 13;

    return mergeGeometries([
        flat(soil, [6.96, 5.96], [0, 0]),
        assembleModel(
            Array.from({ length: rowCount }, (_, index) =>
                hull(
                    crop,
                    { maxX: 3.35, minX: -3.35, width: 0.3, y: 0 },
                    {
                        maxX: 3.3,
                        minX: -3.3,
                        width: 0.14,
                        y: variant === 0 ? 0.2 : 0.14,
                    },
                ).translate(0, 0, (index - (rowCount - 1) / 2) * 0.44),
            ),
        ),
    ]);
}

/**
 * Creates one bend of the creek.
 *
 * Both ends cross the middle of their edge in the same direction. Pieces that
 * lie in one line therefore form a continuous creek.
 */
export function createCreek(variant: number): BufferGeometry {
    const bends: CreekBends = (
        [
            [0.5, 0],
            [0.9, -0.2],
            [0.1, 0.2],
        ] as const
    )[variant];
    const bank: BufferGeometry = createCreekBand(
        bends,
        0.62,
        0.018,
        scenerySand,
    );
    const water: BufferGeometry = createCreekBand(
        bends,
        0.44,
        LAYERS.water,
        sceneryWater,
    );
    const current: BufferGeometry = createCreekBand(
        bends,
        0.12,
        LAYERS.detail,
        sceneryWaterLight,
    );

    return mergeGeometries([
        bank,
        water,
        current,
        assembleModel(
            (
                [
                    [-3.7, 0.72, 0.24],
                    [-3.4, -0.98, 0.18],
                    [3.5, 0.62, 0.26],
                    [3.75, -0.9, 0.2],
                ] as const
            ).map(([x, z, size]) =>
                blob(
                    sceneryConcrete,
                    [size, size * 0.6, size * 0.8],
                    [x, 0, z],
                ),
            ),
        ),
    ]);
}

/** Creates a deciduous tree with a crown of three soft shapes. */
export function createRoundTree(variant: number): BufferGeometry {
    const [lower, upper] = (
        [
            [foliageDark, foliageLight],
            [foliageLight, sceneryCropGreen],
            [sceneryPineLight, foliageDark],
        ] as const
    )[variant];
    if (getModelDetail() > 0) {
        return assembleModel([
            ...(getModelDetail() === 1 ? [createCoarseTrunk(0.4)] : []),
            foliage(lower, [0.68, 0.56, 0.64], [-0.02, 0.6, 0]),
            // The light top stays, because it gives the crown its colour.
            foliage(upper, [0.46, 0.4, 0.44], [0.07, 0.82, -0.04]),
        ]);
    }

    return assembleModel([
        cylinder(foliageTrunk, 0.045, 0.42, [0, 0.21, 0], 7, 'y', 0.03),
        foliage(lower, [0.66, 0.54, 0.62], [0, 0.6, 0]),
        foliage(upper, [0.46, 0.4, 0.44], [0.07, 0.82, -0.04]),
        foliage(lower, [0.36, 0.32, 0.34], [-0.2, 0.68, 0.13]),
    ]);
}

/** Creates a slender birch with a pale trunk that has dark marks. */
export function createBirchTree(variant: number): BufferGeometry {
    const [lower, upper] = (
        [
            [foliageLight, sceneryCropGreen],
            [foliageDark, foliageLight],
            [foliageMapleGold, sceneryCropGreen],
        ] as const
    )[variant];
    if (getModelDetail() > 0) {
        return assembleModel([
            createCoarseTrunk(0.5, foliageBirchBark),
            foliage(lower, [0.5, 0.58, 0.48], [-0.02, 0.68, 0]),
            foliage(upper, [0.34, 0.46, 0.32], [0.03, 0.96, -0.02]),
        ]);
    }

    return assembleModel([
        cylinder(foliageBirchBark, 0.036, 0.52, [0, 0.26, 0], 7, 'y', 0.026),
        ...[0.12, 0.23, 0.33].map((height) =>
            cylinder(foliageBirchMark, 0.037, 0.022, [0, height, 0], 7, 'y'),
        ),
        foliage(lower, [0.46, 0.54, 0.44], [0, 0.68, 0]),
        foliage(upper, [0.34, 0.46, 0.32], [0.03, 0.96, -0.02]),
        foliage(lower, [0.26, 0.28, 0.26], [-0.13, 0.55, 0.09]),
    ]);
}

/** Creates a maple with a broad crown in autumn colours. */
export function createMapleTree(variant: number): BufferGeometry {
    const [lower, upper] = (
        [
            [foliageMapleOrange, foliageMapleGold],
            [foliageMapleRed, foliageMapleOrange],
            [foliageMapleGold, foliageLight],
        ] as const
    )[variant];
    if (getModelDetail() > 0) {
        return assembleModel([
            createCoarseTrunk(0.4),
            foliage(lower, [0.76, 0.46, 0.72], [0, 0.55, 0]),
            foliage(upper, [0.52, 0.38, 0.5], [0.02, 0.76, -0.02]),
        ]);
    }

    return assembleModel([
        cylinder(foliageTrunk, 0.052, 0.4, [0, 0.2, 0], 7, 'y', 0.036),
        foliage(lower, [0.5, 0.42, 0.46], [-0.13, 0.56, 0.1]),
        foliage(lower, [0.48, 0.4, 0.46], [0.14, 0.54, 0.06]),
        foliage(lower, [0.46, 0.4, 0.44], [0.02, 0.57, -0.15]),
        foliage(upper, [0.5, 0.38, 0.48], [0.02, 0.76, -0.01]),
    ]);
}

/** Creates a conifer with three stacked cones. */
export function createPineTree(variant: number): BufferGeometry {
    const color: string = [sceneryPine, sceneryPineLight, sceneryPineDark][
        variant
    ];
    const detail: DetailLevel = getModelDetail();
    if (detail === 2) {
        return assembleModel([createCone(color, 0.29, 0.08, 1.16)]);
    }
    if (detail === 1) {
        return assembleModel([
            createCoarseTrunk(0.24),
            createCone(color, 0.31, 0.16, 0.6),
            createCone(color, 0.25, 0.45, 0.52),
            createCone(color, 0.17, 0.74, 0.42),
        ]);
    }

    return assembleModel([
        cylinder(foliageTrunk, 0.045, 0.24, [0, 0.12, 0], 7, 'y'),
        cylinder(color, 0.29, 0.44, [0, 0.38, 0], 9, 'y', 0.1),
        cylinder(color, 0.23, 0.42, [0, 0.66, 0], 9, 'y', 0.07),
        cylinder(color, 0.16, 0.42, [0, 0.95, 0], 9, 'y', 0.005),
    ]);
}

/** Creates a pointed layer of a distant conifer. */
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

/** Creates a trunk without its hidden ends. */
function createCoarseTrunk(
    height: number,
    color: string = foliageTrunk,
): BufferGeometry {
    return paint(
        new CylinderGeometry(0.035, 0.045, height, 4, 1, true).translate(
            0,
            height / 2,
            0,
        ),
        color,
    );
}

/** Creates a small group of low shrubs. */
export function createShrub(variant: number): BufferGeometry {
    const [first, second] =
        variant === 0
            ? [foliageDark, foliageLight]
            : [sceneryPineLight, sceneryCropGreen];

    return assembleModel([
        foliage(first, [0.32, 0.26, 0.3], [-0.08, 0.1, 0.02]),
        foliage(second, [0.24, 0.19, 0.22], [0.13, 0.07, -0.05]),
    ]);
}

/** Creates a thin sheet; only its top is visible. */
export function flat(
    color: string,
    [width, depth]: readonly [width: number, depth: number],
    [x, z]: readonly [x: number, z: number],
    layer: keyof typeof LAYERS = 'surface',
): BufferGeometry {
    const top: number = LAYERS[layer];
    if (getModelDetail() > 0) {
        return createPanel(color, [width, depth], [x, top, z]);
    }

    return box(color, [width, 0.02, depth], [x, top - 0.01, z]);
}

/** Creates a rectangle on the ground. */
export function createPanel(
    color: string,
    [width, depth]: readonly [width: number, depth: number],
    center: Vector,
): BufferGeometry {
    return paint(
        new PlaneGeometry(width, depth)
            .rotateX(-Math.PI / 2)
            .translate(...center),
        color,
    );
}

/** Creates a rail that is visible from the street and from the garden. */
function createRail(
    color: string,
    length: number,
    x: number,
    y: number,
    z: number,
): Parts {
    return [0, Math.PI].map((angle) =>
        paint(
            new PlaneGeometry(length, 0.05).rotateY(angle).translate(x, y, z),
            color,
        ),
    );
}

function createFence(
    [[startX, startZ], [endX, endZ]]: readonly [
        readonly [x: number, z: number],
        readonly [x: number, z: number],
    ],
    postCount: number,
    color: string = sceneryFence,
): Parts {
    const length: number = endX - startX;
    const middle: number = startX + length / 2;
    const detail: DetailLevel = getModelDetail();
    // Rails alone show a distant fence.
    if (detail > 0) {
        const heights: readonly number[] = detail === 1 ? [0.08, 0.16] : [0.14];

        return heights.flatMap((y) =>
            createRail(color, length, middle, y, startZ),
        );
    }

    return [
        ...Array.from({ length: postCount }, (_, index) => {
            const share: number = index / (postCount - 1);

            return box(
                color,
                [0.035, 0.2, 0.035],
                [
                    startX + length * share,
                    0.1,
                    startZ + (endZ - startZ) * share,
                ],
            );
        }),
        ...[0.08, 0.16].map((y) =>
            box(color, [length, 0.025, 0.018], [middle, y, startZ]),
        ),
    ];
}

/** Creates a round bush of two shades; the size changes along a row. */
export function createBush(
    x: number,
    z: number,
    index: number,
    color: string = sceneColors.foliageDark,
): Parts {
    const size: number = [1, 0.84, 1.1, 0.92][index % 4];

    return [
        blob(color, [0.3 * size, 0.26 * size, 0.24 * size], [x, 0.15, z]),
        blob(
            sceneColors.foliageLight,
            [0.19 * size, 0.15 * size, 0.16 * size],
            [x + 0.03, 0.15 + 0.08 * size, z - 0.03],
        ),
    ];
}

/** Creates a small tree that fits on a parking island. */
export function createTree(x: number, z: number, variant: 0 | 1 | 2): Parts {
    const [lower, upper] = (
        [
            [foliageDark, foliageLight],
            [foliageMapleOrange, foliageMapleGold],
            [foliageMapleGold, foliageLight],
        ] as const
    )[variant];

    return [
        cylinder(foliageTrunk, 0.03, 0.46, [x, 0.29, z], 6, 'y', 0.022),
        foliage(lower, [0.44, 0.48, 0.46], [x, 0.68, z]),
        foliage(upper, [0.32, 0.34, 0.32], [x + 0.04, 0.88, z - 0.04]),
    ];
}

/** Length of one clipped piece of a hedge. */
const HEDGE_PIECE: number = 0.34;
const HEDGE_HEIGHT: number = 0.2;

/** Creates a clipped hedge along the longer side of an area. */
export function createHedge({ back, front, left, right }: SiteArea): Parts {
    const isAlongX: boolean = right - left >= back - front;
    const length: number = isAlongX ? right - left : back - front;
    const thickness: number = isAlongX ? back - front : right - left;
    const x: number = (left + right) / 2;
    const z: number = (front + back) / 2;
    // One piece shows a distant hedge.
    const count: number =
        getModelDetail() > 1
            ? 1
            : Math.max(1, Math.round(length / HEDGE_PIECE));
    const piece: number = length / count;

    return Array.from({ length: count }, (_, index) => {
        const offset: number = (index + 0.5) * piece - length / 2;
        // Uneven tops look clipped by hand.
        const height: number = HEDGE_HEIGHT + (index % 3) * 0.012;
        const size: number = piece + (count > 1 ? 0.04 : 0);

        return block(
            sceneColors.sceneryHedge,
            isAlongX ? [size, height, thickness] : [thickness, height, size],
            isAlongX
                ? [x + offset, height / 2, z]
                : [x, height / 2, z + offset],
        );
    });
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

/** Creates a round flower bed. */
export function createFlowers(x: number, z: number): Parts {
    const colors: readonly string[] = [
        vehiclePaintColors[1],
        vehiclePaintColors[4],
        vehiclePaintColors[7],
        sceneryTrim,
    ];

    return [
        cylinder(scenerySoil, 0.44, 0.05, [x, 0.03, z], 18, 'y'),
        ...Array.from({ length: 9 }, (_, index) => {
            const angle: number = (index * Math.PI * 2) / 8;
            const radius: number = index === 8 ? 0 : 0.27;

            return blob(
                colors[index % colors.length],
                [0.15, 0.13, 0.15],
                [
                    x + Math.cos(angle) * radius,
                    0.09,
                    z + Math.sin(angle) * radius,
                ],
            );
        }),
    ];
}

/** Creates a simple car that stands along z and is seen from a distance. */
function createParkedCar(
    paintIndex: number,
    [x, z]: readonly [x: number, z: number],
): Parts {
    const paint: string = vehiclePaintColors[paintIndex];

    return [
        block(paint, [0.74, 0.11, 0.32], [0, 0.12, 0]),
        hull(
            sceneColors.vehicleWindow,
            { maxX: 0.2, minX: -0.28, width: 0.29, y: 0.17 },
            { maxX: 0.08, minX: -0.2, width: 0.24, y: 0.255 },
        ),
        block(paint, [0.27, 0.02, 0.24], [-0.06, 0.262, 0]),
        ...wheels(
            { hub: sceneColors.vehicleHub, tyre: sceneColors.vehicleTyre },
            [-0.23, 0.23],
            0.065,
            0.33,
        ),
    ].map((part) => part.rotateY(Math.PI / 2).translate(x, LAYERS.surface, z));
}

/**
 * Amplitudes of one and of two waves over the length of a creek piece. The
 * first plus twice the second is 0.5 in all variants, so their ends match.
 */
type CreekBends = readonly [single: number, double: number];

function createCreekBand(
    [single, double]: CreekBends,
    halfWidth: number,
    y: number,
    color: string,
): BufferGeometry {
    const length: number = 8;
    const stepCount: number = getModelDetail() === 0 ? 28 : 12;
    const positions: number[] = [];
    const indices: number[] = [];

    for (let step: number = 0; step <= stepCount; step += 1) {
        const share: number = step / stepCount;
        const angle: number = share * Math.PI * 2;
        const slope: number =
            ((single * Math.cos(angle) + 2 * double * Math.cos(2 * angle)) *
                Math.PI *
                2) /
            length;
        const normalLength: number = Math.hypot(slope, 1);
        const x: number = (share - 0.5) * length;
        const z: number =
            single * Math.sin(angle) + double * Math.sin(2 * angle);
        for (const side of [-1, 1]) {
            positions.push(
                x - (side * halfWidth * slope) / normalLength,
                y,
                z + (side * halfWidth) / normalLength,
            );
        }
        if (step > 0) {
            const first: number = (step - 1) * 2;
            indices.push(
                first,
                first + 1,
                first + 2,
                first + 1,
                first + 3,
                first + 2,
            );
        }
    }

    // A coloured box provides the attributes that all model parts share.
    const template: BufferGeometry = box(color, [1, 1, 1], [0, 0, 0]);
    const templateColor = template.getAttribute('color');
    const vertexCount: number = positions.length / 3;
    const geometry: BufferGeometry = new BufferGeometry();
    geometry.setAttribute(
        'position',
        new BufferAttribute(new Float32Array(positions), 3),
    );
    geometry.setAttribute(
        'normal',
        new BufferAttribute(
            new Float32Array(
                Array.from({ length: vertexCount }, () => [0, 1, 0]).flat(),
            ),
            3,
        ),
    );
    geometry.setAttribute(
        'color',
        new BufferAttribute(
            new Float32Array(
                Array.from({ length: vertexCount }, () => [
                    templateColor.getX(0),
                    templateColor.getY(0),
                    templateColor.getZ(0),
                ]).flat(),
            ),
            3,
        ),
    );
    geometry.setIndex(indices);
    template.dispose();

    return geometry;
}
