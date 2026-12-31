import type { BufferGeometry } from 'three';
import {
    assembleModel,
    blob,
    block,
    box,
    cylinder,
    getModelDetail,
    hull,
} from '#/scene/models/modelParts';
import { houseColors, sceneColors } from '#/shared/theme/colors';

/*
 * All models use the coordinates of their footprint. The front faces negative
 * z, x runs along the width, and the ground is at zero.
 */

type Parts = readonly BufferGeometry[];

const {
    depotPlinth: PLINTH,
    depotRoof: TEAL,
    depotRoofLight: TEAL_LIGHT,
    depotWall: CREAM,
    depotWindow: GLASS,
    sceneryBrick: BRICK,
    sceneryBrickLight: BRICK_LIGHT,
    sceneryConcrete: CONCRETE,
    sceneryDoor: DOOR,
    sceneryLot: LOT,
    sceneryTrim: TRIM,
    serviceMetal: METAL,
    serviceVehicleDark: DARK,
} = sceneColors;
const SLATE: string = houseColors[1].roof;
const TERRACOTTA: string = houseColors[0].roof;

/** Creates a single-storey house with one gable that faces the street. */
export function createCottage(variant: number): BufferGeometry {
    const { roof, wall } = houseColors[variant];
    const front: number = -0.5;

    return assembleModel([
        block(PLINTH, [1.44, 0.06, 1.24], [0, 0.03, 0.12]),
        block(wall, [1.4, 0.46, 1.2], [0, 0.23, 0.12]),
        ...createGable(roof, wall, {
            axis: 'z',
            center: [0, 0.12],
            eaves: 0.44,
            height: 0.46,
            length: 1.34,
            span: 1.6,
        }),
        ...createWindow([-0.4, 0.25, front], 0.26, 0.2),
        ...createWindow([0.42, 0.25, front], 0.3, 0.2),
        ...createWindow([0, 0.62, front - 0.05], 0.18, 0.14),
        ...createDoor([0.02, front], 0.16, 0.3),
        // Porch.
        block(PLINTH, [0.5, 0.05, 0.22], [0.02, 0.025, front - 0.12]),
        ...[-0.2, 0.24].map((x) =>
            box(TRIM, [0.035, 0.32, 0.035], [x, 0.2, front - 0.2]),
        ),
        block(roof, [0.56, 0.045, 0.24], [0.02, 0.375, front - 0.11]),
        block(BRICK, [0.15, 0.34, 0.15], [0.42, 0.8, 0.42]),
        ...createSideWindows(0.7, 0.26, [-0.15, 0.4]),
    ]);
}

/** Creates a two-storey house with a garage wing and a covered entrance. */
export function createFamilyHouse(variant: number): BufferGeometry {
    const { roof, wall } = houseColors[variant];
    const front: number = -0.52;
    const left: number = -0.38;

    return assembleModel([
        block(PLINTH, [2.14, 0.06, 1.34], [0, 0.03, 0.12]),
        block(wall, [1.32, 0.82, 1.28], [left, 0.41, 0.12]),
        box(TRIM, [1.34, 0.03, 1.3], [left, 0.43, 0.12]),
        ...createGable(roof, wall, {
            axis: 'x',
            center: [left, 0.12],
            eaves: 0.8,
            height: 0.42,
            length: 1.4,
            span: 1.5,
        }),
        // A small front gable breaks the long roof.
        block(wall, [0.54, 0.9, 0.12], [left - 0.3, 0.45, front - 0.03]),
        ...createGable(roof, wall, {
            axis: 'z',
            center: [left - 0.3, -0.25],
            eaves: 0.86,
            height: 0.24,
            length: 0.74,
            span: 0.68,
        }),
        ...createWindow([left - 0.3, 0.64, front - 0.09], 0.3, 0.2),
        ...createWindow([left - 0.3, 0.26, front - 0.09], 0.34, 0.24),
        ...createWindow([left + 0.38, 0.64, front], 0.26, 0.2),
        ...createDoor([left + 0.2, front], 0.17, 0.32),
        ...createWindow([left + 0.48, 0.25, front], 0.18, 0.2),
        block(roof, [0.72, 0.045, 0.29], [left + 0.32, 0.42, front - 0.13]),
        block(PLINTH, [0.7, 0.04, 0.28], [left + 0.32, 0.02, front - 0.14]),
        ...[left, left + 0.64].map((x) =>
            box(TRIM, [0.035, 0.38, 0.035], [x, 0.21, front - 0.25]),
        ),
        // Garage.
        block(wall, [0.76, 0.44, 1.1], [0.68, 0.22, 0.2]),
        ...createGable(roof, wall, {
            axis: 'z',
            center: [0.68, 0.2],
            eaves: 0.42,
            height: 0.27,
            length: 1.2,
            span: 0.84,
        }),
        ...createGarageDoor(0.68, -0.35, 0.54, 0.32),
        block(BRICK, [0.17, 0.5, 0.17], [left - 0.45, 1.08, 0.36]),
        ...createSideWindows(left - 0.66, 0.26, [-0.15, 0.4]),
        ...createSideWindows(left - 0.66, 0.64, [-0.15, 0.4]),
    ]);
}

