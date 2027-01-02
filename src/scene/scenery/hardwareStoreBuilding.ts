import type { BufferGeometry } from 'three';
import { block, box, getModelDetail } from '#/scene/models/modelParts';
import { createSignLamp } from '#/scene/scenery/groceryStoreFacade';
import {
    createRibs,
    createVent,
    createWalls,
    measure,
} from '#/scene/scenery/localBusinessParts';
import {
    createEntrancePlanter,
    createMetalAwning,
} from '#/scene/scenery/localShopDetails';
import {
    createBoardStack,
    createBrickPallet,
    createLadder,
    createPaintCans,
    createPipeBundle,
    createSackPallet,
    createToolBarrel,
    createWheelbarrow,
} from '#/scene/scenery/outdoorGoods';
import {
    createBeam,
    createGableWall,
    createPitchedRoof,
    type PitchedRoof,
} from '#/scene/scenery/pitchedRoofs';
import {
    createNameSign,
    createRoundSign,
    type SignColors,
} from '#/scene/scenery/shopEmblems';
import { getGoods } from '#/scene/scenery/shopGoods';
import {
    createRollerGate,
    createServiceDoor,
    createWallLamp,
    placeOnWall,
} from '#/scene/scenery/shoppingCenterFacade';
import { createShopDoor, createShopWindow } from '#/scene/scenery/shopWindows';
import { TIMBER_YARD } from '#/scenery/localBusinessGround';
import { BUSINESS_SITES } from '#/scenery/localBusinessLayout';
import { sceneColors } from '#/shared/theme/colors';

/*
 * The hardware store: a hall of ribbed metal below a seamed metal roof. A front
 * of boards rises above the door, and a fenced yard keeps timber and pipes.
 */

type Parts = readonly BufferGeometry[];

const {
    roadSignRed: RED,
    sceneryAccessibleParking: BLUE,
    sceneryConcrete: CONCRETE,
    sceneryCropGold: GOLD,
    sceneryFrame: FRAME,
    sceneryGlassLight: SKYLIGHT,
    sceneryPanelSlate: PANEL,
    sceneryRoofSeam: SEAM,
    sceneryRoofSlate: ROOF_COLOR,
    sceneryStone: STONE,
    sceneryTrim: TRIM,
    sceneryWood: WOOD,
    sceneryWoodDark: WOOD_DARK,
    serviceMetal: METAL,
    vehicleFront: LIGHT,
} = sceneColors;

const SIGN: SignColors = { board: FRAME, border: GOLD, letters: TRIM };

const { building: AREA, pathX: DOOR_X } = BUSINESS_SITES['hardware-store'];
const { depth: DEPTH, width: WIDTH, x: X, z: Z } = measure(AREA);
const WALK_Y: number = 0.06;
const EAVES: number = 0.7;
const ROOF: PitchedRoof = {
    axis: 'z',
    center: [X, Z + 0.06],
    color: ROOF_COLOR,
    eaves: EAVES,
    finish: 'seams',
    length: DEPTH + 0.06,
    rise: 0.44,
    span: WIDTH + 0.24,
    trim: FRAME,
};
const SHOULDER_HEIGHT: number = 0.96;
const FRONT_WIDTH: number = 1.9;
const FRONT_HEIGHT: number = 1.27;

/** Creates the store without its surroundings. */
export function createHardwareBuilding(): Parts {
    return [
        ...createHall(),
        ...createSteppedFront(),
        ...createEntrance(),
        ...createFrontGoods(),
        ...createParkingSide(),
        ...createBack(),
        ...createYard(),
    ];
}

