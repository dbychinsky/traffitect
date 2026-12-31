import type { BufferGeometry } from 'three';
import {
    block,
    box,
    cylinder,
    getModelDetail,
} from '#/scene/models/modelParts';
import { createAwning } from '#/scene/scenery/buildingGeometry';
import { createSignBoard } from '#/scene/scenery/shoppingCenterFacade';
import type { BusinessArea } from '#/scenery/localBusinessLayout';
import { sceneColors } from '#/shared/theme/colors';

/* Parts that the buildings of small businesses share. */

type Parts = readonly BufferGeometry[];

const {
    policeFascia: DARK,
    sceneryConcrete: CONCRETE,
    serviceMetal: METAL,
} = sceneColors;

/** Returns the size and the middle of an area. */
export function measure({ back, front, left, right }: BusinessArea): {
    readonly depth: number;
    readonly width: number;
    readonly x: number;
    readonly z: number;
} {
    return {
        depth: back - front,
        width: right - left,
        x: (left + right) / 2,
        z: (front + back) / 2,
    };
}

/** Creates walls on a plinth, with another material above a height. */
export function createWalls(
    area: BusinessArea,
    height: number,
    wall: string,
    base?: { readonly color: string; readonly height: number },
): Parts {
    const { depth, width, x, z } = measure(area);

    return [
        block(wall, [width, height, depth], [x, height / 2, z]),
        block(CONCRETE, [width + 0.03, 0.09, depth + 0.03], [x, 0.08, z]),
        ...(base === undefined
            ? []
            : [
                  block(
                      base.color,
                      [width + 0.025, base.height, depth + 0.025],
                      [x, base.height / 2, z],
                  ),
                  block(
                      CONCRETE,
                      [width + 0.05, 0.025, depth + 0.05],
                      [x, base.height, z],
                  ),
              ]),
    ];
}

/**
 * Creates thin vertical ribs on a wall that faces negative z, as on metal panels
 * or wooden boards.
 */
export function createRibs(
    color: string,
    width: number,
    [bottom, top]: readonly [bottom: number, top: number],
    spacing: number,
): Parts {
    // The ribs are too thin to show from far away.
    if (getModelDetail() > 0) return [];
    const count: number = Math.floor(width / spacing);

    return Array.from({ length: count + 1 }, (_, index) =>
        box(
            color,
            [0.014, top - bottom, 0.02],
            [(index - count / 2) * spacing, (bottom + top) / 2, -0.004],
        ),
    );
}

/** Creates a board with a name that is larger than the names of a mall. */
export function createShopSign(
    text: string,
    [x, y]: readonly [x: number, y: number],
    width: number,
    scale: number,
): Parts {
    return createSignBoard([text], 0, 0, width / scale).map((part) =>
        part.scale(scale, scale, 1).translate(x, y, 0),
    );
}

/** Creates an awning of cloth with a lighter edge, before a wall at zero. */
export function createClothAwning(
    color: string,
    [x, y]: readonly [x: number, y: number],
    width: number,
    depth: number = 0.24,
): Parts {
    return [
        createAwning(color, [x, y, 0], width, depth),
        box(
            sceneColors.sceneryTrim,
            [width, 0.022, 0.012],
            [x, y - 0.035, -depth + 0.004],
        ),
    ];
}

/** Creates a roof unit with one fan. */
export function createRoofUnit(x: number, y: number, z: number): Parts {
    return [
        block(DARK, [0.38, 0.03, 0.32], [x, y + 0.015, z]),
        block(CONCRETE, [0.34, 0.16, 0.28], [x, y + 0.11, z]),
        cylinder(DARK, 0.1, 0.02, [x, y + 0.195, z], 12, 'y'),
        box(METAL, [0.28, 0.07, 0.295], [x, y + 0.11, z]),
    ];
}

/** Creates a pipe with a cap. */
export function createVent(x: number, y: number, z: number): Parts {
    return [
        cylinder(METAL, 0.035, 0.14, [x, y + 0.07, z], 8, 'y'),
        cylinder(DARK, 0.055, 0.03, [x, y + 0.15, z], 8, 'y'),
    ];
}
