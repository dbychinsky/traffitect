import type { BufferGeometry } from 'three';
import {
    assembleModel,
    block,
    box,
    getModelDetail,
    mergeModelParts,
} from '#/scene/models/modelParts';
import { createWindow } from '#/scene/scenery/buildingWindows';
import {
    createHouseFence,
    createHousePaving,
    createMailbox,
    createPatioFurniture,
    type FenceKind,
} from '#/scene/scenery/detachedHouseYard';
import {
    createVent,
    createWalls,
    measure,
} from '#/scene/scenery/localBusinessParts';
import {
    createGableWall,
    createPitchedRoof,
    type PitchedRoof,
} from '#/scene/scenery/pitchedRoofs';
import {
    createWallLamp,
    placeOnWall,
} from '#/scene/scenery/shoppingCenterFacade';
import { createSitePlanting } from '#/scene/scenery/sitePlantingGeometry';
import {
    getDetachedHouseSite,
    type DetachedHouseSite,
} from '#/scenery/detachedHouseLayout';
import type { SiteArea } from '#/scenery/siteArea';
import { sceneColors } from '#/shared/theme/colors';

/*
 * Detached houses of a small American town: walls of horizontal siding, a porch
 * with white posts, shutters, and a garage with a gable over its gate.
 */

type Parts = readonly BufferGeometry[];

const {
    sceneryBrickBrown,
    sceneryBrickLight,
    sceneryCanvasGreen,
    sceneryCanvasRed,
    sceneryCanvasTan,
    sceneryConcrete: CONCRETE,
    sceneryDoor,
    sceneryFrame: FRAME,
    sceneryGlass: GLASS,
    sceneryHouseBlue,
    sceneryHouseCream,
    sceneryHouseSage,
    sceneryHouseSand,
    sceneryRoofBrown,
    sceneryRoofSlate,
    sceneryRoof,
    sceneryStone,
    sceneryTrim: TRIM,
} = sceneColors;

/** Contains the colours that distinguish the houses of a street. */
interface HouseStyle {
    readonly base: string;
    readonly canvas: string;
    readonly door: string;
    readonly fence: FenceKind;
    readonly roof: string;
    readonly shutter: string;
    readonly wall: string;
}

const STYLES: readonly HouseStyle[] = [
    {
        base: sceneryBrickBrown,
        canvas: sceneryCanvasRed,
        door: sceneryCanvasRed,
        fence: 'pickets',
        roof: sceneryRoofSlate,
        shutter: FRAME,
        wall: sceneryHouseCream,
    },
    {
        base: sceneryStone,
        canvas: sceneryCanvasTan,
        door: sceneryDoor,
        fence: 'boards',
        roof: sceneryRoofBrown,
        shutter: sceneryDoor,
        wall: sceneryHouseSage,
    },
    {
        base: sceneryStone,
        canvas: sceneryCanvasGreen,
        door: sceneryDoor,
        fence: 'boards',
        roof: sceneryRoof,
        shutter: TRIM,
        wall: sceneryHouseBlue,
    },
    {
        base: sceneryBrickLight,
        canvas: sceneryCanvasGreen,
        door: sceneryCanvasGreen,
        fence: 'pickets',
        roof: sceneryRoofSlate,
        shutter: sceneryCanvasGreen,
        wall: sceneryHouseSand,
    },
];

const SIDING_SPACING: number = 0.075;
const PORCH_FLOOR: number = 0.07;
const BASE_HEIGHT: number = 0.13;
const TALL_EAVES: number = 1.08;
const LOW_EAVES: number = 0.58;
const WINDOW_SIZE: readonly [width: number, height: number] = [0.25, 0.27];

/** Creates a detached house with its lot in one of four appearances. */
export function createDetachedHouse(variant: number): BufferGeometry {
    const style: HouseStyle = STYLES[variant];
    const site: DetachedHouseSite = getDetachedHouseSite(variant);

    return mergeModelParts([
        ...createHousePaving(site),
        assembleModel([
            ...(variant % 2 === 0
                ? createTwoStoreyHouse(site, style)
                : createSingleStoreyHouse(site, style)),
            ...createGarage(site, style),
            ...createChimney(site.building, style, variant % 2 === 0),
            ...createHouseFence(style.fence),
            ...createMailbox(site, style.door),
            ...createPatioFurniture(site, style.canvas),
            ...createSitePlanting(site.planting),
        ]),
    ]);
}