function createHall(): Parts {
    const half: number = ROOF.span / 2;
    const angle: number = Math.atan2(ROOF.rise, half);

    return [
        ...createWalls(AREA, EAVES + 0.02, PANEL, {
            color: CONCRETE,
            height: 0.16,
        }),
        ...createPitchedRoof(ROOF),
        createGableWall(PANEL, { ...ROOF, center: [X, Z] }, DEPTH),
        // Strips of light beside a long vent on the ridge.
        ...[-1, 1].flatMap((side) =>
            [-0.5, 0.34].flatMap((z) =>
                [
                    block(SEAM, [0.5, 0.045, 0.24], [0, 0.02, 0]),
                    box(SKYLIGHT, [0.44, 0.052, 0.18], [0, 0.02, 0]),
                ].map((part) =>
                    part
                        .rotateZ(-side * angle)
                        .translate(
                            X + side * half * 0.5,
                            EAVES + ROOF.rise * 0.5 + 0.02,
                            Z + z,
                        ),
                ),
            ),
        ),
        block(METAL, [0.16, 0.07, 1.3], [X, EAVES + ROOF.rise + 0.06, Z + 0.3]),
        block(
            FRAME,
            [0.24, 0.025, 1.36],
            [X, EAVES + ROOF.rise + 0.105, Z + 0.3],
        ),
        // Downpipes at the back corners.
        ...[-1, 1].map((side) =>
            box(
                METAL,
                [0.035, EAVES, 0.035],
                [X + side * (WIDTH / 2 + 0.03), EAVES / 2, AREA.back - 0.05],
            ),
        ),
    ];
}

/** Creates boards between shoulders of metal, with a cornice on brackets. */
function createSteppedFront(): Parts {
    const shoulder: number = (WIDTH + 0.06 - FRONT_WIDTH) / 2;

    return [
        block(
            PANEL,
            [WIDTH + 0.06, SHOULDER_HEIGHT, 0.1],
            [X, SHOULDER_HEIGHT / 2, AREA.front],
        ),
        block(STONE, [WIDTH + 0.09, 0.2, 0.13], [X, 0.1, AREA.front]),
        block(
            WOOD,
            [FRONT_WIDTH, FRONT_HEIGHT, 0.14],
            [DOOR_X, FRONT_HEIGHT / 2, AREA.front],
        ),
        ...[-1, 1].map((side) =>
            block(
                FRAME,
                [shoulder + 0.03, 0.04, 0.15],
                [
                    DOOR_X + side * ((FRONT_WIDTH + shoulder) / 2),
                    SHOULDER_HEIGHT,
                    AREA.front,
                ],
            ),
        ),
        block(
            WOOD_DARK,
            [FRONT_WIDTH + 0.06, 0.04, 0.2],
            [DOOR_X, FRONT_HEIGHT - 0.03, AREA.front],
        ),
        block(
            FRAME,
            [FRONT_WIDTH + 0.12, 0.035, 0.25],
            [DOOR_X, FRONT_HEIGHT + 0.005, AREA.front],
        ),
        ...placeOnWall(
            [
                ...createRibs(WOOD_DARK, FRONT_WIDTH - 0.1, [0.72, 1.22], 0.12),
                // Posts of timber close the boards on both sides.
                ...[-1, 1].map((side) =>
                    block(
                        WOOD_DARK,
                        [0.07, FRONT_HEIGHT - 0.05, 0.05],
                        [
                            side * (FRONT_WIDTH / 2 - 0.02),
                            FRONT_HEIGHT / 2,
                            -0.01,
                        ],
                    ),
                ),
                ...[-0.78, -0.4, 0, 0.4, 0.78].map((x) =>
                    block(WOOD_DARK, [0.05, 0.09, 0.07], [x, 1.18, -0.03]),
                ),
                ...createNameSign({
                    center: [-0.02, 0.93],
                    colors: SIGN,
                    emblem: 'tools',
                    height: 0.25,
                    letterScale: 2,
                    text: 'HARDWARE',
                    width: 1.56,
                }),
                ...[-0.48, 0, 0.48].flatMap((x) => createSignLamp(x, 1.1)),
            ],
            'front',
            [DOOR_X, AREA.front - 0.07],
        ),
        ...placeOnWall(
            [-1, 1].flatMap((side) => [
                ...createRibs(
                    SEAM,
                    shoulder - 0.06,
                    [0.22, SHOULDER_HEIGHT - 0.04],
                    0.11,
                ).map((part) =>
                    part.translate(side * ((FRONT_WIDTH + shoulder) / 2), 0, 0),
                ),
                ...createShopWindow({
                    bottom: 0.28,
                    goods: getGoods('tools'),
                    height: 0.3,
                    room: LIGHT,
                    width: 0.34,
                    x: side * ((FRONT_WIDTH + shoulder) / 2),
                }),
            ]),
            'front',
            [DOOR_X, AREA.front - 0.05],
        ),
    ];
}

