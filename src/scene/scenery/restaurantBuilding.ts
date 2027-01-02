import type { BufferGeometry } from 'three';
import {
    block,
    box,
    cylinder,
    getModelDetail,
} from '#/scene/models/modelParts';
import { createSignLamp } from '#/scene/scenery/groceryStoreFacade';
import {
    createRibs,
    createVent,
    createWalls,
    measure,
} from '#/scene/scenery/localBusinessParts';
import { createFlowerBox } from '#/scene/scenery/localShopDetails';
import {
    createBeam,
    createGableWall,
    createPitchedRoof,
    type PitchedRoof,
} from '#/scene/scenery/pitchedRoofs';
import { createPottedPlant } from '#/scene/scenery/plants/plantGeometry';
import {
    createNameSign,
    createRoundSign,
    type EmblemKind,
    type SignColors,
} from '#/scene/scenery/shopEmblems';
import { getGoods } from '#/scene/scenery/shopGoods';
import {
    createServiceDoor,
    createWallLamp,
    placeOnWall,
} from '#/scene/scenery/shoppingCenterFacade';
import { createShopDoor, createShopWindow } from '#/scene/scenery/shopWindows';
import { createLettering } from '#/scene/scenery/signLettering';
import {
    BUSINESS_WALKWAY_DEPTH,
    DINER_PORCH_DEPTH,
} from '#/scenery/localBusinessGround';
import { BUSINESS_SITES } from '#/scenery/localBusinessLayout';
import { sceneColors } from '#/shared/theme/colors';

/*
 * The two restaurants: a steep roof with gables above both doors, a stone
 * chimney, and tables under a porch of timber. The diner is a light cottage with
 * dormers and flower boxes, and the grill is a lodge of wood and metal.
 */

type Parts = readonly BufferGeometry[];

const {
    policePanelWhite: WHITE,
    sceneryBrickBrown: POT,
    sceneryCanvasRed: RED,
    sceneryConcrete: CONCRETE,
    sceneryCropGold: GOLD,
    sceneryFrame: FRAME,
    sceneryPlaster,
    sceneryRoofBrown,
    sceneryRoofSlate,
    sceneryStone: STONE,
    sceneryTrim: TRIM,
    sceneryWood: WOOD,
    sceneryWoodDark: WOOD_DARK,
    serviceMetal: METAL,
    vehicleFront: LIGHT,
} = sceneColors;

/** Distinguishes the two restaurants. */
interface RestaurantStyle {
    readonly door: string;
    readonly emblem: EmblemKind;
    readonly finish: PitchedRoof['finish'];
    readonly frame: string;
    readonly gable: string;
    readonly isDiner: boolean;
    readonly name: string;
    readonly porchDepth: number;
    readonly roof: string;
    readonly sign: SignColors;
    readonly trim: string;
    readonly wall: string;
}

const DINER: RestaurantStyle = {
    door: RED,
    emblem: 'burger',
    finish: 'shingles',
    frame: TRIM,
    gable: WOOD,
    isDiner: true,
    name: 'FAMILY DINER',
    porchDepth: DINER_PORCH_DEPTH,
    roof: sceneryRoofBrown,
    sign: { board: RED, border: TRIM, letters: TRIM },
    trim: TRIM,
    wall: sceneryPlaster,
};
const GRILL: RestaurantStyle = {
    door: WOOD_DARK,
    emblem: 'flame',
    finish: 'seams',
    frame: FRAME,
    gable: WOOD_DARK,
    isDiner: false,
    name: 'GRILL HOUSE',
    porchDepth: BUSINESS_WALKWAY_DEPTH - 0.04,
    roof: sceneryRoofSlate,
    sign: { board: FRAME, border: GOLD, letters: TRIM },
    trim: WOOD_DARK,
    wall: WOOD,
};

