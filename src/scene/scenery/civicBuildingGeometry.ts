import type { BufferGeometry } from 'three';
import { assembleModel, block, cylinder } from '#/scene/models/modelParts';
import { houseColors, sceneColors } from '#/shared/theme/colors';

/*
 * Simple block models that show the place, the size, and the role of a
 * building. The front faces negative z, x runs along the width, and the ground
 * is at zero.
 */

type Parts = readonly BufferGeometry[];

interface Wing {
    readonly center: readonly [x: number, z: number];
    readonly size: readonly [width: number, depth: number];
    readonly roof: string;
    readonly storeys: number;
    readonly wall: string;
}

interface LShapeOptions {
    readonly armSide: -1 | 1;
    readonly armWidth: number;
    readonly frontDepth: number;
    readonly size: readonly [width: number, depth: number];
    readonly roof: string;
    readonly storeys: number;
    readonly wall: string;
}

const {
    depotDoor: DOOR,
    depotRoof: TEAL,
    depotRoofLight: TEAL_LIGHT,
    depotWall: CREAM,
    depotWindow: GLASS,
    roadMarking: LINE,
    roadSignRed: RED,
    sceneryBrick: BRICK,
    sceneryBrickLight: BRICK_LIGHT,
    sceneryConcrete: CONCRETE,
    sceneryCropGold: GOLD,
    sceneryLawnLight: LAWN,
    sceneryTrim: TRIM,
} = sceneColors;
const SLATE: string = houseColors[1].roof;
const TERRACOTTA: string = houseColors[0].roof;
const STOREY_HEIGHT: number = 0.6;
/** Walls stay inside the footprint, because the roof is slightly wider. */
const ROOF_OVERHANG: number = 0.05;
const SHOP_COLORS: readonly (readonly [wall: string, awning: string])[] = [
    [CREAM, TEAL],
    [BRICK_LIGHT, SLATE],
    [GOLD, BRICK],
    [BRICK, GOLD],
];

/** Creates a small square shop with an awning. */
export function createShop(variant: number): BufferGeometry {
    const [wall, awning] = SHOP_COLORS[variant];

    return assembleModel([
        ...createWing({
            center: [0, 0.1],
            size: [2.4, 1.9],
            roof: awning,
            storeys: 1,
            wall,
        }),
        block(awning, [2.2, 0.08, 0.24], [0, 0.46, -0.96]),
    ]);
}

/** Creates a two-storey shop in the shape of an L around its parking. */
export function createDepartmentStore(): BufferGeometry {
    return assembleModel([
        ...createLShape({
            armSide: -1,
            armWidth: 2.8,
            frontDepth: 2.4,
            size: [8, 6],
            roof: TEAL_LIGHT,
            storeys: 2,
            wall: BRICK_LIGHT,
        }),
        block(TEAL, [3.2, 0.3, 0.08], [-0.6, 0.62, -2.95]),
    ]);
}

/** Creates a city hall in the shape of an L with a corner tower. */
export function createCityHall(): BufferGeometry {
    return assembleModel([
        ...createLShape({
            armSide: 1,
            armWidth: 2.8,
            frontDepth: 2.4,
            size: [8, 6],
            roof: TRIM,
            storeys: 2,
            wall: CREAM,
        }),
        block(CREAM, [1.2, 1, 1.2], [2.5, 1.7, -1.8]),
        block(SLATE, [1.4, 0.14, 1.4], [2.5, 2.24, -1.8]),
    ]);
}

/** Creates a school in the shape of an L around its sports field. */
export function createSchool(): BufferGeometry {
    return assembleModel(
        createLShape({
            armSide: -1,
            armWidth: 3.4,
            frontDepth: 3,
            size: [14, 12],
            roof: TERRACOTTA,
            storeys: 2,
            wall: BRICK,
        }),
    );
}