/** Creates two doors and two windows under a canopy on posts with braces. */
function createEntrance(): Parts {
    const postZ: number = -0.31;

    return placeOnWall(
        [
            ...[-0.14, 0.14].flatMap((x) =>
                createShopDoor({
                    color: WOOD_DARK,
                    room: LIGHT,
                    width: 0.24,
                    x,
                }),
            ),
            ...[-0.61, 0.61].flatMap((x) =>
                createShopWindow({
                    goods: getGoods('tools'),
                    room: LIGHT,
                    width: 0.52,
                    x,
                }),
            ),
            ...createMetalAwning(
                ROOF_COLOR,
                [0, 0.68],
                FRONT_WIDTH + 0.06,
                0.36,
            ),
            box(WOOD_DARK, [FRONT_WIDTH, 0.05, 0.05], [0, 0.6, postZ]),
            ...[-0.9, -0.32, 0.32, 0.9].flatMap((x) => [
                block(WOOD, [0.055, 0.52, 0.055], [x, 0.33, postZ]),
                block(STONE, [0.09, 0.08, 0.09], [x, 0.1, postZ]),
                ...[-1, 1]
                    .filter((side) => Math.abs(x + side * 0.12) < 0.95)
                    .map((side) =>
                        createBeam(
                            WOOD_DARK,
                            [x, 0.46, postZ],
                            [x + side * 0.12, 0.585, postZ],
                            [0.024, 0.026],
                        ),
                    ),
            ]),
        ],
        'front',
        [DOOR_X, AREA.front - 0.07],
    );
}

/** Creates goods on both sides of the door; the way in stays free. */
function createFrontGoods(): Parts {
    const z: number = AREA.front - 0.2;

    return [
        ...createWheelbarrow([-0.44, WALK_Y, z - 0.06], RED),
        ...createToolBarrel([-0.16, WALK_Y, z + 0.02]),
        ...createPaintCans([1.47, WALK_Y, z + 0.02]),
        ...createSackPallet([2.16, WALK_Y - 0.01, z - 0.03], 3, [
            CONCRETE,
            BLUE,
        ]),
        ...createLadder([1.87, WALK_Y, AREA.front - 0.065], 0.5),
        ...createEntrancePlanter(0.4, z - 0.04),
        ...createEntrancePlanter(1.25, z - 0.04),
    ];
}

/** Creates the wide gate for large goods at the parking, and a side sign. */
function createParkingSide(): Parts {
    return placeOnWall(
        [
            ...createRibs(SEAM, DEPTH - 0.2, [0.17, EAVES - 0.03], 0.13),
            ...createRollerGate(-0.45, 0.72),
            ...createMetalAwning(ROOF_COLOR, [-0.45, 0.61], 0.96, 0.18),
            ...createServiceDoor(0.28),
            ...createShopWindow({
                bottom: 0.28,
                height: 0.26,
                width: 0.4,
                x: 0.82,
            }),
            ...createWallLamp(0.03, 0.5),
        ],
        'left',
        [AREA.left, Z],
    );
}

/** Creates the back with deliveries and a round sign in the gable. */
function createBack(): Parts {
    return [
        ...placeOnWall(
            [
                ...createRibs(SEAM, WIDTH - 0.2, [0.17, EAVES], 0.13),
                block(FRAME, [WIDTH, 0.04, 0.03], [0, EAVES + 0.02, -0.005]),
                ...createRoundSign('tools', [0, 0.9], 0.14, {
                    board: FRAME,
                    border: GOLD,
                }),
                ...createSignLamp(0, 1.065),
                ...createRollerGate(0.66, 0.66),
                ...createMetalAwning(ROOF_COLOR, [0.66, 0.61], 0.94, 0.2),
                ...createServiceDoor(-0.1),
                ...createShopWindow({
                    bottom: 0.3,
                    height: 0.22,
                    width: 0.36,
                    x: -0.62,
                }),
                ...createWallLamp(0.16, 0.48),
            ],
            'back',
            [X, AREA.back],
        ),
        ...createBrickPallet([X + 1.02, 0.02, AREA.back + 0.2]),
        ...createSackPallet([X + 1.38, 0.02, AREA.back + 0.2], 2, [TRIM, RED]),
        ...createVent(X + 0.5, 0.96, Z - 0.1),
    ];
}

