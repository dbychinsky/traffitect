import type { BufferGeometry } from 'three';
import { createLodModel, type LodModel } from '#/scene/lod/lodModel';
import {
    assembleModel,
    block,
    box,
    cylinder,
    getModelDetail,
    hull,
} from '#/scene/models/modelParts';
import { sceneColors } from '#/shared/theme/colors';

/** Names the static agricultural equipment that can be displayed. */
export type AgriculturalEquipment =
    'tractor' | 'seeder' | 'trailer' | 'cultivator';

type Parts = readonly BufferGeometry[];
const models = new Map<AgriculturalEquipment, LodModel>();

const {
    roadSignRed: REFLECTOR,
    sceneryCanvasGreen: GREEN,
    sceneryCanvasRed: RED,
    sceneryCropGold: HAY,
    sceneryGlass: GLASS,
    sceneryTrim: TRIM,
    sceneryWood: WOOD,
    sceneryWoodDark: WOOD_DARK,
    serviceMetal: METAL,
    serviceVehicleBeacon: BEACON,
    serviceVehicleDark: DARK,
    serviceVehiclePaint: YELLOW,
} = sceneColors;

/** Returns the shared LOD model for a piece of agricultural equipment. */
export function getAgriculturalModel(kind: AgriculturalEquipment): LodModel {
    let model = models.get(kind);
    if (model === undefined) {
        model = createLodModel(`agricultural-${kind}`, () =>
            assembleModel(createAgriculturalParts(kind)),
        );
        models.set(kind, model);
    }
    return model;
}

/**
 * Creates the same equipment parts for inclusion in a static site model. Every
 * machine faces positive x.
 */
export function createAgriculturalParts(kind: AgriculturalEquipment): Parts {
    switch (kind) {
        case 'tractor':
            return createTractor();
        case 'seeder':
            return createSeeder();
        case 'trailer':
            return createTrailer();
        case 'cultivator':
            return createCultivator();
    }
}

/** A tire with a colored rim and a hub on an axle across the machine. */
function createWheel(
    x: number,
    z: number,
    radius: number,
    width: number,
): Parts {
    const segments: number = radius > 0.12 ? 14 : 10;

    return [
        cylinder(DARK, radius, width, [x, radius, z], segments, 'z'),
        cylinder(YELLOW, radius * 0.56, width + 0.008, [x, radius, z], 10, 'z'),
        cylinder(DARK, radius * 0.18, width + 0.02, [x, radius, z], 8, 'z'),
    ];
}

/** Treads around a large tire, only in the close model. */
function createTreads(x: number, z: number, radius: number): Parts {
    if (getModelDetail() !== 0) return [];

    return Array.from({ length: 14 }, (_, index) => {
        const angle: number = (index * Math.PI) / 7;

        return box(DARK, [0.03, 0.022, 0.105], [0, radius, 0])
            .rotateZ(angle)
            .translate(x, radius, z);
    });
}

/** A drawbar toward the front with a hitch and a stand. */
function createDrawbar(from: number, to: number, y: number): Parts {
    return [
        box(DARK, [to - from, 0.035, 0.035], [(from + to) / 2, y, 0]),
        box(METAL, [0.06, 0.025, 0.07], [to, y, 0]),
        box(METAL, [0.022, y, 0.022], [to - 0.09, y / 2, 0]),
    ];
}

function createTractor(): Parts {
    return [
        block(DARK, [0.68, 0.09, 0.17], [0.03, 0.17, 0]),
        // Hood with a grille, lamps, and an exhaust pipe.
        block(GREEN, [0.32, 0.16, 0.21], [0.2, 0.29, 0]),
        box(DARK, [0.012, 0.11, 0.15], [0.362, 0.28, 0]),
        box(METAL, [0.008, 0.012, 0.15], [0.37, 0.29, 0]),
        ...[-0.075, 0.075].map((z) =>
            box(TRIM, [0.014, 0.028, 0.035], [0.366, 0.345, z]),
        ),
        ...[-0.107, 0.107].map((z) =>
            box(DARK, [0.2, 0.05, 0.006], [0.19, 0.28, z]),
        ),
        cylinder(DARK, 0.022, 0.24, [0.15, 0.48, 0.065], 8, 'y'),
        cylinder(METAL, 0.028, 0.03, [0.15, 0.61, 0.065], 8, 'y'),
        // Cab with glass between its posts.
        block(GREEN, [0.31, 0.1, 0.27], [-0.12, 0.27, 0]),
        box(GLASS, [0.23, 0.2, 0.23], [-0.13, 0.42, 0]),
        ...[-0.245, -0.015].flatMap((x) =>
            [-0.115, 0.115].map((z) =>
                box(GREEN, [0.022, 0.21, 0.022], [x, 0.42, z]),
            ),
        ),
        block(TRIM, [0.3, 0.04, 0.29], [-0.13, 0.545, 0]),
        box(BEACON, [0.035, 0.035, 0.035], [-0.2, 0.58, 0.08]),
        ...[-1, 1].flatMap((side) => [
            // Fenders over the rear wheels.
            block(GREEN, [0.24, 0.028, 0.11], [-0.2, 0.37, side * 0.2]),
            box(GREEN, [0.028, 0.08, 0.11], [-0.075, 0.33, side * 0.2]),
            box(DARK, [0.09, 0.015, 0.05], [0.0, 0.15, side * 0.17]),
            ...createWheel(-0.2, side * 0.2, 0.17, 0.095),
            ...createTreads(-0.2, side * 0.2, 0.17),
            ...createWheel(0.27, side * 0.165, 0.095, 0.07),
        ]),
        // Front weights and the hitch at the rear.
        block(DARK, [0.05, 0.1, 0.19], [0.4, 0.17, 0]),
        box(METAL, [0.09, 0.025, 0.05], [-0.35, 0.13, 0]),
    ];
}

