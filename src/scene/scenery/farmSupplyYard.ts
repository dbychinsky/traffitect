import type { BufferGeometry } from 'three';
import {
    block,
    box,
    cylinder,
    getModelDetail,
} from '#/scene/models/modelParts';
import { createLettering } from '#/scene/scenery/signLettering';
import { FARM_YARD_RIGHT } from '#/scenery/farmSupplyLayout';
import { sceneColors } from '#/shared/theme/colors';

type Parts = readonly BufferGeometry[];

const {
    roadSignRed: RED,
    sceneryCanvasGreen: GREEN,
    sceneryCanvasRed: RUST,
    sceneryConcrete: CONCRETE,
    sceneryCropGold: HAY,
    sceneryPlaster: CREAM,
    sceneryRoofBrown: ROOF,
    scenerySand: CARDBOARD,
    sceneryTrim: TRIM,
    sceneryWater: WATER,
    sceneryWood: WOOD,
    sceneryWoodDark: WOOD_DARK,
    serviceMetal: METAL,
    serviceVehicleDark: DARK,
    serviceVehiclePaint: YELLOW,
} = sceneColors;

const FENCE_Z: number = 5.93;
const FENCE_LEFT: number = -3.3;
const FENCE_RIGHT: number = FARM_YARD_RIGHT;

/**
 * Creates the goods for a farm along the back fence. The way behind the store,
 * from the side access to the machines on sale, stays free.
 */
export function createFarmYard(): Parts {
    return [
        ...createBackFence(),
        ...createHayBarn(3.15, 5.3),
        ...createRoundBales(3.1, 4.34),
        ...createFeedSacks(),
        ...createCrates(0.52, 5.5),
        ...createBoxes(-0.14, 5.45),
        ...createDrums(-0.66, 5.52),
        ...createFuelStation(-2.68, 5.33),
        ...createStockTanks(1.72, 4.3),
        ...createTires(0.92, 4.3),
        ...createWireRolls(0.2, 4.32),
        ...createForklift(-1.6, 4.72),
        ...createPosts(-3.05, 4.45),
    ];
}

function createBackFence(): Parts {
    const length: number = FENCE_RIGHT - FENCE_LEFT;
    const center: number = (FENCE_LEFT + FENCE_RIGHT) / 2;

    return [
        ...[0.17, 0.31, 0.45].map((y) =>
            box(WOOD, [length, 0.08, 0.025], [center, y, FENCE_Z]),
        ),
        ...Array.from({ length: 13 }, (_, index) =>
            box(
                WOOD_DARK,
                [0.055, 0.56, 0.05],
                [FENCE_LEFT + (index * length) / 12, 0.28, FENCE_Z],
            ),
        ),
    ];
}

/** A square bale with two cords. */
function createBale(x: number, y: number, z: number): Parts {
    return [
        block(HAY, [0.36, 0.17, 0.24], [x, y, z]),
        ...[-0.09, 0.09].map((offset) =>
            box(WOOD_DARK, [0.018, 0.176, 0.246], [x + offset, y, z]),
        ),
    ];
}

/** An open shed with stacked bales. */
function createHayBarn(x: number, z: number): Parts {
    return [
        ...[-0.72, 0.72].flatMap((dx) =>
            [-0.42, 0.42].map((dz) =>
                box(
                    WOOD_DARK,
                    [0.06, dz < 0 ? 0.74 : 0.64, 0.06],
                    [x + dx, dz < 0 ? 0.37 : 0.32, z + dz],
                ),
            ),
        ),
        // The roof falls to the back and shows the bales at the front.
        box(ROOF, [1.6, 0.04, 1.0], [0, 0, 0])
            .rotateX(0.12)
            .translate(x, 0.73, z),
        ...[-0.53, -0.18, 0.18, 0.53].map((dx) =>
            box(WOOD_DARK, [0.025, 0.02, 1.0], [dx, 0.028, 0])
                .rotateX(0.12)
                .translate(x, 0.73, z),
        ),
        ...[-0.4, 0, 0.4].flatMap((dx) => createBale(x + dx, 0.1, z + 0.18)),
        ...[-0.2, 0.2].flatMap((dx) => createBale(x + dx, 0.275, z + 0.18)),
        ...createBale(x, 0.45, z + 0.18),
        ...[-0.3, 0.15].flatMap((dx) => createBale(x + dx, 0.1, z - 0.14)),
    ];
}