const { building: AREA, pathX: DOOR_X } = BUSINESS_SITES['family-restaurant'];
const { depth: DEPTH, width: WIDTH, x: X, z: Z } = measure(AREA);
const EAVES: number = 0.62;
const RISE: number = 0.66;
const STONE_HEIGHT: number = 0.2;
const POST_XS: readonly number[] = [0.36, 0.78, 1.32, 2.06, 2.79];
const DINER_TABLE_ROW_OFFSET: number = 0.22;
const DINER_TABLE_COLUMNS: readonly number[] = [1.55, 2.18];
const GRILL_TABLE_COLUMNS: readonly number[] = [1.7, 2.42];
const GRILL_TABLE_ROW_OFFSET: number = 0.06;
/** Middle of the gable above the door of the kitchen. */
const REAR_DOOR_X: number = 0.95;
const CHIMNEY_Z: number = Z + 0.3;

/** Creates a restaurant without its surroundings. */
export function createRestaurantBuilding(variant: number): Parts {
    const style: RestaurantStyle = variant === 0 ? DINER : GRILL;

    return [
        ...createHouse(style),
        ...createFrontGable(style),
        ...createFront(style),
        ...createPorch(style),
        ...createSides(style),
        ...createRear(style),
        ...createChimney(),
        ...createTables(style),
    ];
}

function createHouse({
    finish,
    gable,
    roof,
    trim,
    wall,
}: RestaurantStyle): Parts {
    const main: PitchedRoof = {
        axis: 'x',
        center: [X, Z],
        color: roof,
        eaves: EAVES,
        finish,
        length: WIDTH + 0.18,
        rise: RISE,
        span: DEPTH + 0.24,
        trim,
    };

    return [
        ...createWalls(AREA, EAVES + 0.02, wall, {
            color: STONE,
            height: STONE_HEIGHT,
        }),
        ...createPitchedRoof(main),
        createGableWall(gable, main, WIDTH),
    ];
}

/** Creates a small roof with its wall that stands across the main roof. */
function createCrossGable(
    { finish, gable, roof, trim }: RestaurantStyle,
    shape: Pick<PitchedRoof, 'center' | 'eaves' | 'length' | 'rise' | 'span'>,
    overhang: number,
): Parts {
    const pitched: PitchedRoof = {
        ...shape,
        axis: 'z',
        color: roof,
        finish,
        trim,
    };

    return [
        ...createPitchedRoof(pitched),
        createGableWall(gable, pitched, shape.length - overhang * 2),
    ];
}

/** Creates the gable above the entrance with the sign of the restaurant. */
function createFrontGable(style: RestaurantStyle): Parts {
    const { emblem, isDiner, name, porchDepth, sign } = style;
    const front: number = AREA.front - porchDepth - 0.05;
    const back: number = AREA.front + 0.42;
    const wallFront: number = front + 0.06;

    return [
        ...createCrossGable(
            style,
            {
                center: [DOOR_X, (front + back) / 2],
                eaves: 0.7,
                length: back - front,
                rise: 0.44,
                span: 1.3,
            },
            0.06,
        ),
        ...placeOnWall(
            [
                block(WOOD_DARK, [1.16, 0.06, 0.07], [0, 0.685, 0]),
                ...createRibs(style.trim, 0.3, [0.72, 0.98], 0.3),
                ...createNameSign({
                    center: [0, 0.69],
                    colors: sign,
                    height: 0.17,
                    letterScale: 1.5,
                    text: name,
                    width: isDiner ? 1.06 : 1,
                }).map((part) => part.translate(0, 0, -0.03)),
                ...createRoundSign(emblem, [0, 0.9], 0.118, {
                    board: TRIM,
                    border: sign.board,
                }),
                ...[-0.32, 0.32].flatMap((x) => createSignLamp(x, 0.82)),
            ],
            'front',
            [DOOR_X, wallFront],
        ),
    ];
}

/** Creates the dining-room windows and the door behind the porch. */
function createFront({ door, frame, isDiner }: RestaurantStyle): Parts {
    return placeOnWall(
        [
            ...createShopDoor({
                color: door,
                frame,
                room: LIGHT,
                width: 0.27,
                x: DOOR_X - X,
            }),
            ...[
                { width: 0.38, x: 0.55 },
                { width: 0.62, x: 1.66 },
                { width: 0.62, x: 2.42 },
            ].flatMap(({ width, x }) =>
                createShopWindow({
                    bottom: 0.19,
                    frame,
                    goods: getGoods('dining'),
                    height: 0.33,
                    room: LIGHT,
                    sill: TRIM,
                    width,
                    x: x - X,
                }),
            ),
            ...[0.82, 1.28].flatMap((x) => createWallLamp(x - X, 0.5)),
            ...(isDiner
                ? createLettering(
                      'OPEN',
                      [DOOR_X - X, 0.34, -0.042],
                      0.13,
                      WHITE,
                  )
                : []),
        ],
        'front',
        [X, AREA.front],
    );
}

