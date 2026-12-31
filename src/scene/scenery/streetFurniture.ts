import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
    assembleModel,
    block,
    box,
    cylinder,
    getModelDetail,
} from '#/scene/models/modelParts';
import { createFlowers, createPanel } from '#/scene/scenery/groundGeometry';
import { sceneColors } from '#/shared/theme/colors';

type Parts = readonly BufferGeometry[];

const {
    depotRoof: BANNER,
    foliageTrunk: WOOD,
    policeFascia: DARK,
    roadSidewalkTop: PAVING,
    roadSignRed: BANNER_RED,
    sceneryTrim: LIGHT,
} = sceneColors;

/** Creates a bench on a small paved place. */
export function createBenchModel(): BufferGeometry {
    return assembleModel([
        block(PAVING, [0.46, 0.05, 0.3], [0, 0.025, 0.02]),
        ...createBench(0, 0),
    ]);
}

/** Creates a street lamp in one of two banner colours. */
export function createStreetLampModel(variant: number): BufferGeometry {
    const lamp: BufferGeometry = assembleModel(createStreetLamp(0, 0, variant));
    if (getModelDetail() < 2) return lamp;

    // From far away the post is a flat strip on each side.
    return mergeGeometries([
        lamp,
        ...[0, 1, 2, 3].map((side) =>
            createPanel(DARK, [0.045, 0.72], [0, 0, 0])
                .rotateX(Math.PI / 2)
                .rotateY((side * Math.PI) / 2)
                .translate(0, 0.38, 0),
        ),
    ]);
}

/** Creates a round bed with flowers. */
export function createFlowerBed(): BufferGeometry {
    return assembleModel(createFlowers(0, 0));
}

/** Creates parts of a bench whose back is on the side of the street. */
export function createBench(x: number, z: number): Parts {
    return [
        block(WOOD, [0.36, 0.03, 0.11], [x, 0.145, z]),
        box(DARK, [0.3, 0.075, 0.07], [x, 0.095, z]),
        block(WOOD, [0.36, 0.08, 0.022], [x, 0.21, z - 0.05]),
    ];
}

/** Creates parts of a lamp with a lantern and a coloured banner. */
export function createStreetLamp(x: number, z: number, index: number): Parts {
    // A thinner post would disappear before its head does.
    const radius: number = getModelDetail() === 0 ? 0.014 : 0.023;

    return [
        cylinder(DARK, 0.032, 0.14, [x, 0.08, z], 8, 'y', 0.02),
        cylinder(DARK, radius, 0.66, [x, 0.38, z], 6, 'y'),
        block(LIGHT, [0.075, 0.1, 0.075], [x, 0.76, z]),
        cylinder(DARK, 0.066, 0.05, [x, 0.835, z], 8, 'y', 0.012),
        box(DARK, [0.13, 0.01, 0.01], [x + 0.065, 0.65, z]),
        box(
            index % 2 === 0 ? BANNER : BANNER_RED,
            [0.1, 0.18, 0.008],
            [x + 0.075, 0.55, z],
        ),
    ];
}
