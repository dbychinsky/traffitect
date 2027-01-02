import type { BufferGeometry } from 'three';
import { block, box, getModelDetail, hull } from '#/scene/models/modelParts';
import {
    createAppleEmblem,
    createMarketDoors,
    createMarketSign,
    createMarketWindow,
    createPier,
    createSignLamp,
    createStripedAwning,
    createWallLantern,
} from '#/scene/scenery/groceryStoreFacade';
import {
    createRibs,
    createRoofUnit,
    createVent,
    measure,
} from '#/scene/scenery/localBusinessParts';
import { createMetalAwning } from '#/scene/scenery/localShopDetails';
import {
    createAirConditioner,
    createRoof,
} from '#/scene/scenery/shoppingCenterBuilding';
import {
    createOfficeWindow,
    createRollerGate,
    createServiceDoor,
    placeOnWall,
} from '#/scene/scenery/shoppingCenterFacade';
import {
    BUSINESS_SITES,
    GROCERY_DOCK_X,
    GROCERY_REAR_DOOR_X,
    type BusinessArea,
} from '#/scenery/localBusinessLayout';
import { sceneColors } from '#/shared/theme/colors';

/*
 * The grocery store: a brick hall with piers and a stone cornice. A gable of
 * wood marks each entrance, and a glass lantern lights the hall from the roof.
 */

type Parts = readonly BufferGeometry[];

/** Distinguishes the two appearances of the store. */
export interface GroceryStyle {
    readonly canvas: string;
    readonly name: string;
    readonly wall: string;
}

interface Gable {
    readonly area: BusinessArea;
    readonly eaves: number;
    readonly height: number;
}

const {
    sceneryConcrete: STONE,
    sceneryFrame: FRAME,
    sceneryGlass: GLASS,
    sceneryRoofSeam: SEAM,
    sceneryRoofSlate: METAL_ROOF,
    sceneryTrim: TRIM,
    sceneryWood: WOOD,
    sceneryWoodDark: WOOD_DARK,
} = sceneColors;

const { building: AREA, pathX: DOOR_X } = BUSINESS_SITES['grocery-store'];
const { depth: DEPTH, width: WIDTH, x: X, z: Z } = measure(AREA);

const WALL_HEIGHT: number = 0.92;
/** The flat roof lies this far below the top of its low wall. */
const ROOF_Y: number = WALL_HEIGHT - 0.085;
const PIER_HEIGHT: number = 0.71;
const AWNING_Y: number = 0.62;
/** Distance between the small blocks below the cornice. */
const DENTIL_SPACING: number = 0.115;
const ROOF_OVERHANG: number = 0.06;

const FRONT_GABLE: Gable = {
    area: {
        back: AREA.front + 0.92,
        front: AREA.front - 0.06,
        left: DOOR_X - 0.62,
        right: DOOR_X + 0.62,
    },
    eaves: 1,
    height: 0.33,
};
const REAR_GABLE: Gable = {
    area: {
        back: AREA.back + 0.06,
        front: AREA.back - 0.72,
        left: GROCERY_REAR_DOOR_X - 0.53,
        right: GROCERY_REAR_DOOR_X + 0.53,
    },
    eaves: 0.98,
    height: 0.28,
};
/** Middles of the three bays beside the entrance, and the piers around them. */
const FRONT_WINDOW_XS: readonly number[] = [-3.47, -2.65, -1.83];
const FRONT_PIER_XS: readonly number[] = [-3.88, -3.06, -2.24];

/** Creates the store without its surroundings. */
export function createGroceryBuilding(style: GroceryStyle): Parts {
    return [
        ...createHall(style),
        ...createFront(style),
        ...createParkingSide(style),
        ...createHedgeSide(style),
        ...createBack(style),
        ...createRoofscape(),
    ];
}

function createHall({ wall }: GroceryStyle): Parts {
    const around = (
        color: string,
        height: number,
        y: number,
        reach: number,
    ): BufferGeometry =>
        block(color, [WIDTH + reach * 2, height, DEPTH + reach * 2], [X, y, Z]);

    return [
        around(wall, WALL_HEIGHT - 0.1, (WALL_HEIGHT - 0.1) / 2, 0),
        around(STONE, 0.1, 0.05, 0.02),
        // A cornice in two steps closes the brick.
        around(STONE, 0.03, 0.776, 0.035),
        around(TRIM, 0.028, 0.804, 0.06),
        ...createDentils(),
        ...createRoof(AREA, WALL_HEIGHT, wall),
    ];
}

function createDentils(): Parts {
    if (getModelDetail() > 0) return [];
    const createRow = (length: number): Parts => {
        const count: number = Math.floor(length / DENTIL_SPACING);

        return Array.from({ length: count }, (_, index) =>
            box(
                STONE,
                [0.045, 0.035, 0.03],
                [((index + 0.5) / count - 0.5) * length, 0.745, -0.012],
            ),
        );
    };

    return [
        ...placeOnWall(createRow(WIDTH), 'front', [X, AREA.front]),
        ...placeOnWall(createRow(WIDTH), 'back', [X, AREA.back]),
        ...placeOnWall(createRow(DEPTH), 'right', [AREA.right, Z]),
    ];
}