/** Creates the porch: posts with braces under a roof that falls to the street. */
function createPorch({
    finish,
    isDiner,
    porchDepth,
    roof,
    trim,
}: RestaurantStyle): Parts {
    const edgeZ: number = AREA.front - porchDepth;
    const beamZ: number = edgeZ + 0.04;
    const fall: number = isDiner ? 0.1 : 0.05;
    const pitch: number = Math.atan2(fall, porchDepth);
    const run: number = Math.hypot(fall, porchDepth) + 0.02;
    const level = getModelDetail();
    const rowCount: number =
        level === 2 || finish === 'seams' ? 0 : Math.round(run / 0.13);
    const roofParts: Parts = [
        block(roof, [WIDTH + 0.1, 0.03, run], [0, 0.015, 0]),
        ...Array.from({ length: rowCount }, (_, row) =>
            box(roof, [WIDTH + 0.1, 0.01, run / rowCount + 0.004], [0, 0, 0])
                .rotateX(0.09)
                .translate(0, 0.035, ((row + 0.5) / rowCount - 0.5) * run),
        ),
        block(trim, [WIDTH + 0.12, 0.05, 0.026], [0, 0.005, -run / 2]),
        ...[-1, 1].map((side) =>
            block(
                trim,
                [0.028, 0.05, run],
                [side * (WIDTH / 2 + 0.05), 0.005, 0],
            ),
        ),
    ];

    return [
        ...roofParts.map((part) =>
            part
                .rotateX(-pitch)
                .translate(
                    X,
                    0.6 - fall / 2 + 0.035,
                    AREA.front - porchDepth / 2,
                ),
        ),
        block(WOOD_DARK, [WIDTH, 0.05, 0.05], [X, 0.53, beamZ]),
        ...POST_XS.flatMap((x) => [
            block(WOOD, [0.055, 0.48, 0.055], [x, 0.3, beamZ]),
            block(STONE, [0.09, 0.09, 0.09], [x, 0.1, beamZ]),
            ...[-1, 1]
                .map((side) => x + side * 0.1)
                .filter((braceX) => braceX > AREA.left && braceX < AREA.right)
                .map((braceX) =>
                    createBeam(
                        WOOD_DARK,
                        [x, 0.42, beamZ],
                        [braceX, 0.52, beamZ],
                        [0.022, 0.024],
                    ),
                ),
        ]),
        // Railings leave the way to the door open.
        ...[
            [1.35, 2.03],
            [2.09, 2.76],
        ].flatMap(([from, to]) => createRailing(from, to, beamZ)),
        ...(isDiner
            ? [
                  ...POST_XS.map((x) =>
                      box(
                          WOOD_DARK,
                          [0.045, 0.035, porchDepth - 0.1],
                          [x, 0.553, AREA.front - porchDepth / 2],
                      ),
                  ),
                  ...createLampString(edgeZ - 0.036),
                  ...createMenuBoard(DOOR_X - 0.44, AREA.front - 0.3),
                  ...[AREA.left + 0.12, AREA.right - 0.13].flatMap((x) =>
                      createPottedShrub(x, AREA.front - 0.2),
                  ),
                  ...[1.69, 2.42].flatMap((x) =>
                      createHangingBasket(x, edgeZ + 0.03),
                  ),
              ]
            : [
                  ...createLogStore(2.06, AREA.front - 0.1),
                  ...[0.5, AREA.right - 0.1].flatMap((x) =>
                      createPottedShrub(x, AREA.front - 0.18),
                  ),
              ]),
    ];
}

function createRailing(from: number, to: number, z: number): Parts {
    const count: number = getModelDetail() === 0 ? 7 : 0;
    const x: number = (from + to) / 2;

    return [
        box(WOOD, [to - from, 0.022, 0.03], [x, 0.235, z]),
        box(WOOD, [to - from, 0.018, 0.022], [x, 0.11, z]),
        ...Array.from({ length: count }, (_, index) =>
            box(
                WOOD_DARK,
                [0.013, 0.12, 0.013],
                [from + ((index + 0.5) * (to - from)) / count, 0.17, z],
            ),
        ),
    ];
}

