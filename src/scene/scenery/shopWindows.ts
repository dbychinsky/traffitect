import { Color, type BufferGeometry } from 'three';
import { block, box, getModelDetail } from '#/scene/models/modelParts';
import { createReflections } from '#/scene/scenery/buildingWindows';
import {
    flatBox,
    flatDisc,
    flatShape,
    type FlatPoint,
} from '#/scene/scenery/flatParts';
import { sceneColors } from '#/shared/theme/colors';

/*
 * Shop windows and doors on a wall that faces negative z at zero. Near the
 * camera a window shows what the shop sells.
 */

type Parts = readonly BufferGeometry[];

const {
    sceneryConcrete: STONE,
    sceneryFrame: FRAME,
    sceneryGlass: GLASS,
    sceneryWoodDark: WOOD_DARK,
    serviceMetal: METAL,
    vehicleFront: LIGHT,
} = sceneColors;

/** Share of glass in the colour of things behind it. */
const GLASS_TINT: number = 0.22;
/** Share of glass in the colour of the room behind it. */
const ROOM_TINT: number = 0.55;
const PANE_WIDTH: number = 0.24;
const GLASS_FRONT: number = -0.03;
/** Distance between two layers of goods. */
const LAYER: number = 0.002;
const BAR_DEPTH: number = 0.088;
const DOOR_BOTTOM: number = 0.06;

/** Places goods behind the glass; points start at the lower middle. */
export interface WindowStage {
    readonly height: number;
    readonly width: number;
    readonly box: (
        color: string,
        size: readonly [width: number, height: number],
        point: FlatPoint,
        layer?: number,
        turnRadians?: number,
    ) => BufferGeometry;
    readonly disc: (
        color: string,
        radius: number,
        point: FlatPoint,
        layer?: number,
        stretch?: number,
    ) => BufferGeometry;
    readonly shape: (
        color: string,
        outline: readonly FlatPoint[],
        point: FlatPoint,
        layer?: number,
    ) => BufferGeometry;
}

/** Creates the goods of one window. */
export type WindowGoods = (stage: WindowStage) => Parts;

/** Describes a shop window. */
export interface ShopWindow {
    readonly bottom?: number;
    readonly frame?: string;
    readonly goods?: WindowGoods;
    readonly height?: number;
    /** Colour of the lit room behind the glass. */
    readonly room?: string;
    /** Material of the sill, or none for glass down to the walk. */
    readonly sill?: string | null;
    readonly width: number;
    readonly x: number;
}

function mixWithGlass(color: string, share: number): string {
    return `#${new Color(color).lerp(new Color(GLASS), share).getHexString()}`;
}

/** Creates a window with bars, a transom, a sill, and goods. */
export function createShopWindow({
    bottom = 0.15,
    frame = FRAME,
    goods,
    height = 0.38,
    room = GLASS,
    sill = STONE,
    width,
    x,
}: ShopWindow): Parts {
    const y: number = bottom + height / 2;
    const paneCount: number = Math.max(Math.round(width / PANE_WIDTH), 1);
    const pane: number = width / paneCount;
    const hasGoods: boolean = goods !== undefined && getModelDetail() === 0;

    return [
        box(frame, [width + 0.05, height + 0.05, 0.05], [x, y, 0]),
        box(
            mixWithGlass(room, ROOM_TINT),
            [width, height, -GLASS_FRONT * 2],
            [x, y, 0],
        ),
        ...(hasGoods && goods !== undefined
            ? goods(createStage(x, bottom, width, height))
            : createReflections([pane, height * 0.7])
                  .slice(0, 1)
                  .map((part) => part.scale(1, 1, 1.3).translate(x, y, 0))),
        ...(getModelDetail() === 0
            ? [
                  flatBox(LIGHT, [width - 0.06, 0.016]).translate(
                      x,
                      bottom + height - 0.02,
                      GLASS_FRONT - LAYER * 6,
                  ),
              ]
            : []),
        ...Array.from({ length: paneCount - 1 }, (_, index) =>
            box(
                frame,
                [0.016, height, BAR_DEPTH],
                [x - width / 2 + (index + 1) * pane, y, 0],
            ),
        ),
        box(frame, [width, 0.015, BAR_DEPTH], [x, bottom + height * 0.8, 0]),
        ...(sill === null
            ? []
            : [
                  block(
                      sill,
                      [width + 0.1, 0.034, 0.1],
                      [x, bottom - 0.038, -0.01],
                  ),
              ]),
    ];
}

function createStage(
    x: number,
    bottom: number,
    width: number,
    height: number,
): WindowStage {
    const place = (part: BufferGeometry, layer: number): BufferGeometry =>
        part.translate(x, bottom, GLASS_FRONT - LAYER * layer);

    return {
        height,
        width,
        box: (color, size, point, layer = 1, turnRadians = 0) =>
            place(
                flatBox(
                    mixWithGlass(color, GLASS_TINT),
                    size,
                    point,
                    turnRadians,
                ),
                layer,
            ),
        disc: (color, radius, point, layer = 1, stretch = 1) =>
            place(
                flatDisc(mixWithGlass(color, GLASS_TINT), radius, point, {
                    segments: 10,
                    stretch,
                }),
                layer,
            ),
        shape: (color, outline, [right, up], layer = 1) =>
            place(
                flatShape(
                    mixWithGlass(color, GLASS_TINT),
                    outline.map(
                        ([fromRight, fromUp]) =>
                            [right + fromRight, up + fromUp] as const,
                    ),
                ),
                layer,
            ),
    };
}

/** Describes the door of a shop. */
export interface ShopDoor {
    /** Colour of the leaf; wood and paint differ from the window frames. */
    readonly color: string;
    readonly frame?: string;
    readonly room?: string;
    readonly width?: number;
    readonly x: number;
}

/** Creates a door with a large pane, a solid lower panel, and a transom. */
export function createShopDoor({
    color,
    frame = FRAME,
    room = GLASS,
    width = 0.23,
    x,
}: ShopDoor): Parts {
    const leafHeight: number = 0.38;
    const height: number = 0.48;
    const y: number = DOOR_BOTTOM + leafHeight / 2;
    const glass: string = mixWithGlass(room, ROOM_TINT);

    return [
        box(
            frame,
            [width + 0.06, height + 0.02, 0.05],
            [x, DOOR_BOTTOM + height / 2, 0],
        ),
        box(
            glass,
            [width, height - leafHeight - 0.03, 0.06],
            [x, DOOR_BOTTOM + (height + leafHeight) / 2, 0],
        ),
        box(color, [width, leafHeight, 0.07], [x, y, 0]),
        box(glass, [width - 0.07, leafHeight - 0.15, 0.078], [x, y + 0.045, 0]),
        box(METAL, [0.014, 0.1, 0.11], [x - width / 2 + 0.03, y + 0.01, 0]),
        box(WOOD_DARK, [width, 0.008, 0.14], [x, DOOR_BOTTOM + 0.005, -0.12]),
    ];
}