/** Creates a higher part of wood with a pitched metal roof over an entrance. */
function createGablePart({ area, eaves, height }: Gable, wall: string): Parts {
    const { depth, width, x, z } = measure(area);
    const half: number = width / 2 + ROOF_OVERHANG;
    const angle: number = Math.atan2(height, half);
    const slope: number = Math.hypot(half, height) + 0.02;
    const length: number = depth + ROOF_OVERHANG * 2;
    const seamCount: number =
        getModelDetail() === 0 ? Math.round(length / 0.13) : 0;
    const roofY: number = eaves + height / 2;

    return [
        block(WOOD, [width, eaves, depth], [x, eaves / 2, z]),
        hull(
            WOOD,
            { maxX: half - 0.05, minX: 0.05 - half, width: depth, y: eaves },
            {
                maxX: 0.015,
                minX: -0.015,
                width: depth,
                y: eaves + height - 0.02,
            },
        ).translate(x, 0, z),
        // Brick at the corners carries the gable.
        ...[-1, 1].map((side) =>
            block(
                wall,
                [0.14, eaves - 0.03, depth + 0.03],
                [x + side * (width / 2 - 0.06), (eaves - 0.03) / 2, z],
            ),
        ),
        ...[-1, 1].map((side) =>
            block(
                STONE,
                [0.17, 0.035, depth + 0.06],
                [x + side * (width / 2 - 0.06), eaves - 0.03, z],
            ),
        ),
        ...[-1, 1].map((side) =>
            block(
                STONE,
                [0.17, 0.13, depth + 0.06],
                [x + side * (width / 2 - 0.06), 0.065, z],
            ),
        ),
        ...[-1, 1].flatMap((side) =>
            [
                block(METAL_ROOF, [slope, 0.032, length], [0, 0.016, 0]),
                ...Array.from({ length: seamCount }, (_, index) =>
                    box(
                        SEAM,
                        [slope, 0.014, 0.012],
                        [0, 0.037, ((index + 0.5) / seamCount - 0.5) * length],
                    ),
                ),
                // Light boards along both ends of the roof.
                ...[-1, 1].map((end) =>
                    block(
                        TRIM,
                        [slope, 0.055, 0.03],
                        [0, 0.002, (end * length) / 2],
                    ),
                ),
            ].map((part) =>
                part
                    .rotateZ(-side * angle)
                    .translate(x + (side * half) / 2, roofY, z),
            ),
        ),
        block(
            FRAME,
            [0.07, 0.03, length + 0.02],
            [x, eaves + height + 0.03, z],
        ),
    ];
}

function createFront({ canvas, name, wall }: GroceryStyle): Parts {
    const { area, eaves } = FRONT_GABLE;

    return [
        ...createGablePart(FRONT_GABLE, wall),
        ...placeOnWall(
            [
                ...createRibs(WOOD_DARK, 0.94, [0.72, eaves], 0.094),
                ...createMarketDoors(0, 0.96),
                ...createMetalAwning(METAL_ROOF, [0, 0.63], 1.3, 0.34),
                ...createCanopyPosts(0.58, 0.3),
                ...createMarketSign(name, [0, 0.855], 0.92),
                ...[-0.3, 0, 0.3].flatMap((x) => createSignLamp(x, 0.995)),
                ...createAppleEmblem(0, 1.13),
            ],
            'front',
            [DOOR_X, area.front],
        ),
        ...placeOnWall(
            [
                ...FRONT_WINDOW_XS.flatMap((x) => [
                    ...createMarketWindow(x - X, 0.62),
                    ...createStripedAwning(canvas, [x - X, AWNING_Y], 0.7),
                ]),
                ...createMarketWindow(0.07 - X, 0.24),
                ...FRONT_PIER_XS.flatMap((x) =>
                    createPier(wall, x - X, PIER_HEIGHT),
                ),
            ],
            'front',
            [X, AREA.front],
        ),
    ];
}

/** Creates two posts of timber with a beam and braces below a canopy. */
function createCanopyPosts(offset: number, distance: number): Parts {
    return [
        block(WOOD, [offset * 2 + 0.1, 0.045, 0.05], [0, 0.575, -distance]),
        ...[-1, 1].flatMap((side) => [
            block(WOOD, [0.05, 0.5, 0.05], [side * offset, 0.31, -distance]),
            block(
                STONE,
                [0.085, 0.07, 0.085],
                [side * offset, 0.09, -distance],
            ),
            box(
                WOOD_DARK,
                [0.15, 0.024, 0.026],
                [0, 0, 0],
                (side * Math.PI) / 4,
            ).translate(side * (offset - 0.055), 0.515, -distance),
        ]),
    ];
}