/** Creates a long, low house with a hipped roof and a garage. */
export function createBungalow(variant: number): BufferGeometry {
    const { roof, wall } = houseColors[variant];
    const front: number = -0.46;

    return assembleModel([
        block(PLINTH, [2.12, 0.06, 1.14], [0, 0.03, 0.1]),
        block(wall, [2.08, 0.42, 1.1], [0, 0.21, 0.1]),
        ...createHipRoof(roof, [0, 0.1], [2.3, 1.32], 0.4, 0.36),
        ...createGarageDoor(0.68, front, 0.56, 0.32),
        ...createDoor([0.12, front], 0.16, 0.3),
        ...createWindow([-0.32, 0.24, front], 0.42, 0.2),
        ...createWindow([-0.8, 0.24, front], 0.26, 0.2),
        block(PLINTH, [0.4, 0.04, 0.2], [0.12, 0.02, front - 0.1]),
        block(BRICK, [0.2, 0.3, 0.14], [-0.6, 0.66, 0.2]),
        ...createSideWindows(-1.04, 0.25, [-0.1, 0.35]),
    ]);
}

/** Creates three connected shops with separate facades. */
export function createShopRow(variant: number): BufferGeometry {
    const shops: readonly (readonly [string, string, number])[] = [
        [
            [BRICK, TEAL, 0.86],
            [CREAM, TERRACOTTA, 0.68],
            [BRICK_LIGHT, SLATE, 0.98],
        ] as const,
        [
            [SLATE, TRIM, 0.72],
            [BRICK, TEAL_LIGHT, 1.02],
            [houseColors[3].wall, TERRACOTTA, 0.8],
        ] as const,
    ][variant];
    const front: number = -0.75;
    const shopWidth: number = 1.48;

    return assembleModel(
        shops.flatMap(([wall, awning, height], index) => {
            const x: number = (index - 1) * shopWidth;

            return [
                block(wall, [shopWidth, height, 1.6], [x, height / 2, 0.05]),
                ...createParapet([x, 0.05], [shopWidth, 1.6], height, TRIM),
                // Shop window, door, sign, and awning.
                box(DARK, [1.3, 0.34, 0.02], [x, 0.21, front - 0.004]),
                box(GLASS, [0.78, 0.27, 0.02], [x - 0.22, 0.22, front - 0.012]),
                box(
                    GLASS,
                    [0.24, 0.31, 0.02],
                    [x + 0.43, 0.185, front - 0.012],
                ),
                box(TRIM, [0.02, 0.27, 0.01], [x - 0.22, 0.22, front - 0.024]),
                createAwning(awning, [x, 0.4, front], 1.34, 0.2),
                box(TRIM, [0.8, 0.08, 0.02], [x, 0.5, front - 0.008]),
                ...(height > 0.8
                    ? [-0.42, 0, 0.42].flatMap((offset) =>
                          createWindow(
                              [x + offset, height - 0.2, front],
                              0.22,
                              0.17,
                          ),
                      )
                    : []),
                ...createRoofUnit([
                    x + (index % 2 === 0 ? 0.25 : -0.3),
                    height,
                    0.3,
                ]),
            ];
        }),
    );
}

