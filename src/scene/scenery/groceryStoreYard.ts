import type { BufferGeometry } from 'three';
import {
    block,
    box,
    cylinder,
    getModelDetail,
} from '#/scene/models/modelParts';
import { flat } from '#/scene/scenery/groundGeometry';
import {
    createFruitHeap,
    PRODUCE_COLORS,
} from '#/scene/scenery/groceryStoreFacade';
import { createEntrancePlanter } from '#/scene/scenery/localShopDetails';
import {
    createBush,
    createPottedPlant,
    createTree,
} from '#/scene/scenery/plants/plantGeometry';
import type { BusinessArea } from '#/scenery/localBusinessLayout';
import { sceneColors } from '#/shared/theme/colors';

/*
 * Everything around the grocery store that people use: goods before the windows,
 * carts, benches between raised beds, and the yard for deliveries.
 */

type Parts = readonly BufferGeometry[];

/** Top of the paving around the store. */
const PAVING_Y: number = 0.06;
const BED_WALL_HEIGHT: number = 0.13;

const {
    blossomCream,
    blossomPink,
    leafShrub,
    leafShrubLight,
    sceneryBrick: BRICK,
    sceneryConcrete: STONE,
    sceneryFrame: FRAME,
    sceneryRoofSlate: METAL_ROOF,
    scenerySoil: SOIL,
    sceneryTrim: TRIM,
    sceneryWood: WOOD,
    sceneryWoodDark: WOOD_DARK,
    serviceMetal: METAL,
    vehicleFront: LIGHT,
} = sceneColors;

/**
 * Creates two slanted trays with fruit and vegetables before a window that faces
 * negative z.
 */
export function createProduceStand(
    x: number,
    wallZ: number,
    firstColor: number,
): Parts {
    const width: number = 0.58;
    const binCount: number = 4;
    const bin: number = width / binCount;

    return [
        ...[
            { y: 0.2, z: -0.085 },
            { y: 0.13, z: -0.2 },
        ].flatMap(({ y, z }, row) =>
            [
                block(WOOD, [width, 0.045, 0.12], [0, 0, 0]),
                ...Array.from({ length: binCount }, (_, index) =>
                    createFruitHeap(
                        PRODUCE_COLORS[
                            (firstColor + index + row * 2) %
                                PRODUCE_COLORS.length
                        ],
                        [((index + 0.5) / binCount - 0.5) * width, 0.026, 0],
                        [bin - 0.025, 0.09],
                    ),
                ).flat(),
                ...Array.from({ length: binCount + 1 }, (_, index) =>
                    box(
                        WOOD_DARK,
                        [0.013, 0.05, 0.122],
                        [(index / binCount - 0.5) * (width - 0.01), 0.022, 0],
                    ),
                ),
            ].map((part) => part.rotateX(-0.3).translate(x, y, wallZ + z)),
        ),
        ...[-1, 1].map((side) =>
            box(
                WOOD_DARK,
                [0.03, 0.12, 0.2],
                [x + side * (width / 2 - 0.04), 0.11, wallZ - 0.12],
            ),
        ),
    ];
}

/** Creates a folding board with a chalk note beside the way to the door. */
export function createChalkboard(x: number, z: number): Parts {
    return [-1, 1].flatMap((side) =>
        [
            box(WOOD, [0.17, 0.24, 0.014], [0, 0, 0]),
            box(FRAME, [0.14, 0.2, 0.018], [0, 0.006, 0]),
            ...[0.06, 0.025, -0.01].map((y, index) =>
                box(TRIM, [0.09 - index * 0.02, 0.01, 0.021], [0, y, 0]),
            ),
        ].map((part) =>
            part
                .rotateX(-side * 0.22)
                .translate(x, PAVING_Y + 0.12, z + side * 0.03),
        ),
    );
}