/** The side at the parking has windows around the row of carts. */
function createParkingSide({ canvas, wall }: GroceryStyle): Parts {
    return placeOnWall(
        [
            ...[
                { width: 0.72, x: -0.79 },
                { width: 0.5, x: 0.94 },
            ].flatMap(({ width, x }) => [
                ...createMarketWindow(x, width),
                ...createStripedAwning(canvas, [x, AWNING_Y], width + 0.08),
            ]),
            ...[-1.2, -0.27, 0.56, 1.22].flatMap((x) =>
                createPier(wall, x, PIER_HEIGHT),
            ),
        ],
        'right',
        [AREA.right, Z],
    );
}

function createHedgeSide({ wall }: GroceryStyle): Parts {
    return placeOnWall(
        [
            ...[-0.66, 0.66].flatMap((x) =>
                createOfficeWindow(x, 0.44, [0.4, 0.22]),
            ),
            ...[-1.27, 0, 1.27].flatMap((x) =>
                createPier(wall, x, PIER_HEIGHT),
            ),
        ],
        'left',
        [AREA.left, Z],
    );
}

/** Deliveries arrive at the left end, seen on a map, and customers at the right. */
function createBack({ canvas, name, wall }: GroceryStyle): Parts {
    const { area, eaves } = REAR_GABLE;
    // A wall at the back runs in the opposite direction.
    const alongBack = (x: number): number => X - x;

    return [
        ...createGablePart(REAR_GABLE, wall),
        ...placeOnWall(
            [
                ...createRibs(WOOD_DARK, 0.76, [0.72, eaves], 0.095),
                ...createMarketDoors(0, 0.8),
                ...createMetalAwning(METAL_ROOF, [0, 0.62], 1.1, 0.28),
                ...createMarketSign(name, [0, 0.845], 0.84, 0.18),
                ...[-0.22, 0.22].flatMap((x) => createSignLamp(x, 0.985)),
            ],
            'back',
            [GROCERY_REAR_DOOR_X, area.back],
        ),
        ...placeOnWall(
            [
                ...createRollerGate(alongBack(GROCERY_DOCK_X), 0.66),
                ...createMetalAwning(
                    METAL_ROOF,
                    [alongBack(GROCERY_DOCK_X), 0.63],
                    1.02,
                    0.3,
                ),
                ...createServiceDoor(alongBack(-2.25)),
                ...createMarketWindow(alongBack(-1.42), 0.56),
                ...createStripedAwning(
                    canvas,
                    [alongBack(-1.42), AWNING_Y],
                    0.64,
                ),
                ...[-3.88, -2.56, -1.86].flatMap((x) =>
                    createPier(wall, alongBack(x), PIER_HEIGHT),
                ),
                ...createWallLantern(alongBack(-1), 0.5),
            ],
            'back',
            [X, AREA.back],
        ),
    ];
}

/** Creates the lantern and a few machines on the flat roof. */
function createRoofscape(): Parts {
    return [
        ...createRoofLantern(-2.62, -0.28),
        ...createAirConditioner(-3.2, 0.72, ROOF_Y),
        ...createRoofUnit(-1.95, ROOF_Y, 0.74),
        ...createVent(-1.5, ROOF_Y, 0.7),
        ...createVent(-3.66, ROOF_Y, -1.1),
    ];
}

/** Creates a long skylight with glazed sides under a pitched metal roof. */
function createRoofLantern(x: number, z: number): Parts {
    const length: number = 1.5;
    const width: number = 0.5;
    const glassY: number = ROOF_Y + 0.115;
    const eaves: number = ROOF_Y + 0.17;
    const rise: number = 0.13;
    const half: number = width / 2 + 0.05;
    const slope: number = Math.hypot(half, rise) + 0.012;
    const angle: number = Math.atan2(rise, half);
    const paneCount: number = 7;
    const seamCount: number = getModelDetail() === 0 ? 12 : 0;

    return [
        block(
            STONE,
            [length + 0.06, 0.07, width + 0.06],
            [x, ROOF_Y + 0.035, z],
        ),
        box(GLASS, [length, 0.11, width], [x, glassY, z]),
        ...Array.from({ length: paneCount + 1 }, (_, index) =>
            box(
                TRIM,
                [0.022, 0.11, width + 0.016],
                [x + (index / paneCount - 0.5) * (length - 0.01), glassY, z],
            ),
        ),
        hull(
            TRIM,
            { maxX: length / 2, minX: -length / 2, width, y: eaves - 0.01 },
            {
                maxX: length / 2,
                minX: -length / 2,
                width: 0.02,
                y: eaves + rise - 0.01,
            },
        ).translate(x, 0, z),
        ...[-1, 1].flatMap((side) =>
            [
                block(METAL_ROOF, [length + 0.12, 0.026, slope], [0, 0.013, 0]),
                ...Array.from({ length: seamCount }, (_, index) =>
                    box(
                        SEAM,
                        [0.011, 0.012, slope],
                        [
                            ((index + 0.5) / seamCount - 0.5) * (length + 0.12),
                            0.031,
                            0,
                        ],
                    ),
                ),
            ].map((part) =>
                part
                    .rotateX(side * angle)
                    .translate(x, eaves + rise / 2, z + (side * half) / 2),
            ),
        ),
        block(
            FRAME,
            [length + 0.14, 0.024, 0.05],
            [x, eaves + rise + 0.024, z],
        ),
    ];
}