function createTwoStoreyHouse(
    { building, porch, walk }: DetachedHouseSite,
    style: HouseStyle,
): Parts {
    const { depth, width, x, z } = measure(building);
    const doorX: number = (walk.left + walk.right) / 2;
    const roof: PitchedRoof = {
        axis: 'x',
        center: [x, z],
        color: style.roof,
        eaves: TALL_EAVES,
        finish: 'shingles',
        length: width + 0.16,
        rise: 0.56,
        span: depth + 0.22,
    };
    const windowXs: readonly number[] = [-0.72, 0, 0.72];

    return [
        ...createSidedWalls(building, TALL_EAVES, style),
        ...createPitchedRoof(roof),
        createGableWall(style.wall, roof, width),
        ...createCrossGable(style, {
            center: [x, building.front + 0.28],
            eaves: TALL_EAVES + 0.02,
            length: 0.68,
            rise: 0.34,
            span: 0.84,
        }),
        ...placeOnWall(
            [
                ...windowXs.flatMap((windowX) =>
                    createHouseWindow(windowX, 0.84, style),
                ),
                ...[-0.72, 0.72].flatMap((windowX) =>
                    createHouseWindow(windowX, 0.33, style),
                ),
                ...createFrontDoor(doorX - x, style),
                // A small round window lights the attic.
                box(TRIM, [0.15, 0.15, 0.02], [0, 1.2, 0.005], Math.PI / 4),
                box(GLASS, [0.1, 0.1, 0.03], [0, 1.2, 0.005], Math.PI / 4),
            ],
            'front',
            [x, building.front],
        ),
        ...createPorch(porch, style, doorX, [0.62, 0.53], 5),
        ...createRearWall(building, style, [0.33, 0.84]),
        ...[-0.35, 0.35].flatMap((offset) =>
            [0.33, 0.84].flatMap((y) =>
                createWindow(
                    [building.left, y, z + offset],
                    'side',
                    WINDOW_SIZE,
                ),
            ),
        ),
        ...createWindow([building.right, 0.86, z], 'side', WINDOW_SIZE),
        ...createVent(x + 0.62, TALL_EAVES + 0.24, z + 0.38),
    ];
}

function createSingleStoreyHouse(
    { building, porch, walk }: DetachedHouseSite,
    style: HouseStyle,
): Parts {
    const { depth, width, x, z } = measure(building);
    const doorX: number = (walk.left + walk.right) / 2;
    const roof: PitchedRoof = {
        axis: 'x',
        center: [x, z],
        color: style.roof,
        eaves: LOW_EAVES,
        finish: 'shingles',
        length: width + 0.16,
        rise: 0.56,
        span: depth + 0.24,
    };
    /** The living room stands in front of the other rooms. */
    const room: SiteArea = {
        back: building.front + 0.1,
        front: building.front - 0.3,
        left: building.left,
        right: porch.left,
    };
    const { width: roomWidth, x: roomX } = measure(room);

    return [
        ...createSidedWalls(building, LOW_EAVES, style),
        ...createSidedWalls(room, LOW_EAVES, style),
        ...createPitchedRoof(roof),
        createGableWall(style.wall, roof, width),
        ...createCrossGable(style, {
            center: [roomX, room.front + 0.45],
            eaves: LOW_EAVES,
            length: 1,
            rise: 0.46,
            span: roomWidth + 0.18,
        }),
        ...placeOnWall(
            [
                ...[-0.15, 0.15].flatMap((windowX) =>
                    createWindow([windowX, 0.34, 0], 'street', [0.25, 0.31]),
                ),
                ...[-0.36, 0.36].map((shutterX) =>
                    box(style.shutter, [0.09, 0.34, 0.03], [shutterX, 0.34, 0]),
                ),
                block(TRIM, [0.66, 0.03, 0.08], [0, 0.155, -0.02]),
                box(TRIM, [0.2, 0.14, 0.03], [0, 0.79, 0.005]),
                box(style.shutter, [0.15, 0.1, 0.04], [0, 0.79, 0.005]),
            ],
            'front',
            [roomX, room.front],
        ),
        ...placeOnWall(
            [
                ...createFrontDoor(doorX - x, style),
                ...createHouseWindow(0.42 - x, 0.33, style),
            ],
            'front',
            [x, building.front],
        ),
        ...createPorch(porch, style, doorX, [0.58, 0.51], 3),
        ...createDormer(style, [-0.05, z - 0.36]),
        ...createRearWall(building, style, [0.33]),
        ...[-0.35, 0.35].flatMap((offset) =>
            createWindow(
                [building.left, 0.33, z + offset],
                'side',
                WINDOW_SIZE,
            ),
        ),
        ...createVent(x + 0.5, LOW_EAVES + 0.26, z + 0.36),
    ];
}