/** Rolled hay in front of the shed. */
function createRoundBales(x: number, z: number): Parts {
    const places: readonly (readonly [number, number])[] = [
        [-0.37, 0.17],
        [0, 0.17],
        [0.37, 0.17],
        [-0.185, 0.45],
    ];

    return places.flatMap(([dx, y]) => [
        cylinder(HAY, 0.17, 0.32, [x + dx, y, z], 12, 'z'),
        cylinder(CARDBOARD, 0.11, 0.33, [x + dx, y, z], 10, 'z'),
        cylinder(HAY, 0.05, 0.34, [x + dx, y, z], 8, 'z'),
    ]);
}

function createPallet(x: number, z: number): Parts {
    return [
        box(WOOD, [0.42, 0.025, 0.36], [x, 0.065, z]),
        ...[-0.17, 0, 0.17].map((dx) =>
            box(WOOD_DARK, [0.06, 0.05, 0.36], [x + dx, 0.028, z]),
        ),
    ];
}

/** Sacks of feed, fertilizer, and seed in crossed layers on pallets. */
function createFeedSacks(): Parts {
    const stacks: readonly (readonly [
        number,
        number,
        string,
        string,
        number,
    ])[] = [
        [1.3, 5.55, CREAM, GREEN, 4],
        [1.8, 5.55, TRIM, RED, 3],
        [1.55, 5.05, GREEN, YELLOW, 2],
    ];

    return stacks.flatMap(([x, z, sack, label, layers]) => [
        ...createPallet(x, z),
        ...Array.from({ length: layers }, (_, layer) =>
            [-0.095, 0.095].flatMap((offset) => {
                const across: boolean = layer % 2 === 1;
                const size: [number, number, number] = across
                    ? [0.38, 0.07, 0.165]
                    : [0.18, 0.07, 0.34];
                const center: [number, number, number] = [
                    across ? x : x + offset,
                    0.115 + layer * 0.072,
                    across ? z + offset * 0.95 : z,
                ];

                return [
                    block(sack, size, center, 0, 0.028),
                    box(
                        label,
                        across ? [0.08, 0.012, 0.13] : [0.14, 0.012, 0.08],
                        [center[0], center[1] + 0.036, center[2]],
                    ),
                ];
            }),
        ).flat(),
    ]);
}

/** A wooden crate with a frame on its front. */
function createCrate(x: number, y: number, z: number): Parts {
    return [
        block(WOOD, [0.26, 0.2, 0.26], [x, y, z]),
        ...[-0.08, 0.08].map((dy) =>
            box(WOOD_DARK, [0.27, 0.022, 0.27], [x, y + dy, z]),
        ),
        box(WOOD_DARK, [0.03, 0.2, 0.012], [x, y, z - 0.132]),
    ];
}

function createCrates(x: number, z: number): Parts {
    return [
        ...createCrate(x - 0.14, 0.1, z),
        ...createCrate(x + 0.15, 0.1, z),
        ...createCrate(x, 0.31, z),
        ...createCrate(x + 0.02, 0.1, z - 0.38),
    ];
}

/** Cardboard boxes with tape on a pallet. */
function createBoxes(x: number, z: number): Parts {
    const boxes: readonly (readonly [number, number, number, number])[] = [
        [-0.09, 0.15, -0.05, 0.17],
        [0.1, 0.14, -0.06, 0.15],
        [-0.04, 0.13, 0.11, 0.13],
        [-0.07, 0.3, -0.04, 0.14],
        [0.09, 0.27, -0.03, 0.11],
    ];

    return [
        ...createPallet(x, z),
        ...boxes.flatMap(([dx, y, dz, size]) => [
            block(CARDBOARD, [size, size, size], [x + dx, y, z + dz]),
            box(
                WOOD_DARK,
                [0.03, 0.006, size + 0.004],
                [x + dx, y + size / 2, z + dz],
            ),
        ]),
        ...createPallet(x, z - 0.45),
        block(CARDBOARD, [0.24, 0.2, 0.22], [x - 0.03, 0.18, z - 0.45]),
        box(WOOD_DARK, [0.04, 0.006, 0.225], [x - 0.03, 0.283, z - 0.45]),
    ];
}

