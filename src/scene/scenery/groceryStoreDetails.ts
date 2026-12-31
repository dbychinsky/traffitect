import type { BufferGeometry } from 'three';
import {
    block,
    box,
    cylinder,
    getModelDetail,
} from '#/scene/models/modelParts';
import { createLettering } from '#/scene/scenery/signLettering';
import { flat } from '#/scene/scenery/groundGeometry';
import type { BusinessArea } from '#/scenery/localBusinessLayout';
import { sceneColors } from '#/shared/theme/colors';

type Parts = readonly BufferGeometry[];

/** Creates the store's light sign with a small basket of produce. */
export function createGrocerySign(name: string): Parts {
    return [
        block(
            sceneColors.sceneryCanvasGreen,
            [1.04, 0.2, 0.04],
            [0, 0.86, -0.035],
        ),
        box(sceneColors.sceneryTrim, [0.98, 0.15, 0.045], [0, 0.86, -0.045]),
        ...createLettering(
            name,
            [-0.08, 0.86, -0.074],
            0.65,
            sceneColors.sceneryWoodDark,
        ),
        box(
            sceneColors.sceneryWood,
            [0.17, 0.06, 0.016],
            [0.36, 0.835, -0.076],
        ),
        ...[-0.05, 0, 0.05].map((offset, index) =>
            cylinder(
                [
                    sceneColors.foliageMapleRed,
                    sceneColors.sceneryCropGold,
                    sceneColors.foliageDark,
                ][index],
                0.032,
                0.016,
                [0.36 + offset, 0.885, -0.08],
                8,
                'z',
            ),
        ),
    ];
}

/** Creates nested shopping carts and their shelter on the parking-side walkway. */
export function createGroceryCartShelter(x: number): Parts {
    return [
        block(
            sceneColors.sceneryCanvasGreen,
            [0.75, 0.04, 0.29],
            [x, 0.55, -0.15],
        ),
        ...[-0.33, 0.33].map((offset) =>
            box(
                sceneColors.serviceMetal,
                [0.035, 0.46, 0.035],
                [x + offset, 0.3, -0.27],
            ),
        ),
        ...[-0.18, 0, 0.18].flatMap((offset) => createCart(x + offset)),
    ];
}

function createCart(x: number): Parts {
    const color: string = sceneColors.serviceMetal;
    return [
        box(color, [0.13, 0.025, 0.16], [x, 0.14, -0.15]),
        ...[-0.06, 0.06].map((offset) =>
            box(color, [0.016, 0.11, 0.16], [x + offset, 0.2, -0.15]),
        ),
        ...[-0.22, -0.08].map((z) =>
            box(color, [0.13, 0.016, 0.016], [x, 0.25, z]),
        ),
        box(color, [0.14, 0.018, 0.018], [x, 0.26, -0.23]),
        box(sceneColors.sceneryWoodDark, [0.14, 0.02, 0.025], [x, 0.29, -0.27]),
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
        block(
            sceneColors.serviceMetal,
            [1.3, 0.04, 0.3],
            [x, 0.66, back + 0.15],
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
                sceneColors.policeFascia,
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

/**
 * Creates the crossing to the rear doors, and a bench, flower tubs, and bollards
 * on the walk before them.
 */
export function createGroceryEntranceYard(
    doorX: number,
    walk: BusinessArea,
    crossingEnd: number,
): Parts {
    const stripeCount: number = 5;
    const step: number = (crossingEnd - walk.back) / stripeCount;
    const benchX: number = doorX + 1.2;
    const benchZ: number = walk.front + 0.1;

    return [
        ...Array.from({ length: stripeCount }, (_, index) =>
            flat(
                sceneColors.roadMarking,
                [0.42, step * 0.5],
                [doorX, walk.back + (index + 0.5) * step],
                'detail',
            ),
        ),
        ...[-0.45, -0.3, 0.3, 0.45].map((offset) =>
            cylinder(
                sceneColors.serviceMetal,
                0.022,
                0.17,
                [doorX + offset, 0.135, walk.back - 0.05],
                8,
                'y',
            ),
        ),
        block(
            sceneColors.sceneryWood,
            [0.36, 0.03, 0.12],
            [benchX, 0.16, benchZ],
        ),
        box(
            sceneColors.sceneryWood,
            [0.36, 0.09, 0.025],
            [benchX, 0.24, benchZ - 0.06],
        ),
        ...[-0.14, 0.14].map((offset) =>
            box(
                sceneColors.serviceMetal,
                [0.025, 0.09, 0.1],
                [benchX + offset, 0.11, benchZ],
            ),
        ),
        ...[
            { bloom: sceneColors.foliageMapleRed, x: doorX - 0.68 },
            { bloom: sceneColors.sceneryCropGold, x: doorX + 0.68 },
        ].flatMap(({ bloom, x }) => [
            cylinder(
                sceneColors.sceneryWoodDark,
                0.085,
                0.1,
                [x, 0.11, walk.front + 0.14],
                10,
                'y',
            ),
            cylinder(
                sceneColors.foliageDark,
                0.072,
                0.05,
                [x, 0.18, walk.front + 0.14],
                10,
                'y',
            ),
            ...[-0.03, 0.03].map((offset) =>
                box(
                    bloom,
                    [0.035, 0.035, 0.035],
                    [x + offset, 0.22, walk.front + 0.14 + offset],
                ),
            ),
        ]),
    ];
}