/** Creates a roadside diner with a rounded canopy and a roof sign. */
export function createDiner(): BufferGeometry {
    const front: number = -0.6;

    return assembleModel([
        block(PLINTH, [2.5, 0.08, 1.3], [0, 0.04, 0.05]),
        block(TRIM, [2.46, 0.46, 1.26], [0, 0.27, 0.05]),
        block(TERRACOTTA, [2.5, 0.07, 1.3], [0, 0.15, 0.05]),
        block(TERRACOTTA, [2.6, 0.08, 1.5], [0, 0.53, 0]),
        block(CONCRETE, [2.42, 0.04, 1.32], [0, 0.575, 0]),
        ...[-0.98, -0.58, 0.5, 0.9].map((x) =>
            box(GLASS, [0.36, 0.2, 0.02], [x, 0.33, front + 0.012]),
        ),
        ...createDoor([-0.04, front + 0.02], 0.22, 0.36),
        ...createRoofUnit([0.7, 0.59, 0.25]),
        ...[-0.5, 0.1].map((x) =>
            box(METAL, [0.03, 0.2, 0.03], [x, 0.68, -0.3]),
        ),
        block(TEAL, [0.95, 0.24, 0.06], [-0.2, 0.86, -0.3]),
        block(TRIM, [0.72, 0.08, 0.07], [-0.2, 0.86, -0.3]),
    ]);
}

/** Creates a large shop with a glass entrance and a flat roof. */
export function createSupermarket(): BufferGeometry {
    const front: number = -1.2;

    return assembleModel([
        block(PLINTH, [4.74, 0.08, 2.54], [0, 0.04, 0.08]),
        block(CREAM, [4.7, 0.78, 2.5], [0, 0.39, 0.08]),
        block(TEAL, [4.72, 0.13, 2.52], [0, 0.68, 0.08]),
        ...createParapet([0, 0.08], [4.7, 2.5], 0.78, TRIM),
        // Entrance.
        block(TRIM, [1.5, 0.98, 0.3], [-0.6, 0.49, front - 0.02]),
        box(DARK, [1.24, 0.46, 0.02], [-0.6, 0.27, front - 0.175]),
        ...[-0.45, -0.15, 0.15, 0.45].map((offset) =>
            box(
                GLASS,
                [0.26, 0.42, 0.02],
                [-0.6 + offset, 0.26, front - 0.185],
            ),
        ),
        block(TEAL, [1.1, 0.18, 0.03], [-0.6, 0.76, front - 0.18]),
        ...[0.7, 1.25, 1.8, -1.9].map((x) =>
            box(GLASS, [0.44, 0.26, 0.02], [x, 0.3, front + 0.026]),
        ),
        ...[
            [-1.5, 0.5],
            [0.2, 0.7],
            [1.5, 0.3],
        ].flatMap(([x, z]) => createRoofUnit([x, 0.79, z])),
        ...[-0.6, 0.9].map((x) =>
            block(TEAL_LIGHT, [0.9, 0.05, 0.4], [x, 0.83, -0.35]),
        ),
    ]);
}