/** Creates the fenced yard: sorted stacks in front of a covered rack. */
function createYard(): Parts {
    const { depth, width, x, z } = measure(TIMBER_YARD);
    const { back, front, left, right } = TIMBER_YARD;
    const shedFront: number = back - 0.72;
    const shedZ: number = (shedFront + back) / 2;

    return [
        block(CONCRETE, [width, 0.05, depth], [x, 0.06, z]),
        ...createYardFence(),
        // Boards, pipes, and bricks stand in the open part.
        ...createBoardStack([left + 0.24, 0.085, front + 0.62], [0.3, 0.86], 4),
        ...createPipeBundle([left + 0.68, 0.085, front + 0.66], 0.8),
        ...createBrickPallet([right - 0.2, 0.085, front + 1.24]),
        // A lean-to keeps the better timber dry.
        ...[left + 0.04, right - 0.05].flatMap((postX) =>
            [shedFront, back - 0.05].map((postZ) =>
                block(WOOD_DARK, [0.05, 0.52, 0.05], [postX, 0.33, postZ]),
            ),
        ),
        ...createShedRoof([x, 0.63, shedZ], [width + 0.06, 0.84]),
        ...createBoardStack([x - 0.2, 0.085, shedZ], [0.34, 0.58], 5),
        ...createBoardStack([x + 0.22, 0.085, shedZ], [0.3, 0.58], 3),
        // Long boards lean against the store.
        ...[0, 1, 2].map((index) =>
            createBeam(
                index === 1 ? GOLD : WOOD,
                [left + 0.13, 0.09, front + 1.12 + index * 0.05],
                [left + 0.015, 0.6 - index * 0.05, front + 1.12 + index * 0.05],
                [0.042, 0.014],
            ),
        ),
    ];
}

/** Creates a seamed roof that falls to the back of the yard. */
function createShedRoof(
    [x, y, z]: readonly [x: number, y: number, z: number],
    [width, depth]: readonly [width: number, depth: number],
): Parts {
    const seams: number = getModelDetail() === 0 ? 7 : 0;

    return [
        block(ROOF_COLOR, [width, 0.028, depth], [0, 0, 0]),
        ...Array.from({ length: seams }, (_, index) =>
            box(
                SEAM,
                [0.012, 0.014, depth],
                [((index + 0.5) / seams - 0.5) * width, 0.02, 0],
            ),
        ),
        block(WOOD_DARK, [width, 0.04, 0.024], [0, -0.008, -depth / 2]),
    ].map((part) => part.rotateX(0.13).translate(x, y, z));
}

/** Creates posts with rails and wire on the open sides of the yard. */
function createYardFence(): Parts {
    const { back, front, left, right } = TIMBER_YARD;
    const height: number = 0.36;
    const createSide = (
        from: readonly [x: number, z: number],
        to: readonly [x: number, z: number],
        posts: number,
    ): Parts => {
        const along = (share: number): readonly [number, number] => [
            from[0] + (to[0] - from[0]) * share,
            from[1] + (to[1] - from[1]) * share,
        ];

        return [
            ...[0.1, height].map((y) =>
                createBeam(
                    METAL,
                    [from[0], y, from[1]],
                    [to[0], y, to[1]],
                    [0.016, 0.018],
                ),
            ),
            ...Array.from({ length: posts + 1 }, (_, index) => {
                const [x, z] = along(index / posts);

                return block(
                    FRAME,
                    [0.03, height, 0.03],
                    [x, height / 2 + 0.03, z],
                );
            }),
            ...(getModelDetail() === 0
                ? [0.16, 0.22, 0.28].map((y) =>
                      createBeam(
                          SEAM,
                          [from[0], y, from[1]],
                          [to[0], y, to[1]],
                          [0.006, 0.008],
                      ),
                  )
                : []),
        ];
    };

    return [
        ...createSide([right, front], [right, back], 4),
        ...createSide([left + 0.02, back], [right, back], 2),
        // The gate at the front stands half open.
        ...createSide([left + 0.52, front], [right, front], 1),
        ...createSide([left + 0.04, front], [left + 0.02, front + 0.44], 1),
    ];
}