/** Creates a red fire station with three gates and a hose tower. */
export function createFireStation(): BufferGeometry {
    return assembleModel([
        ...createWing({
            center: [0, 0.05],
            size: [4.6, 3.6],
            roof: BRICK,
            storeys: 1.4,
            wall: RED,
        }),
        ...createGates([-1.4, 0, 1.4], -1.76),
        block(RED, [0.9, 1.2, 0.9], [1.75, 1.2, 1.25]),
        block(TRIM, [1, 0.08, 1], [1.75, 1.84, 1.25]),
    ]);
}

/** Creates a police station with a blue band. */
export function createPoliceStation(): BufferGeometry {
    return assembleModel([
        ...createWing({
            center: [0, 0.05],
            size: [4.6, 3.6],
            roof: SLATE,
            storeys: 2,
            wall: CONCRETE,
        }),
        block(SLATE, [4.58, 0.2, 3.58], [0, 0.6, 0.05]),
        block(TRIM, [1, 0.46, 0.1], [0, 0.23, -1.78]),
    ]);
}

/** Creates a white ambulance station with two gates and a red cross. */
export function createAmbulanceStation(): BufferGeometry {
    return assembleModel([
        ...createWing({
            center: [0, 0.05],
            size: [3.4, 3.4],
            roof: TRIM,
            storeys: 1.4,
            wall: TRIM,
        }),
        ...createGates([-0.8, 0.8], -1.66),
        // The cross lies on the roof, where the camera sees it.
        block(RED, [1.5, 0.08, 0.46], [0, 0.93, 0.1]),
        block(RED, [0.46, 0.08, 1.5], [0, 0.93, 0.1]),
    ]);
}

/** Creates an oval running track around a lawn. */
export function createSportsField(): BufferGeometry {
    return assembleModel([
        ...createOval(BRICK_LIGHT, 2.45, 0.03),
        ...createOval(LINE, 1.85, 0.04),
        ...createOval(LAWN, 1.78, 0.05),
    ]);
}

function createLShape({
    armSide,
    armWidth,
    frontDepth,
    size: [width, depth],
    roof,
    storeys,
    wall,
}: LShapeOptions): Parts {
    const armDepth: number = depth - frontDepth;

    return [
        ...createWing({
            center: [0, (frontDepth - depth) / 2],
            size: [width, frontDepth],
            roof,
            storeys,
            wall,
        }),
        ...createWing({
            center: [(armSide * (width - armWidth)) / 2, frontDepth / 2],
            size: [armWidth, armDepth],
            roof,
            storeys,
            wall,
        }),
    ];
}

/** Creates a box with a flat roof and one band of windows on each storey. */
function createWing({
    center: [x, z],
    size: [width, depth],
    roof,
    storeys,
    wall,
}: Wing): Parts {
    const height: number = storeys * STOREY_HEIGHT;
    const wallWidth: number = width - ROOF_OVERHANG * 2;
    const wallDepth: number = depth - ROOF_OVERHANG * 2;

    return [
        block(wall, [wallWidth, height, wallDepth], [x, height / 2, z]),
        ...Array.from({ length: Math.floor(storeys) }, (_, storey) =>
            block(
                GLASS,
                [wallWidth + 0.03, 0.2, wallDepth + 0.03],
                [x, (storey + 0.55) * STOREY_HEIGHT, z],
            ),
        ),
        block(roof, [width, 0.07, depth], [x, height + 0.03, z]),
    ];
}

function createGates(positions: readonly number[], z: number): Parts {
    return positions.map((x) => block(DOOR, [1.05, 0.56, 0.08], [x, 0.28, z]));
}

/** Creates a flat oval along z with rounded ends. */
function createOval(color: string, radius: number, height: number): Parts {
    const straight: number = 3.1;

    return [
        block(color, [radius * 2, height, straight], [0, height / 2, 0]),
        ...[-1, 1].map((side) =>
            cylinder(
                color,
                radius,
                height,
                [0, height / 2, (side * straight) / 2],
                24,
                'y',
            ),
        ),
    ];
}