/** Creates the town hall with a columned entrance and a clock tower. */
export function createTownHall(): BufferGeometry {
    const front: number = -0.62;

    return assembleModel([
        block(PLINTH, [3.3, 0.1, 1.6], [0, 0.05, 0.12]),
        block(BRICK, [3.2, 0.86, 1.5], [0, 0.5, 0.12]),
        box(TRIM, [3.24, 0.05, 1.54], [0, 0.52, 0.12]),
        ...createHipRoof(SLATE, [0, 0.12], [3.36, 1.66], 0.92, 0.36),
        ...[-1.36, -0.96, 0.96, 1.36].flatMap((x) => [
            ...createWindow([x, 0.32, front], 0.22, 0.24),
            ...createWindow([x, 0.72, front], 0.22, 0.22),
        ]),
        // Portico.
        block(TRIM, [1.26, 0.86, 0.1], [0, 0.5, front - 0.02]),
        ...[-0.5, -0.17, 0.17, 0.5].map((x) =>
            cylinder(TRIM, 0.045, 0.72, [x, 0.46, front - 0.24], 10, 'y'),
        ),
        ...createDoor([0, front - 0.07], 0.26, 0.42),
        ...createGable(TRIM, TRIM, {
            axis: 'z',
            center: [0, front - 0.08],
            eaves: 0.82,
            height: 0.28,
            length: 0.46,
            span: 1.32,
        }),
        block(CONCRETE, [1.3, 0.05, 0.34], [0, 0.085, front - 0.17]),
        block(CONCRETE, [1.4, 0.04, 0.08], [0, 0.03, front - 0.33]),
        // Clock tower.
        block(TRIM, [0.56, 0.62, 0.56], [0, 1.36, 0.06]),
        block(BRICK, [0.62, 0.05, 0.62], [0, 1.26, 0.06]),
        block(BRICK, [0.64, 0.06, 0.64], [0, 1.68, 0.06]),
        ...[0, 1, 2, 3].map((side) =>
            cylinder(CREAM, 0.15, 0.03, [0, 1.48, 0.29], 16)
                .rotateY((side * Math.PI) / 2)
                .translate(0, 0, 0.06),
        ),
        ...[0, 1, 2, 3].flatMap((side) => [
            box(DARK, [0.018, 0.1, 0.01], [0, 1.52, 0.31])
                .rotateY((side * Math.PI) / 2)
                .translate(0, 0, 0.06),
            box(DARK, [0.07, 0.018, 0.01], [0.03, 1.48, 0.31])
                .rotateY((side * Math.PI) / 2)
                .translate(0, 0, 0.06),
        ]),
        ...createHipRoof(SLATE, [0, 0.06], [0.7, 0.7], 1.7, 0.46),
    ]);
}

/** Creates a white wooden church with a pointed steeple. */
export function createChurch(): BufferGeometry {
    const front: number = -0.8;

    return assembleModel([
        block(PLINTH, [1.44, 0.08, 2.14], [0, 0.04, 0.27]),
        block(TRIM, [1.4, 0.72, 2.1], [0, 0.4, 0.27]),
        ...createGable(SLATE, TRIM, {
            axis: 'z',
            center: [0, 0.27],
            eaves: 0.74,
            height: 0.66,
            length: 2.2,
            span: 1.58,
        }),
        block(TRIM, [0.62, 1.36, 0.56], [0, 0.68, front - 0.26]),
        block(CREAM, [0.68, 0.06, 0.62], [0, 1.38, front - 0.26]),
        ...createHipRoof(SLATE, [0, front - 0.26], [0.7, 0.64], 1.4, 0.92),
        ...createDoor([0, front - 0.54], 0.26, 0.42),
        ...createWindow([0, 0.98, front - 0.54], 0.18, 0.28),
        ...[-1, 1].flatMap((side) =>
            [-0.35, 0.15, 0.65, 1.1].map((z) =>
                box(GLASS, [0.02, 0.34, 0.16], [side * 0.7, 0.46, z]),
            ),
        ),
        block(CONCRETE, [0.6, 0.05, 0.22], [0, 0.025, front - 0.5]),
    ]);
}

