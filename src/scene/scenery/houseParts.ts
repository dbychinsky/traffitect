import type { BufferGeometry } from 'three';
import { block, box, getModelDetail } from '#/scene/models/modelParts';
import { createWindow } from '#/scene/scenery/buildingWindows';
import type { FenceKind } from '#/scene/scenery/detachedHouseYard';
import { createWalls, measure } from '#/scene/scenery/localBusinessParts';
import {
    createGableWall,
    createPitchedRoof,
    type PitchedRoof,
} from '#/scene/scenery/pitchedRoofs';
import {
    createWallLamp,
    placeOnWall,
} from '#/scene/scenery/shoppingCenterFacade';
import type { SiteArea } from '#/scenery/siteArea';
import { sceneColors } from '#/shared/theme/colors';

/*
 * Parts that the detached houses share: sided walls, porches, windows with
 * shutters, front doors, and garages with a gable over their gate.
 */

type Parts = readonly BufferGeometry[];

const {
    sceneryConcrete: CONCRETE,
    sceneryFrame: FRAME,
    sceneryGlass: GLASS,
    sceneryTrim: TRIM,
} = sceneColors;

/** Contains the colours that distinguish the houses of a street. */
export interface HouseStyle {
    readonly base: string;
    readonly canvas: string;
    readonly door: string;
    readonly fence: FenceKind;
    readonly roof: string;
    readonly shutter: string;
    readonly wall: string;
}

export const SIDING_SPACING: number = 0.075;
export const PORCH_FLOOR: number = 0.07;
export const BASE_HEIGHT: number = 0.13;
export const TALL_EAVES: number = 1.08;
export const LOW_EAVES: number = 0.58;
export const WINDOW_SIZE: readonly [width: number, height: number] = [
    0.25, 0.27,
];

/** Changes the size of a garage and the side of its window. */
export interface GarageShape {
    readonly eaves?: number;
    readonly gateWidth?: number;
    readonly rise?: number;
    readonly windowSide?: 'left' | 'right';
}

/** Creates walls on a base of stone with the lines of horizontal siding. */
export function createSidedWalls(
    area: SiteArea,
    height: number,
    { base, wall }: HouseStyle,
): Parts {
    const { depth, width, x, z } = measure(area);
    // The shade under a board is too thin to show from far away.
    const count: number =
        getModelDetail() === 0
            ? Math.floor((height - BASE_HEIGHT) / SIDING_SPACING)
            : 0;

    return [
        ...createWalls(area, height + 0.02, wall, {
            color: base,
            height: BASE_HEIGHT,
        }),
        ...Array.from({ length: count }, (_, index) =>
            box(
                wall,
                [width + 0.014, 0.05, depth + 0.014],
                [x, BASE_HEIGHT + 0.045 + index * SIDING_SPACING, z],
            ),
        ),
        // Light boards close the corners.
        ...[area.left, area.right].flatMap((cornerX) =>
            [area.front, area.back].map((cornerZ) =>
                block(
                    TRIM,
                    [0.055, height - BASE_HEIGHT, 0.055],
                    [cornerX, (height + BASE_HEIGHT) / 2, cornerZ],
                ),
            ),
        ),
    ];
}

/** Creates a small roof with its wall that stands across the main roof. */
export function createCrossGable(
    { roof, wall }: HouseStyle,
    shape: Pick<PitchedRoof, 'center' | 'eaves' | 'length' | 'rise' | 'span'>,
): Parts {
    const pitched: PitchedRoof = {
        ...shape,
        axis: 'z',
        color: roof,
        finish: 'shingles',
    };

    return [
        ...createPitchedRoof(pitched),
        createGableWall(wall, pitched, shape.length - 0.12),
    ];
}

/** Creates a window with a sill between two shutters. */
export function createHouseWindow(
    x: number,
    y: number,
    { shutter }: HouseStyle,
): Parts {
    const [width, height] = WINDOW_SIZE;

    return [
        ...createWindow([x, y, 0], 'street', WINDOW_SIZE),
        box(TRIM, [width, 0.016, 0.052], [x, y + 0.02, 0]),
        block(
            TRIM,
            [width + 0.09, 0.028, 0.07],
            [x, y - height / 2 - 0.03, -0.01],
        ),
        ...[-1, 1].map((side) =>
            box(
                shutter,
                [0.085, height + 0.05, 0.03],
                [x + side * (width / 2 + 0.075), y, 0],
            ),
        ),
    ];
}

/** Creates a panelled door with narrow windows beside it and a lamp. */
export function createFrontDoor(x: number, { door }: HouseStyle): Parts {
    const y: number = PORCH_FLOOR + 0.2;

    return [
        box(TRIM, [0.4, 0.47, 0.03], [x, y + 0.015, 0]),
        block(door, [0.2, 0.39, 0.05], [x, y, 0]),
        ...[-0.045, 0.045].flatMap((panelX) =>
            [0.08, -0.09].map((panelY) =>
                box(
                    FRAME,
                    [0.055, 0.1, 0.003],
                    [x + panelX, y + panelY, -0.0255],
                ),
            ),
        ),
        ...[-0.145, 0.145].map((side) =>
            box(GLASS, [0.045, 0.33, 0.04], [x + side, y + 0.02, 0]),
        ),
        box(
            sceneColors.sceneryCropGold,
            [0.018, 0.018, 0.07],
            [x + 0.075, y - 0.01, 0],
        ),
        ...createWallLamp(x + 0.27, 0.36),
    ];
}

