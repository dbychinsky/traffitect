import type { BufferGeometry } from 'three';
import {
    assembleModel,
    block,
    box,
    mergeModelParts,
} from '#/scene/models/modelParts';
import { createWindow } from '#/scene/scenery/buildingWindows';
import {
    createHouseFence,
    createHousePaving,
    createMailbox,
    createPatioFurniture,
} from '#/scene/scenery/detachedHouseYard';
import {
    createCrossGable,
    createFrontDoor,
    createGarage,
    createHouseWindow,
    createPorch,
    createSidedWalls,
    LOW_EAVES,
    TALL_EAVES,
    WINDOW_SIZE,
    type HouseStyle,
} from '#/scene/scenery/houseParts';
import { createVent, measure } from '#/scene/scenery/localBusinessParts';
import { createNeighbourhoodHouse } from '#/scene/scenery/neighbourhoodHouseGeometry';
import {
    createGableWall,
    createPitchedRoof,
    type PitchedRoof,
} from '#/scene/scenery/pitchedRoofs';
import { placeOnWall } from '#/scene/scenery/shoppingCenterFacade';
import { createSitePlanting } from '#/scene/scenery/sitePlantingGeometry';
import {
    SINGLE_STOREY_HOUSE,
    TWO_STOREY_HOUSE,
    type DetachedHouseSite,
    type GarageHouseSite,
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

/** Creates a detached house with its lot. */
export function createDetachedHouse(variant: number): BufferGeometry {
    if (variant >= STYLES.length) return createNeighbourhoodHouse(variant);
    const style: HouseStyle = STYLES[variant];
    const site: GarageHouseSite =
        variant % 2 === 0 ? TWO_STOREY_HOUSE : SINGLE_STOREY_HOUSE;

    return mergeModelParts([
        ...createHousePaving(site),
        assembleModel([
            ...(variant % 2 === 0
                ? createTwoStoreyHouse(site, style)
                : createSingleStoreyHouse(site, style)),
            ...createGarage(site.garage, style),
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