/** Returns a cylinder that lies along the x axis. */
function createAxle(
    color: string,
    radius: number,
    length: number,
    [x, y, z]: readonly [number, number, number],
    segments: number,
): BufferGeometry {
    return cylinder(color, radius, length, [0, 0, 0], segments, 'z')
        .rotateY(Math.PI / 2)
        .translate(x, y, z);
}

/** An upright drum with two rings. */
function createDrum(x: number, z: number, color: string): Parts {
    return [
        cylinder(color, 0.085, 0.26, [x, 0.13, z], 12, 'y'),
        ...[0.085, 0.175].map((y) =>
            cylinder(DARK, 0.09, 0.016, [x, y, z], 12, 'y'),
        ),
        cylinder(METAL, 0.06, 0.008, [x, 0.265, z], 10, 'y'),
    ];
}

function createDrums(x: number, z: number): Parts {
    return [
        ...createDrum(x - 0.1, z, WATER),
        ...createDrum(x + 0.09, z, RUST),
        ...createDrum(x, z - 0.19, GREEN),
        ...createDrum(x - 0.02, z - 0.55, WATER),
    ];
}

/** Two tanks on saddles with a pump, a hose, and guard posts. */
function createFuelStation(x: number, z: number): Parts {
    const tanks: readonly (readonly [number, string])[] = [
        [-0.16, RED],
        [0.27, GREEN],
    ];

    return [
        block(CONCRETE, [1.16, 0.035, 0.86], [x, 0.018, z + 0.05]),
        ...tanks.flatMap(([dz, color]) => [
            ...[-0.25, 0.25].map((dx) =>
                block(DARK, [0.09, 0.2, 0.3], [x + dx, 0.13, z + dz]),
            ),
            createAxle(color, 0.17, 0.86, [x, 0.35, z + dz], 14),
            ...[-0.44, 0.44].map((dx) =>
                createAxle(DARK, 0.12, 0.03, [x + dx, 0.35, z + dz], 12),
            ),
            ...[-0.28, 0.28].map((dx) =>
                createAxle(METAL, 0.176, 0.03, [x + dx, 0.35, z + dz], 14),
            ),
            cylinder(METAL, 0.04, 0.05, [x + 0.12, 0.53, z + dz], 8, 'y'),
        ]),
        ...createLettering('DIESEL', [x, 0.36, z - 0.338], 0.42, TRIM),
        // Pump with its hose.
        block(YELLOW, [0.14, 0.34, 0.13], [x + 0.5, 0.2, z - 0.33]),
        box(DARK, [0.1, 0.08, 0.012], [x + 0.5, 0.29, z - 0.4]),
        box(DARK, [0.016, 0.2, 0.016], [x + 0.59, 0.25, z - 0.34]),
        box(DARK, [0.05, 0.03, 0.03], [x + 0.59, 0.35, z - 0.36]),
        ...[-0.5, -0.1, 0.28].flatMap((dx) => [
            cylinder(YELLOW, 0.03, 0.24, [x + dx, 0.12, z - 0.46], 8, 'y'),
            cylinder(DARK, 0.033, 0.035, [x + dx, 0.2, z - 0.46], 8, 'y'),
        ]),
    ];
}

/** Metal troughs for cattle, one nested beside the other. */
function createStockTanks(x: number, z: number): Parts {
    return [-0.14, 0.17].flatMap((dz, index) => {
        const length: number = index === 0 ? 0.5 : 0.42;

        return [
            block(METAL, [length, 0.15, 0.24], [x, 0.075, z + dz]),
            box(WATER, [length - 0.07, 0.008, 0.17], [x, 0.153, z + dz]),
            box(TRIM, [length + 0.02, 0.018, 0.012], [x, 0.11, z + dz - 0.12]),
        ];
    });
}