/** Creates a porch with white posts under a roof that falls to the street. */
export function createPorch(
    area: SiteArea,
    { roof }: HouseStyle,
    doorX: number,
    [backY, frontY]: readonly [backY: number, frontY: number],
    postCount: number,
): Parts {
    const { depth, width, x, z } = measure(area);
    const fall: number = backY - frontY;
    const reach: number = depth + 0.07;
    const pitch: number = Math.atan2(fall, reach);
    const run: number = Math.hypot(fall, reach);
    const postZ: number = area.front + 0.05;
    const posts: readonly number[] = Array.from(
        { length: postCount },
        (_, index) =>
            area.left + 0.05 + (index * (width - 0.1)) / (postCount - 1),
    );

    return [
        block(CONCRETE, [width, PORCH_FLOOR, depth], [x, PORCH_FLOOR / 2, z]),
        block(CONCRETE, [0.36, 0.036, 0.1], [doorX, 0.018, area.front - 0.04]),
        ...[
            block(roof, [width + 0.08, 0.034, run], [0, 0.017, 0]),
            ...Array.from(
                { length: getModelDetail() === 0 ? 3 : 0 },
                (_, row) =>
                    box(roof, [width + 0.08, 0.01, run / 3 + 0.004], [0, 0, 0])
                        .rotateX(0.09)
                        .translate(0, 0.038, ((row + 0.5) / 3 - 0.5) * run),
            ),
            block(TRIM, [width + 0.1, 0.055, 0.026], [0, 0.005, -run / 2]),
        ].map((part) =>
            part
                .rotateX(-pitch)
                .translate(x, (backY + frontY) / 2, area.back - reach / 2),
        ),
        block(TRIM, [width, 0.045, 0.045], [x, frontY - 0.02, postZ]),
        ...posts.flatMap((postX) => [
            block(
                TRIM,
                [0.05, frontY - PORCH_FLOOR - 0.03, 0.05],
                [postX, (frontY + PORCH_FLOOR) / 2 - 0.01, postZ],
            ),
            block(
                TRIM,
                [0.075, 0.03, 0.075],
                [postX, PORCH_FLOOR + 0.02, postZ],
            ),
        ]),
        // The railing leaves the way to the door open.
        ...posts.slice(1).flatMap((postX, index) => {
            const from: number = posts[index];
            const isOpen: boolean = postX > doorX - 0.12 && from < doorX + 0.12;

            return isOpen ? [] : createRailing(from, postX, postZ);
        }),
    ];
}

export function createRailing(from: number, to: number, z: number): Parts {
    const count: number =
        getModelDetail() === 0 ? Math.round((to - from) / 0.06) : 0;
    const x: number = (from + to) / 2;

    return [
        box(TRIM, [to - from, 0.022, 0.03], [x, 0.22, z]),
        box(TRIM, [to - from, 0.016, 0.02], [x, 0.1, z]),
        ...Array.from({ length: count }, (_, index) =>
            box(
                TRIM,
                [0.012, 0.11, 0.012],
                [from + ((index + 0.5) * (to - from)) / count, 0.16, z],
            ),
        ),
    ];
}

/** Creates a garage whose gable and gate face the street. */
export function createGarage(
    garage: SiteArea,
    style: HouseStyle,
    {
        eaves = 0.56,
        gateWidth = 1.08,
        rise = 0.44,
        windowSide = 'right',
    }: GarageShape = {},
): Parts {
    const { depth, width, x, z } = measure(garage);
    const roof: PitchedRoof = {
        axis: 'z',
        center: [x, z],
        color: style.roof,
        eaves,
        finish: 'shingles',
        length: depth + 0.16,
        rise,
        span: width + 0.16,
    };
    const panelCount: number = 4;

    return [
        ...createSidedWalls(garage, eaves, style),
        ...createPitchedRoof(roof),
        createGableWall(style.wall, roof, depth),
        ...placeOnWall(
            [
                box(TRIM, [gateWidth + 0.1, 0.46, 0.03], [0, 0.23, 0]),
                box(TRIM, [gateWidth, 0.42, 0.045], [0, 0.21, 0]),
                ...Array.from({ length: panelCount - 1 }, (_, index) =>
                    box(
                        CONCRETE,
                        [gateWidth, 0.01, 0.049],
                        [0, ((index + 1) * 0.42) / panelCount, 0],
                    ),
                ),
                ...[-1.5, -0.5, 0.5, 1.5].map((pane) =>
                    box(
                        GLASS,
                        [gateWidth / 4 - 0.07, 0.055, 0.052],
                        [(pane * gateWidth) / 4, 0.367, 0],
                    ),
                ),
                // A narrow garage has no wall beside its gate for lamps.
                ...(width - gateWidth < 0.2
                    ? []
                    : [-1, 1].flatMap((side) =>
                          createWallLamp(side * (gateWidth / 2 + 0.08), 0.4),
                      )),
                // A vent of slats closes the gable.
                box(TRIM, [0.2, 0.14, 0.02], [0, eaves + 0.16, 0]),
                ...[-0.035, 0, 0.035].map((offset) =>
                    box(
                        FRAME,
                        [0.15, 0.014, 0.03],
                        [0, eaves + 0.16 + offset, 0],
                    ),
                ),
            ],
            'front',
            [x, garage.front],
        ),
        ...createWindow([garage[windowSide], 0.33, z], 'side', WINDOW_SIZE),
    ];
}