/** Creates a fuel station with a canopy above two pump islands. */
export function createGasStation(): BufferGeometry {
    return assembleModel([
        block(CONCRETE, [3.16, 0.04, 2.76], [0, 0.02, 0]),
        // Shop.
        block(TRIM, [1.9, 0.5, 0.9], [0.4, 0.27, 0.86]),
        block(TERRACOTTA, [1.96, 0.1, 0.96], [0.4, 0.53, 0.86]),
        block(CONCRETE, [1.82, 0.03, 0.82], [0.4, 0.58, 0.86]),
        ...[-0.2, 0.2, 0.95].map((x) =>
            box(GLASS, [0.32, 0.26, 0.02], [x, 0.27, 0.402]),
        ),
        ...createDoor([0.58, 0.41], 0.2, 0.34),
        ...createRoofUnit([0.9, 0.59, 0.95]),
        // Canopy.
        block(TRIM, [2.6, 0.12, 1.2], [-0.1, 0.78, -0.6]),
        block(TERRACOTTA, [2.64, 0.05, 1.24], [-0.1, 0.76, -0.6]),
        ...[-0.8, 0.6].flatMap((x) => [
            block(PLINTH, [0.5, 0.06, 0.2], [x, 0.06, -0.6]),
            cylinder(METAL, 0.04, 0.66, [x, 0.4, -0.6], 10, 'y'),
            block(TERRACOTTA, [0.13, 0.24, 0.11], [x - 0.15, 0.2, -0.6]),
            block(TERRACOTTA, [0.13, 0.24, 0.11], [x + 0.15, 0.2, -0.6]),
            box(DARK, [0.09, 0.07, 0.116], [x - 0.15, 0.25, -0.6]),
            box(DARK, [0.09, 0.07, 0.116], [x + 0.15, 0.25, -0.6]),
        ]),
    ]);
}

/** Creates a warehouse with loading docks and a ribbed metal roof. */
export function createWarehouse(variant: number): BufferGeometry {
    const [wall, roof] = (
        [
            [CONCRETE, SLATE],
            [houseColors[2].wall, TEAL],
        ] as const
    )[variant];
    const front: number = -1.12;
    const height: number = 0.88;

    return assembleModel([
        block(PLINTH, [4.24, 0.14, 2.44], [0, 0.07, 0.12]),
        block(wall, [4.2, height, 2.4], [0, height / 2, 0.12]),
        ...createGable(roof, wall, {
            axis: 'x',
            center: [0, 0.12],
            eaves: height - 0.01,
            height: 0.32,
            length: 4.3,
            span: 2.54,
        }),
        ...[-1.5, -0.9, -0.3, 0.3, 0.9, 1.5].map((x) =>
            block(
                roof === TEAL ? TEAL_LIGHT : METAL,
                [0.22, 0.05, 0.34],
                [x, 1.15, 0.12],
            ),
        ),
        // Loading docks.
        ...[-1.45, -0.5, 0.45].flatMap((x) => [
            ...createGarageDoor(x, front, 0.62, 0.5),
            block(DARK, [0.7, 0.05, 0.12], [x, 0.04, front - 0.07]),
            block(roof, [0.78, 0.04, 0.24], [x, 0.62, front - 0.11]),
        ]),
        ...createDoor([1.25, front], 0.18, 0.34),
        ...createWindow([1.65, 0.32, front], 0.3, 0.2),
        box(roof, [4.22, 0.07, 2.42], [0, 0.76, 0.12]),
    ]);
}

/** Creates a factory with a saw-tooth roof and two chimneys. */
export function createFactory(): BufferGeometry {
    const height: number = 0.9;
    const bayCount: number = 4;
    const width: number = 3.6;
    const left: number = -2.5;
    const bayWidth: number = width / bayCount;
    const front: number = -1.3;

    return assembleModel([
        block(PLINTH, [5.04, 0.1, 2.84], [0, 0.05, 0.12]),
        block(BRICK_LIGHT, [width, height, 2.8], [-0.7, height / 2, 0.12]),
        ...Array.from({ length: bayCount }, (_, index) => {
            const start: number = left + index * bayWidth;
            const end: number = start + bayWidth;

            return [
                hull(
                    TEAL,
                    { maxX: end - 0.04, minX: start, width: 2.9, y: height },
                    {
                        maxX: end - 0.04,
                        minX: end - 0.12,
                        width: 2.9,
                        y: height + 0.36,
                    },
                ).translate(0, 0, 0.12),
                box(GLASS, [0.02, 0.2, 2.6], [end - 0.03, height + 0.19, 0.12]),
                ...[-0.21, 0.21].flatMap((offset) =>
                    createWindow(
                        [start + bayWidth / 2 + offset, 0.6, front + 0.02],
                        0.3,
                        0.26,
                    ),
                ),
            ];
        }).flat(),
        ...createGarageDoor(-1.6, front + 0.02, 0.6, 0.4),
        // Office wing.
        block(CREAM, [1.4, 0.62, 2.2], [1.8, 0.31, 0.1]),
        ...createParapet([1.8, 0.1], [1.4, 2.2], 0.62, TRIM),
        ...[1.4, 1.8, 2.2].flatMap((x) =>
            createWindow([x, 0.36, -1], 0.28, 0.24),
        ),
        ...createRoofUnit([1.9, 0.63, 0.3]),
        ...[0.9, 1.3].flatMap((z) => [
            cylinder(BRICK, 0.13, 1.7, [1.35, 0.85, z], 14, 'y', 0.1),
            cylinder(TRIM, 0.112, 0.12, [1.35, 1.55, z], 14, 'y'),
        ]),
    ]);
}