function createTires(x: number, z: number): Parts {
    const tire = (dx: number, level: number): Parts => [
        cylinder(DARK, 0.14, 0.075, [x + dx, 0.04 + level * 0.078, z], 12, 'y'),
        cylinder(
            METAL,
            0.06,
            0.078,
            [x + dx, 0.04 + level * 0.078, z],
            10,
            'y',
        ),
    ];

    return [
        ...[0, 1, 2, 3].flatMap((level) => tire(0, level)),
        ...[0, 1].flatMap((level) =>
            tire(-0.01, level).map((part) => part.translate(0, 0, 0.3)),
        ),
    ];
}

/** Rolls of wire netting that stand on end. */
function createWireRolls(x: number, z: number): Parts {
    const places: readonly (readonly [number, number])[] = [
        [-0.11, 0],
        [0.11, 0.02],
        [0, 0.21],
    ];

    return places.flatMap(([dx, dz]) => [
        cylinder(METAL, 0.095, 0.3, [x + dx, 0.15, z + dz], 12, 'y'),
        cylinder(DARK, 0.04, 0.304, [x + dx, 0.15, z + dz], 8, 'y'),
        ...(getModelDetail() === 0
            ? [0.07, 0.15, 0.23].map((y) =>
                  cylinder(DARK, 0.098, 0.008, [x + dx, y, z + dz], 12, 'y'),
              )
            : []),
    ]);
}

/** A forklift that carries a pallet with sacks toward positive x. */
function createForklift(x: number, z: number): Parts {
    return [
        block(YELLOW, [0.36, 0.17, 0.27], [x, 0.17, z]),
        block(DARK, [0.11, 0.2, 0.27], [x - 0.2, 0.19, z]),
        // Seat and the guard above the driver.
        box(DARK, [0.08, 0.1, 0.12], [x - 0.08, 0.31, z]),
        ...[-0.11, 0.11].flatMap((dz) =>
            [-0.13, 0.08].map((dx) =>
                box(DARK, [0.018, 0.27, 0.018], [x + dx, 0.39, z + dz]),
            ),
        ),
        box(YELLOW, [0.27, 0.025, 0.26], [x - 0.025, 0.53, z]),
        box(
            sceneColors.serviceVehicleBeacon,
            [0.04, 0.035, 0.04],
            [x - 0.1, 0.56, z],
        ),
        ...[-1, 1].flatMap((side) => [
            cylinder(DARK, 0.085, 0.06, [x + 0.11, 0.085, z + side * 0.14], 10),
            cylinder(
                DARK,
                0.065,
                0.055,
                [x - 0.13, 0.065, z + side * 0.13],
                10,
            ),
            cylinder(
                METAL,
                0.035,
                0.066,
                [x + 0.11, 0.085, z + side * 0.14],
                8,
            ),
            // Mast and fork.
            box(DARK, [0.025, 0.56, 0.025], [x + 0.2, 0.32, z + side * 0.09]),
            box(METAL, [0.24, 0.018, 0.035], [x + 0.32, 0.05, z + side * 0.07]),
        ]),
        box(DARK, [0.025, 0.03, 0.21], [x + 0.2, 0.58, z]),
        box(WOOD, [0.2, 0.05, 0.26], [x + 0.35, 0.085, z]),
        block(CREAM, [0.18, 0.07, 0.22], [x + 0.35, 0.145, z], 0, 0.028),
        block(CREAM, [0.18, 0.07, 0.22], [x + 0.35, 0.215, z], 0, 0.028),
    ];
}

/** A bundle of round fence posts and pipes. */
function createPosts(x: number, z: number): Parts {
    return [
        ...[-0.13, 0.13].map((dz) =>
            box(WOOD_DARK, [0.2, 0.035, 0.05], [x, 0.02, z + dz]),
        ),
        ...[-0.06, 0, 0.06].map((dx) =>
            cylinder(WOOD, 0.028, 0.56, [x + dx, 0.065, z], 8, 'z'),
        ),
        ...[-0.03, 0.03].map((dx) =>
            cylinder(WOOD, 0.028, 0.56, [x + dx, 0.115, z], 8, 'z'),
        ),
        cylinder(WOOD, 0.028, 0.56, [x, 0.165, z], 8, 'z'),
    ];
}
