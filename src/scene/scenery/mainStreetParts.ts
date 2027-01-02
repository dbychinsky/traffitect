import type { BufferGeometry } from 'three';
import { block, box, cylinder } from '#/scene/models/modelParts';
import { createReflections } from '#/scene/scenery/buildingWindows';
import { createPottedPlant } from '#/scene/scenery/plants/plantGeometry';
import { getGoods, type GoodsKind } from '#/scene/scenery/shopGoods';
import { createShopDoor, createShopWindow } from '#/scene/scenery/shopWindows';
import type { SiteArea } from '#/scenery/siteArea';
import { sceneColors } from '#/shared/theme/colors';

/*
 * Parts of the houses of a main street: shop fronts of wood below, tall windows
 * for offices above, and cornices in several steps. Parts of a wall are built on
 * a wall that faces negative z at zero.
 */

type Parts = readonly BufferGeometry[];

const {
    sceneryConcrete: STONE,
    sceneryFrame: FRAME,
    sceneryGlass: GLASS,
    sceneryTrim: TRIM,
    sceneryWood: WOOD,
    vehicleFront: LIGHT,
} = sceneColors;

/** One step of a cornice, from its middle height. */
export interface CorniceStep {
    readonly color: string;
    readonly height: number;
    /** Distance from the wall. */
    readonly reach: number;
    readonly y: number;
}

/** Creates bands around an area. */
export function createCornice(
    { back, front, left, right }: SiteArea,
    steps: readonly CorniceStep[],
): Parts {
    return steps.map(({ color, height, reach, y }) =>
        block(
            color,
            [right - left + reach * 2, height, back - front + reach * 2],
            [(left + right) / 2, y, (front + back) / 2],
        ),
    );
}

/** Describes a window of the upper storey. */
export interface UpperWindow {
    readonly frame: string;
    readonly hasFlowers?: boolean;
    readonly head: 'arch' | 'flat' | 'keystone';
    readonly shutters?: string;
    readonly size: readonly [width: number, height: number];
    readonly x: number;
    /** Middle of the rectangular part. */
    readonly y: number;
}

/** Creates a tall window with a sill and a head of stone. */
export function createUpperWindow({
    frame,
    hasFlowers = false,
    head,
    shutters,
    size: [width, height],
    x,
    y,
}: UpperWindow): Parts {
    const top: number = y + height / 2;
    const radius: number = width / 2;

    return [
        ...(head === 'arch'
            ? [
                  cylinder(STONE, radius + 0.055, 0.05, [x, top, 0], 20),
                  cylinder(frame, radius + 0.02, 0.064, [x, top, 0], 20),
                  cylinder(GLASS, radius - 0.008, 0.074, [x, top, 0], 20),
                  box(frame, [0.014, radius, 0.082], [x, top + radius / 2, 0]),
              ]
            : [
                  block(STONE, [width + 0.14, 0.05, 0.07], [x, top + 0.04, 0]),
                  ...(head === 'keystone'
                      ? [block(TRIM, [0.055, 0.075, 0.09], [x, top + 0.044, 0])]
                      : []),
              ]),
        box(frame, [width + 0.04, height + 0.04, 0.064], [x, y, 0]),
        box(GLASS, [width - 0.01, height - 0.01, 0.074], [x, y, 0]),
        ...createReflections([width, height * 0.8])
            .slice(0, 1)
            .map((part) => part.scale(1, 1, 1.5).translate(x, y, 0)),
        box(frame, [0.014, height, 0.082], [x, y, 0]),
        box(frame, [width, 0.016, 0.082], [x, y + height * 0.12, 0]),
        block(STONE, [width + 0.11, 0.032, 0.1], [x, y - height / 2 - 0.03, 0]),
        ...(shutters === undefined
            ? []
            : [-1, 1].flatMap((side) => {
                  const shutterX: number = x + side * (width / 2 + 0.065);

                  return [
                      box(
                          shutters,
                          [0.075, height + 0.03, 0.045],
                          [shutterX, y, 0],
                      ),
                      ...[-0.25, 0.25].map((share) =>
                          box(
                              FRAME,
                              [0.045, height * 0.36, 0.05],
                              [shutterX, y + share * height, 0],
                          ),
                      ),
                  ];
              })),
        ...(hasFlowers ? createWindowBox(x, y - height / 2 - 0.03, width) : []),
    ];
}

/** Creates a box with flowers on brackets below an upper window. */
function createWindowBox(x: number, y: number, width: number): Parts {
    return [
        block(WOOD, [width, 0.05, 0.07], [x, y + 0.015, -0.075]),
        ...[-0.27, 0.27].flatMap((share, index) =>
            createPottedPlant(
                [x + share * width, y + 0.065, -0.078],
                [width * 0.56, 0.075, 0.09],
                sceneColors.leafShrub,
                index === 0 ? sceneColors.blossomPink : undefined,
            ),
        ),
    ];
}

/** Describes the lower storey of a shop. */
export interface ShopFront {
    readonly door: string;
    readonly doorSide: -1 | 1;
    readonly frame: string;
    readonly goods: GoodsKind;
    /** Painted wood around the glass. */
    readonly panel: string;
    readonly width: number;
    readonly x: number;
}

/** Creates a wide window with a door in one frame of painted wood. */
export function createShopFront({
    door,
    doorSide,
    frame,
    goods,
    panel,
    width,
    x,
}: ShopFront): Parts {
    const doorWidth: number = 0.21;
    const windowWidth: number = width - doorWidth - 0.24;
    const windowX: number = x - (doorSide * (doorWidth + 0.09)) / 2;
    const top: number = 0.615;

    return [
        box(panel, [width, top - 0.05, 0.036], [x, 0.05 + (top - 0.05) / 2, 0]),
        ...createShopWindow({
            bottom: 0.19,
            frame,
            goods: getGoods(goods),
            height: 0.36,
            room: LIGHT,
            sill: TRIM,
            width: windowWidth,
            x: windowX,
        }),
        // Low panels below the glass.
        ...[-0.25, 0.25].map((share) =>
            box(
                frame,
                [windowWidth * 0.44, 0.06, 0.05],
                [windowX + share * windowWidth, 0.105, 0],
            ),
        ),
        ...createShopDoor({
            color: door,
            frame,
            room: LIGHT,
            width: doorWidth,
            x: x + (doorSide * (windowWidth + 0.11)) / 2,
        }),
    ];
}

/** Creates a flat pillar of stone with a foot and a head. */
export function createPilaster(
    color: string,
    x: number,
    [bottom, top]: readonly [bottom: number, top: number],
    width: number = 0.1,
): Parts {
    return [
        box(color, [width, top - bottom, 0.08], [x, (bottom + top) / 2, 0]),
        block(STONE, [width + 0.035, 0.09, 0.11], [x, bottom + 0.045, 0]),
        block(STONE, [width + 0.035, 0.04, 0.11], [x, top - 0.02, 0]),
    ];
}