/** Creates a row of carts under a metal roof at the wall of the parking side. */
export function createCartShelter(wallX: number, z: number): Parts {
    const depth: number = 0.36;

    return [
        // The roof falls toward the plaza.
        block(METAL_ROOF, [depth, 0.026, 0.72], [0, 0, 0], -0.16).translate(
            wallX + depth / 2,
            0.56,
            z,
        ),
        ...Array.from({ length: getModelDetail() === 0 ? 6 : 0 }, (_, index) =>
            box(
                sceneColors.sceneryRoofSeam,
                [depth, 0.012, 0.012],
                [0, 0.018, 0],
                -0.16,
            ).translate(wallX + depth / 2, 0.56, z + (index - 2.5) * 0.128),
        ),
        ...[-0.32, 0.32].flatMap((offset) => [
            block(
                FRAME,
                [0.03, 0.47, 0.03],
                [wallX + depth - 0.05, 0.295, z + offset],
            ),
            box(
                METAL,
                [depth - 0.06, 0.018, 0.018],
                [wallX + depth / 2, 0.22, z + offset],
            ),
        ]),
        ...[-0.18, -0.02, 0.14].flatMap((offset) =>
            createCart(0).map((part) =>
                part
                    .rotateY(-Math.PI / 2)
                    .translate(wallX + 0.02, 0, z + offset),
            ),
        ),
    ];
}

function createCart(x: number): Parts {
    const color: string = METAL;
    return [
        box(color, [0.13, 0.025, 0.16], [x, 0.14, -0.15]),
        ...[-0.06, 0.06].map((offset) =>
            box(color, [0.016, 0.11, 0.16], [x + offset, 0.2, -0.15]),
        ),
        ...[-0.22, -0.08].map((z) =>
            box(color, [0.13, 0.016, 0.016], [x, 0.25, z]),
        ),
        box(color, [0.14, 0.018, 0.018], [x, 0.26, -0.23]),
        box(
            sceneColors.sceneryCanvasGreen,
            [0.14, 0.02, 0.025],
            [x, 0.29, -0.27],
        ),
        ...(getModelDetail() === 0
            ? [-0.055, 0.055].flatMap((offset) =>
                  [-0.21, -0.09].map((z) =>
                      cylinder(
                          sceneColors.serviceVehicleDark,
                          0.022,
                          0.025,
                          [x + offset, 0.085, z],
                          6,
                          'z',
                      ),
                  ),
              )
            : []),
    ];
}

/** Creates a compact loading platform and stacked goods behind the store. */
export function createGroceryLoadingDock(x: number, back: number): Parts {
    return [
        block(
            sceneColors.sceneryConcrete,
            [1.25, 0.1, 0.48],
            [x, 0.05, back + 0.24],
        ),
        ...[-0.45, 0, 0.45].map((offset) =>
            box(
                sceneColors.sceneryWoodDark,
                [0.24, 0.04, 0.22],
                [x + offset, 0.12, back + 0.3],
            ),
        ),
        ...[-0.45, 0.45].map((offset, index) =>
            block(
                index === 0
                    ? sceneColors.scenerySoil
                    : sceneColors.sceneryCropGold,
                [0.2, 0.16, 0.18],
                [x + offset, 0.22, back + 0.3],
            ),
        ),
        ...[-0.56, 0.56].map((offset) =>
            cylinder(
                sceneColors.sceneryCanvasGreen,
                0.035,
                0.24,
                [x + offset, 0.18, back + 0.45],
                8,
                'y',
            ),
        ),
    ];
}

/**
 * Creates a fenced pad with a waste container, a recycling container, and
 * flattened cardboard. It opens toward positive x.
 */
