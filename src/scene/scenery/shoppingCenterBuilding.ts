import type { BufferGeometry } from 'three';
import {
    block,
    box,
    cylinder,
    getModelDetail,
} from '#/scene/models/modelParts';
import {
    createCanopy,
    createGlassDoor,
    createOfficeWindow,
    createRollerGate,
    createServiceDoor,
    createSignBoard,
    createStorefront,
    createWallLamp,
    placeOnWall,
} from '#/scene/scenery/shoppingCenterFacade';
import { SHOPPING_CENTER_BUILDING } from '#/scenery/shoppingCenterLayout';
import { sceneColors } from '#/shared/theme/colors';

/*
 * The building of the shopping center: brick pavilions with shop windows and,
 * between them, lower parts with light panels on the storey with the offices.
 */

type Parts = readonly BufferGeometry[];

/** Bounds of a part of the building, seen from above. */
interface Block {
    readonly back: number;
    readonly front: number;
    readonly left: number;
    readonly right: number;
}

/** Describes a higher part of the front with its shops. */
interface Pavilion extends Block {
    /** Side of a shop on which its door is, for each shop. */
    readonly doorSides: readonly (-1 | 1)[];
    readonly height: number;
    /** Names from left to right for a viewer in front of the building. */
    readonly shops: readonly string[];
}

const {
    depotWall: PANEL,
    policeFascia: FASCIA,
    sceneryBrick: BRICK,
    sceneryConcrete: CONCRETE,
    sceneryDoor: BRICK_DARK,
    sceneryTrim: TRIM,
    serviceMetal: METAL,
    serviceVehicleDark: ROOF,
} = sceneColors;

const MAIN: Block = { back: -0.35, front: -2.45, left: -2.89, right: 3.59 };
const MAIN_X: number = (MAIN.left + MAIN.right) / 2;
const MAIN_HEIGHT: number = 1.3;
/** The brick of the lower storey ends here. */
const STOREY_Y: number = 0.68;
const PARAPET_HEIGHT: number = 0.1;
const OFFICE_WINDOW_Y: number = 0.96;
const SIGN_Y: number = 0.685;

const PAVILIONS: readonly Pavilion[] = [
    {
        back: -1.4,
        doorSides: [1],
        front: SHOPPING_CENTER_BUILDING.front,
        height: 1.46,
        left: SHOPPING_CENTER_BUILDING.left,
        right: -1.6,
        shops: ['BAKERY CAFE'],
    },
    {
        back: -1.6,
        doorSides: [1, -1],
        front: SHOPPING_CENTER_BUILDING.front,
        height: 1.54,
        left: -0.55,
        right: 1.25,
        shops: ['HARDWARE', 'PHARMACY'],
    },
    {
        back: -1.4,
        doorSides: [-1],
        front: SHOPPING_CENTER_BUILDING.front,
        height: 1.46,
        left: 2.3,
        right: SHOPPING_CENTER_BUILDING.right,
        shops: ['OUTFITTERS'],
    },
];

/** Creates the building without its surroundings. */
export function createShoppingCenterBuilding(): Parts {
    return [
        ...createMainBody(),
        ...PAVILIONS.flatMap(createPavilion),
        ...createEntrances(),
        ...createSide('left', PAVILIONS[0]),
        ...createSide('right', PAVILIONS[2]),
        ...createBack(),
        ...createRoofEquipment(),
    ];
}