/** Creates a string of lamps that sags between its hooks. */
function createLampString(z: number): Parts {
    if (getModelDetail() > 0) return [];
    const count: number = 15;

    return Array.from({ length: count }, (_, index) =>
        box(
            GOLD,
            [0.028, 0.034, 0.028],
            [
                AREA.left + ((index + 0.5) * WIDTH) / count,
                index % 2 === 0 ? 0.495 : 0.48,
                z,
            ],
        ),
    );
}

function createMenuBoard(x: number, z: number): Parts {
    return [
        box(WOOD_DARK, [0.2, 0.27, 0.035], [x, 0.2, z]),
        box(FRAME, [0.16, 0.21, 0.043], [x, 0.205, z]),
        ...createLettering('MENU', [x, 0.275, z - 0.025], 0.12, TRIM),
        ...[0.235, 0.205, 0.175].map((y, index) =>
            box(TRIM, [0.11 - index * 0.02, 0.01, 0.046], [x, y, z]),
        ),
    ];
}

function createPottedShrub(x: number, z: number): Parts {
    return [
        cylinder(POT, 0.055, 0.12, [x, 0.12, z], 10, 'y', 0.075),
        ...createPottedPlant([x, 0.25, z], [0.17, 0.17, 0.17]),
    ];
}

function createHangingBasket(x: number, z: number): Parts {
    return [
        box(WOOD_DARK, [0.008, 0.09, 0.008], [x, 0.475, z]),
        ...createPottedPlant(
            [x, 0.41, z],
            [0.13, 0.09, 0.12],
            sceneColors.leafShrub,
            sceneColors.blossomPink,
        ),
    ];
}

/** Creates split logs for the grill, piled against the wall. */
function createLogStore(x: number, z: number): Parts {
    return [
        box(WOOD_DARK, [0.02, 0.2, 0.12], [x - 0.14, 0.16, z]),
        box(WOOD_DARK, [0.02, 0.2, 0.12], [x + 0.14, 0.16, z]),
        ...[0, 1, 2].flatMap((row) =>
            Array.from({ length: 4 - (row % 2) }, (_, index) =>
                cylinder(
                    index % 2 === 0 ? WOOD : sceneColors.scenerySoil,
                    0.032,
                    0.12,
                    [
                        x - 0.097 + (index + (row % 2) / 2) * 0.065,
                        0.094 + row * 0.055,
                        z,
                    ],
                    7,
                ),
            ),
        ),
    ];
}

/** Creates the gable walls with windows; one shows the emblem to the parking. */
function createSides({ emblem, frame, sign, trim }: RestaurantStyle): Parts {
    return [
        ...placeOnWall(
            [
                ...[-0.55, 0.12].flatMap((x) =>
                    createShopWindow({
                        bottom: 0.25,
                        frame,
                        goods: getGoods('dining'),
                        height: 0.28,
                        room: LIGHT,
                        sill: TRIM,
                        width: 0.44,
                        x,
                    }),
                ),
                ...createWallBattens(trim),
                ...createRoundSign(emblem, [0, 0.87], 0.15, {
                    board: TRIM,
                    border: sign.board,
                }),
                ...[-0.09, 0.09].flatMap((x) => createSignLamp(x, 1.045)),
            ],
            'left',
            [AREA.left, Z],
        ),
        ...createFlowerBox(0, 0).map((part) =>
            part.rotateY(Math.PI / 2).translate(AREA.left - 0.1, 0, Z + 0.55),
        ),
        ...placeOnWall(
            [
                ...createShopWindow({
                    bottom: 0.25,
                    frame,
                    height: 0.28,
                    sill: TRIM,
                    width: 0.4,
                    x: -0.5,
                }),
                ...createWallBattens(trim),
            ],
            'right',
            [AREA.right, Z],
        ),
    ];
}