export function createGroceryWasteYard({
    back,
    front,
    left,
    right,
}: BusinessArea): Parts {
    const width: number = right - left;
    const depth: number = back - front;
    const x: number = (left + right) / 2;
    const z: number = (front + back) / 2;
    const fence: string = sceneColors.sceneryWoodDark;

    return [
        block(sceneColors.sceneryConcrete, [width, 0.03, depth], [x, 0.03, z]),
        block(fence, [0.04, 0.32, depth], [left + 0.02, 0.19, z]),
        ...[front + 0.02, back - 0.02].flatMap((sideZ) => [
            block(fence, [width, 0.32, 0.04], [x, 0.19, sideZ]),
            box(
                sceneColors.serviceMetal,
                [0.05, 0.36, 0.05],
                [right - 0.03, 0.21, sideZ],
            ),
        ]),
        ...[
            { color: sceneColors.depotRoof, offset: -0.3 },
            { color: sceneColors.sceneryCanvasGreen, offset: 0.14 },
        ].flatMap(({ color, offset }) => [
            block(color, [0.28, 0.2, 0.38], [x, 0.16, z + offset]),
            block(
                sceneColors.sceneryFrame,
                [0.3, 0.03, 0.4],
                [x, 0.275, z + offset],
            ),
        ]),
        ...[0, 1, 2].map((index) =>
            box(
                sceneColors.scenerySoil,
                [0.24 - index * 0.02, 0.025, 0.14],
                [x + index * 0.012, 0.06 + index * 0.028, back - 0.14],
            ),
        ),
    ];
}

/** Creates two stacked pallets with boxes beside the service door. */
export function createGroceryPallets(x: number, z: number): Parts {
    return [
        ...[0, 1, 2].map((index) =>
            block(
                sceneColors.sceneryWoodDark,
                [0.34, 0.035, 0.28],
                [x + index * 0.015, 0.04 + index * 0.05, z],
            ),
        ),
        block(sceneColors.scenerySoil, [0.15, 0.13, 0.15], [x - 0.06, 0.24, z]),
        block(sceneColors.sceneryWood, [0.12, 0.09, 0.13], [x + 0.1, 0.22, z]),
        block(sceneColors.scenerySoil, [0.16, 0.14, 0.16], [x + 0.3, 0.09, z]),
    ];
}

/** Creates a wooden rack with buckets of cut flowers at a wall. */
export function createFlowerStand(wallX: number, z: number): Parts {
    return [
        block(WOOD, [0.1, 0.17, 0.5], [wallX + 0.06, 0.145, z]),
        block(WOOD, [0.11, 0.08, 0.5], [wallX + 0.16, 0.1, z]),
        ...[0, 1].flatMap((row) =>
            [-0.17, 0, 0.17].flatMap((offset, index) => {
                const x: number = wallX + (row === 0 ? 0.06 : 0.16);
                const y: number = row === 0 ? 0.23 : 0.14;

                return [
                    cylinder(
                        METAL,
                        0.028,
                        0.06,
                        [x, y + 0.03, z + offset],
                        8,
                        'y',
                        0.038,
                    ),
                    ...createPottedPlant(
                        [x, y + 0.09, z + offset],
                        [0.12, 0.08, 0.13],
                        leafShrub,
                        (row + index) % 2 === 0 ? blossomPink : blossomCream,
                    ),
                ];
            }),
        ),
    ];
}

/**
 * Creates two raised beds with flowers and a small tree, and benches between
 * them. They stand between the walk along the wall and the driveway.
 */
export function createGroceryPlaza(x: number): Parts {
    const front = {
        back: -0.72,
        front: -1.34,
        left: x - 0.26,
        right: x + 0.26,
    };
    const rear = { back: 1.02, front: 0.3, left: x - 0.21, right: x + 0.21 };

    return [
        ...createRaisedBed(front, [
            ...createTree(x, -1.03, 2, 1.06),
            ...createBedPlants([
                [x - 0.13, -1.2, blossomPink],
                [x + 0.13, -1.2, blossomCream],
                [x - 0.14, -0.86, blossomCream],
                [x + 0.13, -0.86, blossomPink],
            ]),
        ]),
        ...createRaisedBed(rear, [
            ...createBush(x, 0.5, 2, leafShrubLight),
            ...createBush(x, 0.82, 1, leafShrub, blossomPink),
            ...createBedPlants([
                [x - 0.1, 0.66, blossomCream],
                [x + 0.1, 0.66, blossomCream],
            ]),
        ]),
        ...createParkBench(x, -0.36),
        ...createParkBench(x, 0.03),
    ];
}