/** Creates three round tanks with a connecting pipe. */
export function createStorageTanks(): BufferGeometry {
    return assembleModel([
        block(CONCRETE, [2.34, 0.05, 1.34], [0, 0.025, 0]),
        ...[-0.72, 0, 0.72].flatMap((x) => [
            cylinder(TRIM, 0.31, 0.9, [x, 0.5, 0.1], 18, 'y'),
            cylinder(TEAL, 0.314, 0.08, [x, 0.74, 0.1], 18, 'y'),
            cylinder(METAL, 0.32, 0.12, [x, 1.01, 0.1], 18, 'y', 0.06),
            cylinder(METAL, 0.025, 0.34, [x, 0.14, -0.38], 8),
        ]),
        box(METAL, [1.8, 0.05, 0.05], [0, 0.14, -0.55]),
    ]);
}

/** Creates the water tower that marks the town from far away. */
export function createWaterTower(): BufferGeometry {
    return assembleModel([
        block(CONCRETE, [1.1, 0.05, 1.1], [0, 0.025, 0]),
        ...[-1, 1].flatMap((x) =>
            [-1, 1].map((z) =>
                cylinder(METAL, 0.03, 1.5, [x * 0.32, 0.78, z * 0.32], 8, 'y'),
            ),
        ),
        ...[0.55, 1.05].flatMap((y) => [
            box(METAL, [0.66, 0.025, 0.025], [0, y, -0.32]),
            box(METAL, [0.66, 0.025, 0.025], [0, y, 0.32]),
            box(METAL, [0.025, 0.025, 0.66], [-0.32, y, 0]),
            box(METAL, [0.025, 0.025, 0.66], [0.32, y, 0]),
        ]),
        cylinder(METAL, 0.05, 1.5, [0, 0.78, 0], 10, 'y'),
        cylinder(METAL, 0.56, 0.04, [0, 1.54, 0], 20, 'y'),
        cylinder(TRIM, 0.5, 0.56, [0, 1.83, 0], 20, 'y'),
        cylinder(TERRACOTTA, 0.506, 0.13, [0, 1.84, 0], 20, 'y'),
        cylinder(SLATE, 0.54, 0.3, [0, 2.26, 0], 20, 'y', 0.04),
        blob(TRIM, [0.09, 0.09, 0.09], [0, 2.44, 0]),
    ]);
}

interface GableOptions {
    /** Direction of the ridge. */
    readonly axis: 'x' | 'z';
    readonly center: readonly [x: number, z: number];
    readonly eaves: number;
    readonly height: number;
    readonly length: number;
    readonly span: number;
}

/** Creates a pitched roof with wall-coloured triangles at both ends. */
export function createGable(
    roof: string,
    wall: string,
    { axis, center, eaves, height, length, span }: GableOptions,
): Parts {
    const createPrism = (
        color: string,
        prismLength: number,
        prismSpan: number,
        prismHeight: number,
    ): BufferGeometry => {
        const halfLength: number = prismLength / 2;
        const prism: BufferGeometry = hull(
            color,
            {
                maxX: halfLength,
                minX: -halfLength,
                width: prismSpan,
                y: eaves,
            },
            {
                maxX: halfLength,
                minX: -halfLength,
                width: 0.03,
                y: eaves + prismHeight,
            },
        );
        if (axis === 'z') prism.rotateY(Math.PI / 2);

        return prism.translate(center[0], 0, center[1]);
    };

    return [
        createPrism(roof, length, span, height),
        createPrism(wall, length + 0.012, span * 0.8, height * 0.8),
    ];
}

