import type { BufferGeometry } from 'three';
import {
    block,
    box,
    cylinder,
    getModelDetail,
} from '#/scene/models/modelParts';
import { createPanel, flat } from '#/scene/scenery/groundGeometry';
import { measure } from '#/scene/scenery/localBusinessParts';
import {
    DETACHED_HOUSE_FENCE,
    type DetachedHouseSite,
} from '#/scenery/detachedHouseLayout';
import type { SiteArea } from '#/scenery/siteArea';
import { sceneColors } from '#/shared/theme/colors';

/* The lot of a detached house: paved ways, a patio, a fence, and a mailbox. */

type Parts = readonly BufferGeometry[];

const {
    sceneryFrame: FRAME,
    sceneryTrim: TRIM,
    sceneryWalk: WALK,
    sceneryWalkJoint: JOINT,
    sceneryWood: WOOD,
    sceneryWoodDark: WOOD_DARK,
    serviceMetal: METAL,
} = sceneColors;

const JOINT_Y: number = 0.026;
const JOINT_SPACING: number = 0.42;
const POST_SPACING: number = 0.56;
const PICKET_SPACING: number = 0.075;

/** Chooses the look of the fence. */
export type FenceKind = 'boards' | 'none' | 'pickets';

/** Creates the driveway, the walk to the door, and the patio of a house. */
export function createHousePaving({
    driveway,
    patio,
    walk,
}: DetachedHouseSite): Parts {
    return [driveway, walk, patio].flatMap(createSlab);
}

/** Creates a slab of concrete with its expansion joints. */
function createSlab(area: SiteArea): Parts {
    const { depth, width, x, z } = measure(area);
    const count: number = Math.max(Math.round(depth / JOINT_SPACING), 1);

    return [
        flat(WALK, [width, depth], [x, z]),
        ...(getModelDetail() > 0
            ? []
            : Array.from({ length: count - 1 }, (_, index) =>
                  createPanel(
                      JOINT,
                      [width, 0.008],
                      [x, JOINT_Y, area.front + ((index + 1) * depth) / count],
                  ),
              )),
    ];
}

/** Creates the fence on three sides of the back yard. */
export function createHouseFence(kind: FenceKind): Parts {
    if (kind === 'none') return [];
    const { back, front, left, right } = DETACHED_HOUSE_FENCE;
    const sideLength: number = back - front;
    const middle: number = (front + back) / 2;

    return [
        ...createFenceRun(kind, right - left).map((part) =>
            part.translate(0, 0, back),
        ),
        ...[left, right].flatMap((x) =>
            createFenceRun(kind, sideLength).map((part) =>
                part.rotateY(Math.PI / 2).translate(x, 0, middle),
            ),
        ),
    ];
}

/** Creates a straight fence along x around the origin. */
function createFenceRun(kind: FenceKind, length: number): Parts {
    const isPicket: boolean = kind === 'pickets';
    const height: number = isPicket ? 0.19 : 0.27;
    const color: string = isPicket ? TRIM : WOOD;
    const postCount: number = Math.round(length / POST_SPACING);
    const pickets: number = Math.round(length / PICKET_SPACING);
    // Single pickets are too thin to show from far away.
    const isDetailed: boolean = getModelDetail() === 0;

    return [
        ...Array.from({ length: postCount + 1 }, (_, index) =>
            block(
                isPicket ? TRIM : WOOD_DARK,
                [0.04, height + 0.03, 0.04],
                [(index / postCount - 0.5) * length, (height + 0.03) / 2, 0],
            ),
        ),
        ...(isPicket && isDetailed
            ? [
                  ...[0.055, 0.14].map((y) =>
                      box(color, [length, 0.02, 0.014], [0, y, 0.008]),
                  ),
                  ...Array.from({ length: pickets }, (_, index) =>
                      box(
                          color,
                          [0.034, height - 0.02, 0.01],
                          [
                              ((index + 0.5) / pickets - 0.5) * length,
                              height / 2 + 0.005,
                              -0.004,
                          ],
                      ),
                  ),
              ]
            : [
                  box(
                      color,
                      [length, height - 0.03, 0.018],
                      [0, height / 2 + 0.005, 0],
                  ),
                  box(
                      isPicket ? TRIM : WOOD_DARK,
                      [length, 0.02, 0.034],
                      [0, height, 0],
                  ),
                  ...(isDetailed
                      ? Array.from({ length: pickets }, (_, index) =>
                            box(
                                WOOD_DARK,
                                [0.006, height - 0.05, 0.021],
                                [
                                    ((index + 0.5) / pickets - 0.5) * length,
                                    height / 2,
                                    0,
                                ],
                            ),
                        )
                      : []),
              ]),
    ];
}

/** Creates a mailbox on a post beside the driveway. */
export function createMailbox(
    { driveway }: DetachedHouseSite,
    color: string,
): Parts {
    const x: number = driveway.left - 0.13;
    const z: number = driveway.front + 0.1;

    return [
        block(WOOD_DARK, [0.03, 0.2, 0.03], [x, 0.1, z]),
        block(color, [0.065, 0.065, 0.12], [x, 0.225, z]),
        box(METAL, [0.05, 0.045, 0.124], [x, 0.222, z]),
        box(
            sceneColors.sceneryCanvasRed,
            [0.01, 0.05, 0.02],
            [x + 0.038, 0.25, z],
        ),
    ];
}

/** Creates a table with chairs and a parasol, and a grill. */
export function createPatioFurniture(
    { patio }: DetachedHouseSite,
    canvas: string,
): Parts {
    const { x, z } = measure(patio);
    const tableX: number = x - 0.18;

    return [
        cylinder(TRIM, 0.15, 0.02, [tableX, 0.155, z], 14, 'y'),
        cylinder(FRAME, 0.012, 0.44, [tableX, 0.24, z], 6, 'y'),
        cylinder(canvas, 0.3, 0.1, [tableX, 0.47, z], 8, 'y', 0.02),
        ...[0, 1, 2, 3].flatMap((index) => {
            const angle: number = (index + 0.5) * (Math.PI / 2);
            const chairX: number = tableX + Math.cos(angle) * 0.25;
            const chairZ: number = z + Math.sin(angle) * 0.25;

            return [
                block(WOOD, [0.09, 0.02, 0.09], [chairX, 0.1, chairZ]),
                box(WOOD_DARK, [0.07, 0.08, 0.07], [chairX, 0.055, chairZ]),
            ];
        }),
        block(FRAME, [0.17, 0.09, 0.11], [patio.right - 0.16, 0.19, z]),
        box(METAL, [0.13, 0.13, 0.08], [patio.right - 0.16, 0.085, z]),
    ];
}