function createBedPlants(
    flowers: readonly (readonly [x: number, z: number, tone: string])[],
): Parts {
    return flowers.flatMap(([x, z, tone]) =>
        createPottedPlant([x, 0.1, z], [0.17, 0.12, 0.17], leafShrub, tone),
    );
}

/** Creates a low wall of brick around soil and puts plants into it. */
function createRaisedBed(
    { back, front, left, right }: BusinessArea,
    plants: Parts,
): Parts {
    const width: number = right - left;
    const depth: number = back - front;
    const x: number = (left + right) / 2;
    const z: number = (front + back) / 2;
    const top: number = PAVING_Y + BED_WALL_HEIGHT;

    return [
        block(
            BRICK,
            [width, BED_WALL_HEIGHT, depth],
            [x, PAVING_Y + BED_WALL_HEIGHT / 2, z],
        ),
        block(STONE, [width + 0.03, 0.028, depth + 0.03], [x, top, z]),
        block(SOIL, [width - 0.07, 0.02, depth - 0.07], [x, top + 0.008, z]),
        ...plants.map((part) => part.translate(0, top - 0.04, 0)),
    ];
}

/** Creates a bench of boards on a dark frame, along the z axis. */
function createParkBench(x: number, z: number): Parts {
    const length: number = 0.32;

    return [
        ...[-0.045, 0, 0.045].map((offset) =>
            block(WOOD, [0.036, 0.018, length], [x + offset, 0.165, z]),
        ),
        ...[0.215, 0.255].map((y, index) =>
            block(
                WOOD,
                [0.016, 0.032, length],
                [x + 0.074 + index * 0.008, y, z],
            ),
        ),
        ...[-1, 1].flatMap((side) => [
            box(FRAME, [0.13, 0.016, 0.02], [x, 0.15, z + side * 0.12]),
            box(FRAME, [0.018, 0.1, 0.02], [x - 0.05, 0.11, z + side * 0.12]),
            box(
                FRAME,
                [0.018, 0.21, 0.02],
                [x + 0.062, 0.165, z + side * 0.12],
            ),
        ]),
    ];
}

/** Creates a lamp with a round shade of glass on a classic post. */
export function createParkingLamp(x: number, z: number): Parts {
    // A thinner post would disappear before its head does.
    const radius: number = getModelDetail() === 0 ? 0.015 : 0.023;

    return [
        cylinder(FRAME, 0.042, 0.12, [x, 0.06, z], 10, 'y', 0.026),
        cylinder(FRAME, radius, 0.72, [x, 0.42, z], 8, 'y'),
        cylinder(FRAME, 0.034, 0.022, [x, 0.785, z], 10, 'y', 0.046),
        cylinder(LIGHT, 0.042, 0.085, [x, 0.838, z], 10, 'y', 0.056),
        cylinder(FRAME, 0.07, 0.04, [x, 0.9, z], 10, 'y', 0.016),
    ];
}

/** Creates the crossing to the rear doors, with bollards and two planters. */
export function createGroceryEntranceYard(
    doorX: number,
    walk: BusinessArea,
    crossingEnd: number,
): Parts {
    const stripeCount: number = 5;
    const step: number = (crossingEnd - walk.back) / stripeCount;

    return [
        ...Array.from({ length: stripeCount }, (_, index) =>
            flat(
                sceneColors.roadMarking,
                [0.42, step * 0.5],
                [doorX, walk.back + (index + 0.5) * step],
                'detail',
            ),
        ),
        ...[-0.42, 0.42].flatMap((offset) => [
            cylinder(
                FRAME,
                0.022,
                0.16,
                [doorX + offset, 0.13, walk.back - 0.05],
                8,
                'y',
            ),
            cylinder(
                TRIM,
                0.0235,
                0.022,
                [doorX + offset, 0.185, walk.back - 0.05],
                8,
                'y',
            ),
        ]),
        ...createEntrancePlanter(doorX - 0.48, walk.front + 0.15),
        ...createEntrancePlanter(doorX + 0.54, walk.front + 0.15),
    ];
}