/** Creates the beam and the posts of a gable above its wall. */
function createWallBattens(color: string): Parts {
    const halfSpan: number = DEPTH / 2;

    return [
        block(color, [DEPTH, 0.045, 0.03], [0, EAVES + 0.015, -0.008]),
        ...[-0.68, -0.34, 0.34, 0.68].map((x) => {
            const height: number = RISE * (1 - Math.abs(x) / halfSpan) - 0.06;

            return box(
                color,
                [0.03, height, 0.022],
                [x, EAVES + height / 2, -0.005],
            );
        }),
    ];
}

/** Creates the kitchen side, which a player on the other street side sees. */
function createRear(style: RestaurantStyle): Parts {
    const { door, emblem, frame, isDiner, sign } = style;
    const gableBack: number = AREA.back + 0.2;
    const gableFront: number = AREA.back - 0.52;

    return [
        ...createCrossGable(
            style,
            {
                center: [REAR_DOOR_X, (gableBack + gableFront) / 2],
                eaves: 0.64,
                length: gableBack - gableFront,
                rise: 0.34,
                span: 0.94,
            },
            0.05,
        ),
        ...[-1, 1].map((side) =>
            block(
                WOOD,
                [0.05, 0.56, 0.05],
                [REAR_DOOR_X + side * 0.38, 0.33, gableBack - 0.08],
            ),
        ),
        block(
            WOOD_DARK,
            [0.86, 0.05, 0.05],
            [REAR_DOOR_X, 0.62, gableBack - 0.08],
        ),
        ...placeOnWall(
            createRoundSign(emblem, [0, 0.765], 0.1, {
                board: TRIM,
                border: sign.board,
            }),
            'back',
            [REAR_DOOR_X, gableBack - 0.05],
        ),
        ...placeOnWall(
            [
                ...createShopDoor({
                    color: door,
                    frame,
                    room: LIGHT,
                    width: 0.24,
                    x: X - REAR_DOOR_X,
                }),
                ...[1.66, 2.34].flatMap((x) =>
                    createShopWindow({
                        bottom: 0.25,
                        frame,
                        height: 0.28,
                        sill: TRIM,
                        width: 0.42,
                        x: X - x,
                    }),
                ),
                ...createWallLamp(X - 1.3, 0.46),
                ...createServiceDoor(X - 0.5).map((part) =>
                    part.scale(1, 0.96, 1),
                ),
            ],
            'back',
            [X, AREA.back],
        ),
        ...[1.66, 2.34].flatMap((x) => createFlowerBox(x, AREA.back + 0.09)),
        ...(isDiner ? createDormers(style) : createSkylights()),
        // The hood of the kitchen stands behind the ridge.
        block(METAL, [0.2, 0.22, 0.2], [0.62, 1.16, Z + 0.3]),
        cylinder(FRAME, 0.08, 0.04, [0.62, 1.285, Z + 0.3], 10, 'y'),
        ...createVent(0.92, 1.05, Z + 0.34),
    ];
}

/** Creates windows with their own small roofs on both slopes. */
function createDormers(style: RestaurantStyle): Parts {
    const createDormer = (x: number, side: -1 | 1): Parts => {
        const wallZ: number = Z + side * 0.66;
        const innerZ: number = Z + side * 0.14;

        return [
            block(
                style.wall,
                [0.36, 0.3, 0.52],
                [x, 0.86, (wallZ + innerZ) / 2],
            ),
            ...createCrossGable(
                style,
                {
                    center: [x, (wallZ + innerZ) / 2 + side * 0.03],
                    eaves: 0.99,
                    length: 0.58,
                    rise: 0.17,
                    span: 0.5,
                },
                0.035,
            ),
            ...placeOnWall(
                createShopWindow({
                    bottom: 0.85,
                    frame: TRIM,
                    height: 0.13,
                    sill: TRIM,
                    width: 0.2,
                    x: 0,
                }),
                side === -1 ? 'front' : 'back',
                [x, wallZ],
            ),
        ];
    };

    return [
        ...createDormer(2.24, -1),
        ...createDormer(1.72, 1),
        ...createDormer(2.4, 1),
    ];
}