function createSeeder(): Parts {
    const rows: readonly number[] = [-0.2, -0.12, -0.04, 0.04, 0.12, 0.2];

    return [
        box(METAL, [0.2, 0.035, 0.54], [-0.02, 0.15, 0]),
        // A hopper that widens to its lid.
        hull(
            RED,
            { maxX: 0.05, minX: -0.07, width: 0.48, y: 0.165 },
            { maxX: 0.11, minX: -0.13, width: 0.54, y: 0.33 },
            0.012,
        ),
        block(TRIM, [0.26, 0.022, 0.56], [-0.01, 0.342, 0]),
        box(YELLOW, [0.008, 0.035, 0.4], [0.095, 0.27, 0]),
        // A tube and a disc for every furrow.
        ...rows.flatMap((z) => [
            box(DARK, [0.016, 0.11, 0.016], [-0.11, 0.11, z]),
            cylinder(METAL, 0.04, 0.012, [-0.11, 0.04, z], 10, 'z'),
            cylinder(DARK, 0.032, 0.03, [-0.21, 0.032, z], 8, 'z'),
            box(METAL, [0.11, 0.012, 0.012], [-0.16, 0.08, z]),
        ]),
        ...[-1, 1].flatMap((side) => createWheel(0, side * 0.305, 0.11, 0.055)),
        ...createDrawbar(0.05, 0.4, 0.14),
    ];
}

function createTrailer(): Parts {
    return [
        block(WOOD, [0.6, 0.04, 0.34], [0, 0.2, 0]),
        box(DARK, [0.56, 0.035, 0.18], [0, 0.165, 0]),
        // Rails along both sides and boards at the ends.
        ...[-0.165, 0.165].flatMap((z) => [
            box(GREEN, [0.6, 0.028, 0.018], [0, 0.31, z]),
            box(GREEN, [0.6, 0.028, 0.018], [0, 0.26, z]),
            ...[-0.29, -0.095, 0.095, 0.29].map((x) =>
                box(WOOD_DARK, [0.022, 0.11, 0.022], [x, 0.27, z]),
            ),
        ]),
        ...[-0.295, 0.295].map((x) =>
            box(GREEN, [0.018, 0.11, 0.34], [x, 0.27, 0]),
        ),
        // A load of bales.
        ...[-0.14, 0.09].flatMap((x) => [
            block(HAY, [0.21, 0.12, 0.27], [x, 0.285, 0]),
            box(WOOD_DARK, [0.014, 0.125, 0.275], [x, 0.285, 0]),
        ]),
        block(HAY, [0.19, 0.1, 0.24], [-0.04, 0.4, 0]),
        ...[-0.16, 0.16].flatMap((x) =>
            [-0.195, 0.195].flatMap((z) => createWheel(x, z, 0.085, 0.05)),
        ),
        ...[-0.13, 0.13].map((z) =>
            box(REFLECTOR, [0.008, 0.028, 0.045], [-0.301, 0.21, z]),
        ),
        ...createDrawbar(0.28, 0.46, 0.13),
    ];
}

function createCultivator(): Parts {
    const rows: readonly (readonly [number, readonly number[]])[] = [
        [0.08, [-0.19, 0, 0.19]],
        [-0.04, [-0.25, -0.095, 0.095, 0.25]],
        [-0.16, [-0.17, 0, 0.17]],
    ];

    return [
        ...[0.08, -0.04, -0.16].map((x) =>
            box(RED, [0.035, 0.04, 0.54], [x, 0.21, 0]),
        ),
        ...[-0.14, 0.14].map((z) =>
            box(RED, [0.34, 0.045, 0.035], [-0.03, 0.22, z]),
        ),
        // Curved tines with a shoe in the soil.
        ...(getModelDetail() === 2 ? [] : rows).flatMap(([x, places]) =>
            places.flatMap((z) => [
                box(METAL, [0.022, 0.12, 0.022], [0, -0.05, 0])
                    .rotateZ(-0.45)
                    .translate(x, 0.2, z),
                box(METAL, [0.022, 0.1, 0.022], [0, -0.04, 0])
                    .rotateZ(0.35)
                    .translate(x - 0.048, 0.105, z),
                box(DARK, [0.05, 0.014, 0.05], [x - 0.005, 0.012, z]),
            ]),
        ),
        ...[-1, 1].flatMap((side) =>
            createWheel(-0.04, side * 0.3, 0.085, 0.05),
        ),
        // Braces meet at the drawbar.
        ...[-1, 1].map((side) =>
            box(RED, [0.26, 0.03, 0.028], [0, 0, 0])
                .rotateY(side * 0.55)
                .translate(0.19, 0.2, side * 0.072),
        ),
        ...[-0.2, 0.2].map((z) =>
            box(REFLECTOR, [0.012, 0.04, 0.05], [-0.18, 0.24, z]),
        ),
        ...createDrawbar(0.28, 0.45, 0.19),
    ];
}