/** Creates walls on a base of stone with the lines of horizontal siding. */
function createSidedWalls(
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
function createCrossGable(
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

/** Creates a window of a bedroom that stands in the slope of the roof. */
function createDormer(
    style: HouseStyle,
    [x, z]: readonly [x: number, z: number],
): Parts {
    const front: number = z - 0.19;

    return [
        block(style.wall, [0.4, 0.3, 0.4], [x, 0.86, z + 0.01]),
        ...createCrossGable(style, {
            center: [x, z],
            eaves: 1,
            length: 0.54,
            rise: 0.2,
            span: 0.54,
        }),
        ...createWindow([x, 0.9, front], 'street', [0.2, 0.17]),
    ];
}

/** Creates a window with a sill between two shutters. */
function createHouseWindow(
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
function createFrontDoor(x: number, { door }: HouseStyle): Parts {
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
function createPorch(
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

function createRailing(from: number, to: number, z: number): Parts {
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

/** Creates the windows and the glass door to the patio. */
function createRearWall(
    building: SiteArea,
    style: HouseStyle,
    rows: readonly number[],
): Parts {
    const { x } = measure(building);

    return placeOnWall(
        [
            ...rows.flatMap((y, row) =>
                (row === 0 ? [-0.75, 0.75] : [-0.75, 0, 0.75]).flatMap(
                    (windowX) => createHouseWindow(windowX, y, style),
                ),
            ),
            ...[-0.11, 0.11].flatMap((doorX) =>
                createWindow([doorX, 0.28, 0], 'street', [0.19, 0.38]),
            ),
        ],
        'back',
        [x, building.back],
    );
}

/** Creates a garage whose gable and gate face the street. */
function createGarage({ garage }: DetachedHouseSite, style: HouseStyle): Parts {
    const { depth, width, x, z } = measure(garage);
    const eaves: number = 0.56;
    const roof: PitchedRoof = {
        axis: 'z',
        center: [x, z],
        color: style.roof,
        eaves,
        finish: 'shingles',
        length: depth + 0.16,
        rise: 0.44,
        span: width + 0.16,
    };
    const gateWidth: number = 1.08;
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
                ...[-0.405, -0.135, 0.135, 0.405].map((paneX) =>
                    box(GLASS, [0.2, 0.055, 0.052], [paneX, 0.367, 0]),
                ),
                ...[-0.62, 0.62].flatMap((lampX) => createWallLamp(lampX, 0.4)),
                // A vent of slats closes the gable.
                box(TRIM, [0.2, 0.14, 0.02], [0, 0.72, 0]),
                ...[-0.035, 0, 0.035].map((offset) =>
                    box(FRAME, [0.15, 0.014, 0.03], [0, 0.72 + offset, 0]),
                ),
            ],
            'front',
            [x, garage.front],
        ),
        ...createWindow([garage.right, 0.33, z], 'side', WINDOW_SIZE),
    ];
}

function createChimney(
    { left }: SiteArea,
    { base }: HouseStyle,
    isTall: boolean,
): Parts {
    const top: number = isTall ? 1.84 : 1.34;
    const x: number = left - 0.07;
    const z: number = -0.16;

    return [
        block(base, [0.2, top, 0.34], [x, top / 2, z]),
        block(CONCRETE, [0.25, 0.04, 0.39], [x, top, z]),
        ...[-0.08, 0.08].map((offset) =>
            block(FRAME, [0.08, 0.09, 0.08], [x, top + 0.05, z + offset]),
        ),
    ];
}