/** Creates a roof that rises from all four sides. */
export function createHipRoof(
    color: string,
    [x, z]: readonly [x: number, z: number],
    [width, depth]: readonly [width: number, depth: number],
    eaves: number,
    height: number,
): Parts {
    const ridge: number = Math.max(width - depth, 0.03) / 2;

    return [
        hull(
            color,
            { maxX: width / 2, minX: -width / 2, width: depth, y: eaves },
            { maxX: ridge, minX: -ridge, width: 0.03, y: eaves + height },
        ).translate(x, 0, z),
    ];
}

/** Creates a low wall around a flat roof. */
function createParapet(
    [x, z]: readonly [x: number, z: number],
    [width, depth]: readonly [width: number, depth: number],
    height: number,
    color: string,
): Parts {
    const thickness: number = 0.06;
    const y: number = height + 0.03;

    return [
        box(
            CONCRETE,
            [width - thickness, 0.02, depth - thickness],
            [x, height + 0.005, z],
        ),
        ...[-1, 1].flatMap((side) => [
            block(
                color,
                [width + 0.02, 0.09, thickness],
                [x, y, z + (side * (depth - thickness)) / 2],
            ),
            block(
                color,
                [thickness, 0.09, depth],
                [x + (side * (width - thickness)) / 2, y, z],
            ),
        ]),
    ];
}

/** Creates a window with a light frame on a wall that faces the street. */
function createWindow(
    [x, y, z]: readonly [x: number, y: number, z: number],
    width: number,
    height: number,
): Parts {
    const pane: BufferGeometry = box(
        GLASS,
        [width, height, 0.02],
        [x, y, z - 0.012],
    );
    if (getModelDetail() === 2) return [pane];

    return [
        box(TRIM, [width + 0.05, height + 0.05, 0.02], [x, y, z - 0.004]),
        pane,
        box(TRIM, [0.016, height, 0.01], [x, y, z - 0.02]),
    ];
}

function createSideWindows(
    x: number,
    y: number,
    positions: readonly number[],
): Parts {
    return positions.flatMap((z) => [
        ...(getModelDetail() === 2
            ? []
            : [box(TRIM, [0.02, 0.24, 0.29], [x, y, z])]),
        box(GLASS, [0.032, 0.19, 0.24], [x, y, z]),
    ]);
}

function createDoor(
    [x, z]: readonly [x: number, z: number],
    width: number,
    height: number,
): Parts {
    return [
        box(
            TRIM,
            [width + 0.05, height + 0.03, 0.02],
            [x, height / 2, z - 0.004],
        ),
        box(DOOR, [width, height, 0.02], [x, height / 2, z - 0.012]),
    ];
}

function createGarageDoor(
    x: number,
    z: number,
    width: number,
    height: number,
): Parts {
    return [
        box(
            TRIM,
            [width + 0.07, height + 0.04, 0.02],
            [x, height / 2, z - 0.004],
        ),
        box(
            sceneColors.depotDoor,
            [width, height, 0.02],
            [x, height / 2, z - 0.014],
        ),
        ...[0.25, 0.5, 0.75].map((share) =>
            box(PLINTH, [width, 0.012, 0.008], [x, height * share, z - 0.025]),
        ),
    ];
}

/** Creates a sloped awning that hangs on a facade. */
export function createAwning(
    color: string,
    [x, y, z]: readonly [x: number, y: number, z: number],
    width: number,
    depth: number,
): BufferGeometry {
    return hull(
        color,
        { maxX: depth, minX: 0, width, y: 0 },
        { maxX: 0.03, minX: 0, width, y: 0.11 },
    )
        .rotateY(Math.PI / 2)
        .translate(x, y - 0.03, z);
}

function createRoofUnit([x, y, z]: readonly [
    x: number,
    y: number,
    z: number,
]): Parts {
    return [
        block(sceneColors.depotDoor, [0.3, 0.14, 0.26], [x, y + 0.07, z]),
        cylinder(LOT, 0.09, 0.012, [x, y + 0.145, z], 12, 'y'),
    ];
}