/** Creates two windows that lie in the rear slope. */
function createSkylights(): Parts {
    const half: number = DEPTH / 2 + 0.12;
    const angle: number = Math.atan2(RISE, half);

    return [1.72, 2.3].flatMap((x) =>
        [
            block(FRAME, [0.3, 0.05, 0.26], [0, 0.02, 0]),
            box(
                sceneColors.sceneryGlassLight,
                [0.24, 0.056, 0.2],
                [0, 0.021, 0],
            ),
        ].map((part) =>
            part
                .rotateX(angle)
                .translate(x, EAVES + RISE * 0.48 + 0.02, Z + half * 0.52),
        ),
    );
}

/** Creates a chimney of stone at the gable, clear of the edge of the site. */
function createChimney(): Parts {
    const x: number = AREA.right + 0.06;

    return [
        block(STONE, [0.34, 0.62, 0.44], [x, 0.31, CHIMNEY_Z]),
        block(CONCRETE, [0.37, 0.03, 0.47], [x, 0.63, CHIMNEY_Z]),
        block(STONE, [0.26, 1.34, 0.32], [x, 0.67, CHIMNEY_Z]),
        block(CONCRETE, [0.32, 0.05, 0.38], [x, 1.36, CHIMNEY_Z]),
        ...[-0.07, 0.07].map((offset) =>
            cylinder(
                POT,
                0.045,
                0.08,
                [x, 1.42, CHIMNEY_Z + offset],
                8,
                'y',
                0.036,
            ),
        ),
        // Single stones stand out of the joints.
        ...[0.14, 0.3, 0.44, 0.8, 0.98, 1.16].map((y, index) =>
            box(
                CONCRETE,
                [y > 0.6 ? 0.275 : 0.355, 0.05, 0.09],
                [x, y, CHIMNEY_Z + ((index * 2) % 3) * 0.1 - 0.1],
            ),
        ),
    ];
}

function createTables({ isDiner, porchDepth }: RestaurantStyle): Parts {
    const porchZ: number = AREA.front - porchDepth / 2;
    const columns: readonly number[] = isDiner
        ? DINER_TABLE_COLUMNS
        : GRILL_TABLE_COLUMNS;
    const rows: readonly number[] = isDiner
        ? [porchZ + DINER_TABLE_ROW_OFFSET, porchZ - DINER_TABLE_ROW_OFFSET]
        : [porchZ + GRILL_TABLE_ROW_OFFSET];

    return rows.flatMap((z, rowIndex) =>
        columns.flatMap((x, index) =>
            isDiner
                ? createDinerTable(x, z, rowIndex * columns.length + index)
                : createGrillTable(x, z),
        ),
    );
}

function createGrillTable(x: number, z: number): Parts {
    return [
        cylinder(FRAME, 0.012, 0.1, [x, 0.11, z], 6, 'y'),
        cylinder(WOOD, 0.08, 0.016, [x, 0.165, z], 10, 'y'),
        ...[-1, 1].flatMap((side) => [
            box(WOOD_DARK, [0.065, 0.05, 0.07], [x + side * 0.15, 0.085, z]),
            box(WOOD_DARK, [0.014, 0.08, 0.07], [x + side * 0.18, 0.14, z]),
        ]),
    ];
}

/** Creates a laid table with two chairs of wood. */
function createDinerTable(x: number, z: number, index: number): Parts {
    const accent: string = [GOLD, RED, TRIM][index % 3];

    return [
        cylinder(FRAME, 0.045, 0.012, [x, 0.066, z], 8, 'y'),
        cylinder(FRAME, 0.014, 0.1, [x, 0.115, z], 6, 'y'),
        cylinder(RED, 0.092, 0.016, [x, 0.168, z], 12, 'y'),
        cylinder(TRIM, 0.07, 0.018, [x, 0.169, z], 12, 'y'),
        cylinder(accent, 0.013, 0.026, [x + 0.02, 0.19, z - 0.015], 6, 'y'),
        ...[-1, 1].flatMap((side) => {
            const chairX: number = x + side * 0.15;

            return [
                box(WOOD, [0.07, 0.024, 0.075], [chairX, 0.11, z]),
                box(WOOD_DARK, [0.06, 0.05, 0.012], [chairX, 0.08, z - 0.028]),
                box(WOOD_DARK, [0.06, 0.05, 0.012], [chairX, 0.08, z + 0.028]),
                box(
                    WOOD,
                    [0.014, 0.1, 0.075],
                    [chairX + side * 0.038, 0.165, z],
                ),
            ];
        }),
    ];
}