function getCenter({ back, front, left, right }: Block): {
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

function createMainBody(): Parts {
    const { depth, width, x, z } = getCenter(MAIN);
    const panelHeight: number = MAIN_HEIGHT - PARAPET_HEIGHT - STOREY_Y;

    return [
        block(BRICK, [width, STOREY_Y, depth], [x, STOREY_Y / 2, z]),
        block(CONCRETE, [width + 0.03, 0.1, depth + 0.03], [x, 0.08, z]),
        block(
            PANEL,
            [width + 0.02, panelHeight, depth + 0.02],
            [x, STOREY_Y + panelHeight / 2, z],
        ),
        // A row of upright bricks closes the lower storey.
        block(BRICK_DARK, [width + 0.05, 0.05, depth + 0.05], [x, STOREY_Y, z]),
        ...createRoof(
            {
                back: MAIN.back + 0.01,
                front: MAIN.front - 0.01,
                left: MAIN.left - 0.01,
                right: MAIN.right + 0.01,
            },
            MAIN_HEIGHT,
            PANEL,
        ),
    ];
}

/** Creates a flat roof that lies behind a low wall with a dark cover. */
export function createRoof(bounds: Block, top: number, wall: string): Parts {
    const { depth, width, x, z } = getCenter(bounds);
    const base: number = top - PARAPET_HEIGHT;
    const thickness: number = 0.07;
    // The low wall would disappear in the distant model.
    if (getModelDetail() === 2) {
        return [
            block(
                ROOF,
                [width, PARAPET_HEIGHT, depth],
                [x, base + PARAPET_HEIGHT / 2, z],
            ),
        ];
    }

    const bars = [
        ...[-1, 1].map((side) => ({
            center: [x, z + (side * (depth - thickness)) / 2] as const,
            size: [width, thickness] as const,
        })),
        ...[-1, 1].map((side) => ({
            center: [x + (side * (width - thickness)) / 2, z] as const,
            size: [thickness, depth - thickness * 2] as const,
        })),
    ];

    return [
        box(ROOF, [width - 0.02, 0.02, depth - 0.02], [x, base + 0.005, z]),
        ...bars.flatMap(({ center, size }) => [
            block(
                wall,
                [size[0], PARAPET_HEIGHT, size[1]],
                [center[0], base + PARAPET_HEIGHT / 2, center[1]],
            ),
            block(
                FASCIA,
                [size[0] + 0.03, 0.03, size[1] + 0.03],
                [center[0], top + 0.01, center[1]],
            ),
        ]),
    ];
}

/** Creates a brick pavilion with a dark frame around its glass. */
function createPavilion(pavilion: Pavilion): Parts {
    const { depth, width, x, z } = getCenter(pavilion);
    const { doorSides, height, shops } = pavilion;
    const bodyHeight: number = height - PARAPET_HEIGHT;
    const glassWidth: number = width - 0.46;
    const share: number = glassWidth / shops.length;
    const centers: readonly number[] = shops.map(
        (_, index) => (index + 0.5) * share - glassWidth / 2,
    );
    const doorWidth: number = 0.18;
    const windowWidth: number = share - doorWidth - 0.15;
    const frameHeight: number = 1.12;

    return [
        block(BRICK, [width, bodyHeight, depth], [x, bodyHeight / 2, z]),
        block(CONCRETE, [width + 0.03, 0.1, depth + 0.03], [x, 0.085, z]),
        // Rows of upright bricks above the windows and below the edge.
        ...[1.21, height - 0.13].map((y) =>
            block(BRICK_DARK, [width + 0.026, 0.04, depth + 0.026], [x, y, z]),
        ),
        ...createRoof(pavilion, height, BRICK),
        ...placeOnWall(
            [
                box(
                    FASCIA,
                    [glassWidth + 0.1, frameHeight, 0.04],
                    [0, 0.06 + frameHeight / 2, 0],
                ),
                ...centers.flatMap((center, index) => [
                    ...createStorefront(
                        center - (doorSides[index] * (doorWidth + 0.07)) / 2,
                        windowWidth,
                    ),
                    ...createGlassDoor(
                        center + (doorSides[index] * (windowWidth + 0.07)) / 2,
                        doorWidth,
                    ),
                    ...[-1, 1].flatMap((side) =>
                        createOfficeWindow(
                            center + side * share * 0.245,
                            OFFICE_WINDOW_Y,
                            [share * 0.4, 0.3],
                        ),
                    ),
                ]),
                ...createSignBoard(shops, 0, SIGN_Y, glassWidth + 0.2),
                ...[-1, 1].flatMap((side) =>
                    createWallLamp(side * (width / 2 - 0.09)),
                ),
            ],
            'front',
            [x, pavilion.front],
        ),
    ];
}

/** Creates the entrances between the pavilions with offices above them. */
function createEntrances(): Parts {
    const [first, middle, last] = PAVILIONS;
    const wallZ: number = MAIN.front;
    const createOffices = (width: number): Parts =>
        [-1, 1].flatMap((side) => [
            ...createOfficeWindow(
                side * width * 0.24,
                OFFICE_WINDOW_Y,
                [0.3, 0.32],
            ),
            // Joints between the light panels.
            box(
                CONCRETE,
                [0.012, 0.5, 0.03],
                [side * width * 0.46, OFFICE_WINDOW_Y, -0.005],
            ),
        ]);
    const shopWidth: number = middle.left - first.right;
    const lobbyWidth: number = last.left - middle.right;

    return [
        // A small shop with a door beside its window.
        ...placeOnWall(
            [
                ...createOffices(shopWidth),
                ...createGlassDoor(0.27),
                ...createStorefront(-0.17, 0.46, 0.38),
                ...createCanopy(0, 0.55, shopWidth - 0.1),
                ...createSignBoard(['BOOKS'], 0, 0.67, 0.56),
            ],
            'front',
            [(first.right + middle.left) / 2, wallZ],
        ),
        // The lobby of the offices has a double door.
        ...placeOnWall(
            [
                ...createOffices(lobbyWidth),
                ...[-1, 1].flatMap((side) => [
                    ...createGlassDoor(side * 0.135, 0.2),
                    ...createWallLamp(side * 0.42),
                ]),
                ...createCanopy(0, 0.55, 0.86, 0.36),
                ...createSignBoard(['OFFICES'], 0, 0.67, 0.7),
            ],
            'front',
            [(middle.right + last.left) / 2, wallZ],
        ),
    ];
}

/** Creates a narrow side with a shop window at the corner. */
function createSide(side: 'left' | 'right', pavilion: Pavilion): Parts {
    const pavilionX: number = side === 'left' ? pavilion.left : pavilion.right;
    const mainX: number = side === 'left' ? MAIN.left : MAIN.right;
    const { depth, z } = getCenter(pavilion);
    const frameHeight: number = 1.12;
    const restZ: number = (pavilion.back + MAIN.back) / 2;

    return [
        ...placeOnWall(
            [
                box(
                    FASCIA,
                    [depth - 0.36, frameHeight, 0.04],
                    [0, 0.06 + frameHeight / 2, 0],
                ),
                ...createStorefront(0, depth - 0.5),
                ...createOfficeWindow(0, OFFICE_WINDOW_Y, [depth - 0.56, 0.3]),
                ...createSignBoard(pavilion.shops, 0, SIGN_Y, depth - 0.24),
                ...[-1, 1].flatMap((end) =>
                    createWallLamp(end * (depth / 2 - 0.08)),
                ),
            ],
            side,
            [pavilionX, z],
        ),
        ...placeOnWall(
            [-0.25, 0.25].flatMap((x) => [
                ...createOfficeWindow(x, 0.4, [0.28, 0.32]),
                ...createOfficeWindow(x, OFFICE_WINDOW_Y, [0.28, 0.32]),
            ]),
            side,
            [mainX, restZ],
        ),
    ];
}

/** Creates the wall at the parking and at the place for deliveries. */
function createBack(): Parts {
    const pierXs: readonly number[] = [-3.1, -1.55, 0, 1.55, 3.1];

    return [
        ...placeOnWall(
            [
                // Piers of brick divide the long wall.
                ...pierXs.map((x) =>
                    block(BRICK, [0.2, 1.16, 0.06], [x, 0.58, -0.02]),
                ),
                ...[-2.32, -0.78, 0.78, 2.32].flatMap((x) =>
                    [-0.3, 0.3].flatMap((offset) =>
                        createOfficeWindow(
                            x + offset,
                            OFFICE_WINDOW_Y,
                            [0.3, 0.28],
                        ),
                    ),
                ),
                ...createRollerGate(-2.2, 0.6),
                ...createServiceDoor(-2.76),
                ...[-0.78, 2.62].flatMap(createServiceDoor),
                // Customers from the parking enter the lobby here.
                ...[-1, 1].flatMap((side) => [
                    ...createGlassDoor(0.62 + side * 0.135, 0.2),
                    ...createWallLamp(0.62 + side * 0.3),
                ]),
                ...createCanopy(0.62, 0.55, 0.7, 0.24),
                ...createSignBoard(['ENTRANCE'], 0.62, 0.67, 0.5),
                ...[-0.35, 1.14, 2.05].flatMap((x) =>
                    createOfficeWindow(x, 0.42, [0.24, 0.16]),
                ),
                // Rain pipes with a box below the roof.
                ...[-1.4, 1.7].flatMap((x) => [
                    box(METAL, [0.035, 1.14, 0.035], [x, 0.63, -0.03]),
                    box(METAL, [0.08, 0.06, 0.06], [x, 1.18, -0.035]),
                ]),
                // Meters and cabinets of the shops.
                ...[-1.14, -1.24].map((x) =>
                    box(METAL, [0.07, 0.11, 0.06], [x, 0.36, -0.03]),
                ),
                block(CONCRETE, [0.2, 0.3, 0.09], [0.16, 0.24, -0.045]),
                ...createLadder(1.36),
            ],
            'back',
            [MAIN_X, MAIN.back],
        ),
    ];
}

/** Creates the ladder of the technicians to the roof. */
function createLadder(x: number): Parts {
    const height: number = 1.12;
    const rungCount: number = 12;

    return [
        ...[-1, 1].map((side) =>
            box(
                METAL,
                [0.012, height, 0.02],
                [x + side * 0.06, 0.26 + height / 2, -0.06],
            ),
        ),
        ...Array.from({ length: rungCount }, (_, index) =>
            box(
                METAL,
                [0.12, 0.012, 0.012],
                [x, 0.3 + (index * (height - 0.08)) / (rungCount - 1), -0.06],
            ),
        ),
    ];
}

function createRoofEquipment(): Parts {
    const top: number = MAIN_HEIGHT - PARAPET_HEIGHT + 0.015;

    return [
        // One air conditioner for each part of the building.
        ...createAirConditioner(-2.05, -0.95, top),
        ...createAirConditioner(0.35, -1.05, top),
        ...createAirConditioner(2.85, -0.95, top),
        block(METAL, [1.5, 0.08, 0.1], [-0.9, top + 0.06, -0.95]),
        block(METAL, [0.1, 0.08, 0.7], [1.85, top + 0.06, -1.15]),
        // Skylights above the corridors of the offices.
        ...[-1.3, -0.85, 1.6, 2.05].map((x) =>
            block(TRIM, [0.32, 0.06, 0.24], [x, top + 0.03, -1.85]),
        ),
        // Hatch at the end of the ladder.
        block(CONCRETE, [0.24, 0.1, 0.24], [-0.75, top + 0.05, -0.6]),
        ...[-0.3, 1.15, 1.4].map((x) =>
            cylinder(METAL, 0.045, 0.15, [x, top + 0.075, -0.65], 8, 'y'),
        ),
        // Condensers of the shops stand on the middle pavilion.
        ...[-0.1, 0.2, 0.5].map((x) =>
            block(METAL, [0.2, 0.18, 0.2], [x, 1.55, -1.95]),
        ),
    ];
}

/** Creates a unit with two fans on a low frame. */
export function createAirConditioner(x: number, z: number, y: number): Parts {
    return [
        block(ROOF, [0.62, 0.04, 0.4], [x, y + 0.02, z]),
        block(CONCRETE, [0.58, 0.2, 0.36], [x, y + 0.13, z]),
        ...[-1, 1].map((side) =>
            cylinder(
                ROOF,
                0.11,
                0.02,
                [x + side * 0.14, y + 0.235, z],
                12,
                'y',
            ),
        ),
        box(METAL, [0.5, 0.1, 0.375], [x, y + 0.13, z]),
    ];
}
