import { CylinderGeometry, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
    assembleModel,
    blob,
    block,
    box,
    cylinder,
    getModelDetail,
    paint,
    type Vector,
} from '#/scene/models/modelParts';
import { createWindow } from '#/scene/scenery/buildingWindows';
import { createPanel, flat } from '#/scene/scenery/groundGeometry';
import {
    createAmbulanceSymbol,
    createArrow,
    createWheelchairSymbol,
} from '#/scene/scenery/parkingMarkings';
import {
    MEDICAL_CENTER_AISLE_X,
    MEDICAL_CENTER_NO_PARKING_ZONE,
    MEDICAL_CENTER_SPACE_DEPTH,
    MEDICAL_CENTER_SPACE_WIDTH,
    MEDICAL_CENTER_SPACES,
} from '#/scenery/medicalCenterLayout';
import { sceneColors } from '#/shared/theme/colors';

/*
 * The front faces negative z. The building stands on the negative x side, the
 * shared parking on the positive one, and the ambulance lane runs from the
 * parking under the canopy and back to the street.
 */

type Parts = readonly BufferGeometry[];

/** Bounds of a part of the building, seen from above. */
interface Block {
    readonly back: number;
    readonly front: number;
    readonly left: number;
    readonly right: number;
}

const {
    foliageDark: HEDGE,
    foliageLight: HEDGE_LIGHT,
    foliageMapleGold: FLOWER_GOLD,
    foliageTrunk: WOOD,
    roadCurbFace: JOINT,
    roadCurbTop: CURB,
    roadMarking: LINE,
    roadSidewalkTop: PAVING,
    roadSignRed: RED,
    sceneryBrick: BRICK,
    sceneryBrickLight: FLOWER_ROSE,
    sceneryConcrete: CONCRETE,
    sceneryLawn: LAWN,
    sceneryLot: ASPHALT,
    sceneryPineDark: CYPRESS,
    scenerySand: PATH,
    scenerySoil: SOIL,
    sceneryTrim: TRIM,
    serviceMetal: METAL,
    serviceVehicleDark: ROOF,
    serviceVehiclePaint: HATCH,
    depotWall: STONE,
    sceneryAccessibleParking: ACCESSIBLE,
    sceneryGlass: GLASS,
} = sceneColors;

/** Two storeys beside the parking, with the entrance for visitors. */
const CLINIC: Block = { back: 2.85, front: -1.45, left: -0.85, right: 0.4 };
/** One storey behind the canopy, below the glass hall. */
const LOBBY: Block = { back: 2.85, front: -1.5, left: -2, right: -0.85 };
/** One storey at the far side. */
const EMERGENCY: Block = { back: 2.5, front: -1.15, left: -2.9, right: -2 };
const CLINIC_HEIGHT: number = 1.2;
const LOBBY_HEIGHT: number = 0.82;
const EMERGENCY_HEIGHT: number = 0.72;
const CLINIC_X: number = (CLINIC.left + CLINIC.right) / 2;
const LOBBY_X: number = (LOBBY.left + LOBBY.right) / 2;
const EMERGENCY_X: number = (EMERGENCY.left + EMERGENCY.right) / 2;
const PATH_X: number = LOBBY_X + 0.1;
/** Ambulances leave to the street beside the canopy. */
const EXIT_X: number = -3.15;
/** Behind the paved exits, whose surface has the height of the lines. */
const STOP_LINE_Z: number = -2.72;
/** Height of the paved ground on which vehicles stand. */
export const MEDICAL_CENTER_GROUND_Y: number = 0.024;
const SITE_WIDTH: number = 8;
const SITE_DEPTH: number = 6;

/** Paved strip for patients between the emergency wing and the site edge. */
const PARK: Block = { back: 2.94, front: -1.34, left: -3.94, right: -2.9 };
/** Above the joints, which lie on the asphalt. */
const PAVING_Y: number = 0.046;
/** Beds and benches share a row at the outer curb; one bed fills a corner. */
const PARK_ROW_X: number = -3.71;
const PARK_BEDS: readonly (readonly [x: number, z: number])[] = [
    [PARK_ROW_X, -0.9],
    [PARK_ROW_X, 0.4],
    [PARK_ROW_X, 1.7],
    [PARK_ROW_X, 2.73],
    [-3.12, 2.73],
];
const PARK_BENCH_ROWS: readonly number[] = [-0.27, 1.05, 2.12];

const LANE_Z: number = -2.1;
const LANE_WIDTH: number = 0.84;
/** Side of the paved walkway at the parking. */
const WALKWAY_EDGE_X: number = 0.66;
const CANOPY_WIDTH: number = 1.5;
const CANOPY_FRONT: number = -2.86;

/**
 * Creates a medical center with one parking for visitors and ambulances.
 */
export function createMedicalCenter(): BufferGeometry {
    return mergeGeometries([
        ...createGround(),
        ...createParkPaving(),
        assembleModel([
            ...createBuilding(),
            ...createCanopy(),
            ...createGardens(),
            ...createParkDetails(),
            ...createParkingDetails(),
        ]),
    ]);
}

function createGround(): Parts {
    return [
        flat(ASPHALT, [SITE_WIDTH - 0.04, SITE_DEPTH - 0.04], [0, 0]),
        // Closes the gap between the park and the walkway behind the wing.
        flat(CONCRETE, [0.14, 0.42], [-2.83, 2.73], 'detail'),
        // Path and crossing for pedestrians.
        flat(PATH, [0.56, 0.45], [PATH_X, -2.755], 'detail'),
        ...[-0.2, 0, 0.2].map((x) =>
            flat(
                LINE,
                [0.08, LANE_WIDTH - 0.06],
                [PATH_X + x, LANE_Z],
                'detail',
            ),
        ),
        // Traffic drives in on the right, and both exits have a stop line.
        ...createArrow([MEDICAL_CENTER_AISLE_X - 0.36, -2.35], [0, 1]),
        ...createArrow([MEDICAL_CENTER_AISLE_X - 0.47, -2.33], [-1, 0]),
        ...createArrow([MEDICAL_CENTER_AISLE_X + 0.36, -2.35], [0, -1]),
        ...createArrow([EXIT_X, -2.35], [0, -1]),
        flat(
            LINE,
            [0.6, 0.06],
            [MEDICAL_CENTER_AISLE_X + 0.36, STOP_LINE_Z],
            'detail',
        ),
        flat(LINE, [1.2, 0.06], [EXIT_X, STOP_LINE_Z], 'detail'),
        ...MEDICAL_CENTER_SPACES.filter(
            ({ isAccessible, isReserved }) => isAccessible || isReserved,
        ).flatMap(({ isReserved, x, z }) => [
            flat(
                isReserved ? RED : ACCESSIBLE,
                [
                    MEDICAL_CENTER_SPACE_DEPTH - 0.04,
                    MEDICAL_CENTER_SPACE_WIDTH - 0.08,
                ],
                [x, z],
                'water',
            ),
            ...(isReserved
                ? createAmbulanceSymbol(x, z)
                : createWheelchairSymbol(x, z)),
        ]),
        ...([-1, 1] as const).flatMap((side) => {
            const row = MEDICAL_CENTER_SPACES.filter(
                (space) => space.side === side,
            );
            const back: number = row[0].z + MEDICAL_CENTER_SPACE_WIDTH / 2;
            const front: number =
                row[row.length - 1].z - MEDICAL_CENTER_SPACE_WIDTH / 2;
            const length: number = back - front;
            const lineCount: number =
                Math.round(length / MEDICAL_CENTER_SPACE_WIDTH) + 1;

            return [
                ...Array.from(
                    { length: lineCount },
                    (_, index) => back - index * MEDICAL_CENTER_SPACE_WIDTH,
                )
                    .filter((z) => side === 1 || !touchesNoParkingZone(z))
                    .map((z) =>
                        flat(
                            LINE,
                            [MEDICAL_CENTER_SPACE_DEPTH, 0.035],
                            [row[0].x, z],
                            'detail',
                        ),
                    ),
                ...row.map(({ x, z }) =>
                    flat(
                        LINE,
                        [0.035, MEDICAL_CENTER_SPACE_WIDTH],
                        [x + (side * MEDICAL_CENTER_SPACE_DEPTH) / 2, z],
                        'detail',
                    ),
                ),
            ];
        }),
        ...createNoParkingZone(),
        // The hatched area under the canopy stays free for ambulances.
        ...[-1, 1].flatMap((side) =>
            Array.from({ length: 4 }, (_, index) =>
                flat(
                    HATCH,
                    [0.07, 0.13],
                    [
                        LOBBY_X - 0.7 + index * 0.15,
                        LANE_Z + side * (LANE_WIDTH / 2 - 0.09),
                    ],
                    'detail',
                ),
            ),
        ),
    ];
}

function touchesNoParkingZone(z: number): boolean {
    const { length, z: center } = MEDICAL_CENTER_NO_PARKING_ZONE;

    return Math.abs(z - center) < length / 2 + 0.01;
}

/** Creates the yellow frame and the diagonal stripes before the entrance. */
function createNoParkingZone(): Parts {
    const { length, x, z } = MEDICAL_CENTER_NO_PARKING_ZONE;
    const lineWidth: number = 0.04;
    const halfWidth: number = MEDICAL_CENTER_SPACE_DEPTH / 2 - 0.02;
    const halfLength: number = length / 2 - 0.02;
    const reach: number = halfWidth + halfLength;
    const stripeCount: number = 8;
    const stripes: Parts = Array.from({ length: stripeCount }, (_, index) => {
        // Every stripe follows the line x + z = sum.
        const sum: number = -reach + ((index + 0.5) * 2 * reach) / stripeCount;
        const start: number = Math.max(-halfWidth, sum - halfLength);
        const end: number = Math.min(halfWidth, sum + halfLength);
        const middle: number = (start + end) / 2;

        return flat(
            HATCH,
            [(end - start) * Math.SQRT2, lineWidth],
            [0, 0],
            'detail',
        )
            .rotateY(Math.PI / 4)
            .translate(x + middle, 0, z + sum - middle);
    });

    return [
        ...stripes,
        ...[-1, 1].flatMap((side) => [
            flat(
                HATCH,
                [halfWidth * 2 + lineWidth, lineWidth],
                [x, z + side * halfLength],
                'detail',
            ),
            flat(
                HATCH,
                [lineWidth, halfLength * 2 + lineWidth],
                [x + side * halfWidth, z],
                'detail',
            ),
        ]),
        // Painted edge of the walkway.
        block(HATCH, [0.05, 0.07, length], [WALKWAY_EDGE_X - 0.02, 0.035, z]),
    ];
}

function createBuilding(): Parts {
    return [
        // Paved walkway around the building.
        block(CONCRETE, [3.42, 0.06, 4.56], [-1.05, 0.03, 0.64]),
        ...createVolume(CLINIC, CLINIC_HEIGHT, BRICK),
        ...createVolume(LOBBY, LOBBY_HEIGHT, STONE),
        ...createVolume(EMERGENCY, EMERGENCY_HEIGHT, BRICK),
        ...createClinicWindows(),
        ...createHall(),
        // Glazed front of the lobby under the canopy.
        createFrontPanel(GLASS, [0.84, 0.46], [LOBBY_X, 0.31, LOBBY.front]),
        ...[-0.42, 0, 0.42].map((x) =>
            createFrontPanel(
                TRIM,
                [0.03, 0.48],
                [LOBBY_X + x, 0.31, LOBBY.front - 0.012],
            ),
        ),
        // Emergency wing.
        ...createWindow(
            [EMERGENCY_X, 0.36, EMERGENCY.front],
            'street',
            [0.5, 0.24],
        ),
        ...[-0.45, 0.65, 1.75].flatMap((z) =>
            createWindow([EMERGENCY.left, 0.42, z], 'side', [0.72, 0.24]),
        ),
        // Glass door to the park.
        box(TRIM, [0.03, 0.42, 0.26], [EMERGENCY.left, 0.25, 0.1]),
        box(GLASS, [0.045, 0.36, 0.2], [EMERGENCY.left, 0.25, 0.1]),
        box(METAL, [0.06, 0.09, 0.015], [EMERGENCY.left, 0.25, 0.17]),
        ...createSign([EMERGENCY_X, 0.66, EMERGENCY.front], 'front', 0.13),
        ...createSign([CLINIC_X, 0.605, CLINIC.front], 'front', 0.11),
        ...createSign([CLINIC.right, 0.89, 0.7], 'parking', 0.17),
        ...createRoofEquipment(),
    ];
}

/** Creates walls with light bands and a dark roof behind a parapet. */
function createVolume(
    { back, front, left, right }: Block,
    height: number,
    wall: string,
): Parts {
    const width: number = right - left;
    const depth: number = back - front;
    const x: number = (left + right) / 2;
    const z: number = (front + back) / 2;

    return [
        block(wall, [width, height, depth], [x, height / 2, z]),
        // Concrete base of the walls.
        block(CONCRETE, [width + 0.03, 0.1, depth + 0.03], [x, 0.09, z]),
        block(TRIM, [width + 0.04, 0.06, depth + 0.04], [x, height + 0.01, z]),
        box(ROOF, [width - 0.06, 0.02, depth - 0.06], [x, height + 0.045, z]),
        ...(height > 1
            ? [
                  block(
                      TRIM,
                      [width + 0.03, 0.045, depth + 0.03],
                      [x, height / 2, z],
                  ),
              ]
            : []),
    ];
}

function createClinicWindows(): Parts {
    const x: number = CLINIC.right;

    return [
        // Two storeys along the parking, with the entrance for visitors.
        ...[-0.95, -0.1, 1.5, 2.35].flatMap((z) =>
            [0.33, 0.88].flatMap((y) =>
                createWindow([x, y, z], 'side', [0.66, 0.28]),
            ),
        ),
        ...createWindow([x, 0.3, 0.7], 'side', [0.6, 0.46]),
        block(RED, [0.3, 0.05, 0.84], [x + 0.12, 0.57, 0.7]),
        ...[0.33, 0.88].flatMap((y) =>
            createWindow([CLINIC_X, y, CLINIC.front], 'street', [0.84, 0.28]),
        ),
        // Rain pipes at the corners.
        ...[CLINIC.front + 0.06, CLINIC.back - 0.06].map((z) =>
            box(METAL, [0.03, CLINIC_HEIGHT, 0.03], [x + 0.015, 0.6, z]),
        ),
    ];
}

/** Creates the glass hall with a curved roof above the lobby. */
function createHall(): Parts {
    const base: number = LOBBY_HEIGHT;
    const wallHeight: number = 0.44;
    const width: number = 1;
    const front: number = -1.05;
    const back: number = 2.45;
    const length: number = back - front;
    const z: number = (front + back) / 2;
    const eaves: number = base + wallHeight;

    return [
        block(
            GLASS,
            [width, wallHeight, length],
            [LOBBY_X, base + wallHeight / 2, z],
        ),
        ...[-1, 1].flatMap((side) => [
            ...Array.from({ length: 5 }, (_, index) =>
                box(
                    TRIM,
                    [0.02, wallHeight, 0.04],
                    [
                        LOBBY_X + (side * width) / 2,
                        base + wallHeight / 2,
                        front + 0.04 + (index * (length - 0.08)) / 4,
                    ],
                ),
            ),
        ]),
        ...[-0.48, 0, 0.48].map((x) =>
            createFrontPanel(
                TRIM,
                [0.03, wallHeight],
                [LOBBY_X + x, base + wallHeight / 2, front],
            ),
        ),
        createFrontPanel(TRIM, [width, 0.035], [LOBBY_X, eaves, front]),
        // The gables are glass, and the roof leaves a small overhang.
        createVault(GLASS, width / 2, 0.26, length + 0.03, [LOBBY_X, eaves, z]),
        createVault(ROOF, width / 2 + 0.07, 0.31, length, [LOBBY_X, eaves, z]),
    ];
}

/** Creates the upper half of a flattened cylinder along z. */
function createVault(
    color: string,
    radius: number,
    rise: number,
    length: number,
    center: Vector,
): BufferGeometry {
    return paint(
        new CylinderGeometry(
            radius,
            radius,
            length,
            getModelDetail() === 0 ? 16 : 8,
            1,
            false,
            Math.PI / 2,
            Math.PI,
        )
            .rotateX(Math.PI / 2)
            .scale(1, rise / radius, 1)
            .translate(...center),
        color,
    );
}

function createCanopy(): Parts {
    const back: number = LOBBY.front;
    const depth: number = back - CANOPY_FRONT;
    const z: number = (back + CANOPY_FRONT) / 2;

    return [
        block(TRIM, [CANOPY_WIDTH, 0.05, depth], [LOBBY_X, 0.66, z]),
        block(RED, [CANOPY_WIDTH + 0.03, 0.09, depth], [LOBBY_X, 0.72, z]),
        block(TRIM, [CANOPY_WIDTH, 0.05, depth], [LOBBY_X, 0.78, z]),
        box(
            ROOF,
            [CANOPY_WIDTH - 0.08, 0.02, depth - 0.08],
            [LOBBY_X, 0.805, z],
        ),
        ...[-1, 1].flatMap((side) => {
            const x: number = LOBBY_X + side * (CANOPY_WIDTH / 2 - 0.16);

            return [
                block(CURB, [0.34, 0.07, 0.26], [x, 0.035, -2.7]),
                block(BRICK, [0.16, 0.6, 0.16], [x, 0.34, -2.7]),
            ];
        }),
        ...createSign([LOBBY_X, 0.72, CANOPY_FRONT], 'front', 0.1),
    ];
}

function createRoofEquipment(): Parts {
    const clinicTop: number = CLINIC_HEIGHT + 0.05;
    const emergencyTop: number = EMERGENCY_HEIGHT + 0.05;

    return [
        // Ventilation unit with an air duct.
        block(CONCRETE, [0.44, 0.18, 0.5], [CLINIC_X, clinicTop + 0.09, 0]),
        block(ROOF, [0.3, 0.02, 0.36], [CLINIC_X, clinicTop + 0.185, 0]),
        block(METAL, [0.09, 0.09, 1.3], [CLINIC_X, clinicTop + 0.07, 0.9]),
        ...[-0.25, 0.05, 0.35].map((x) =>
            block(
                METAL,
                [0.2, 0.2, 0.2],
                [CLINIC_X + x - 0.05, clinicTop + 0.1, 2.3],
            ),
        ),
        // Skylights.
        ...[-1, -0.65].map((z) =>
            block(TRIM, [0.24, 0.06, 0.2], [CLINIC_X, clinicTop + 0.03, z]),
        ),
        block(
            CONCRETE,
            [0.36, 0.14, 0.46],
            [EMERGENCY_X, emergencyTop + 0.07, 1],
        ),
        ...[-0.4, 2].map((z) =>
            cylinder(
                METAL,
                0.06,
                0.14,
                [EMERGENCY_X, emergencyTop + 0.07, z],
                10,
                'y',
            ),
        ),
    ];
}

function createGardens(): Parts {
    /** The front strip leaves the parking, the path, and the exit open. */
    const beds: readonly (readonly [left: number, right: number])[] = [
        [-0.45, 1.55],
        [3.15, 3.93],
    ];

    return [
        ...beds.flatMap(([left, right]) => {
            const width: number = right - left;
            const x: number = (left + right) / 2;
            const count: number = Math.round(width / 0.33);

            return [
                block(CURB, [width, 0.06, 0.34], [x, 0.03, -2.8]),
                block(LAWN, [width - 0.06, 0.03, 0.28], [x, 0.06, -2.8]),
                ...Array.from({ length: count }, (_, index) =>
                    createBush(
                        left + ((index + 0.5) * width) / count,
                        -2.8,
                        index,
                    ),
                ).flat(),
            ];
        }),
        // Lawn with cypresses and bushes beside the ambulance lane.
        block(CURB, [0.92, 0.06, 0.46], [EMERGENCY_X, 0.03, -1.42]),
        block(LAWN, [0.86, 0.03, 0.4], [EMERGENCY_X, 0.06, -1.42]),
        ...[-0.28, 0.28].map((x) =>
            cylinder(
                CYPRESS,
                0.11,
                0.85,
                [EMERGENCY_X + x, 0.48, -1.42],
                8,
                'y',
                0.015,
            ),
        ),
        ...createBush(EMERGENCY_X, -1.42, 1),
    ];
}

/** Creates light paving tiles; joints are too thin to show from far away. */
function createParkPaving(): Parts {
    const { back, front, left, right } = PARK;
    const width: number = right - left;
    const depth: number = back - front;
    if (getModelDetail() > 0) {
        return [
            createPanel(
                PAVING,
                [width, depth],
                [left + width / 2, PAVING_Y, front + depth / 2],
            ),
        ];
    }

    const columnCount: number = 4;
    const rowCount: number = 16;
    const joint: number = 0.018;
    const tileWidth: number = width / columnCount;
    const tileDepth: number = depth / rowCount;

    return [
        flat(
            JOINT,
            [width, depth],
            [left + width / 2, front + depth / 2],
            'detail',
        ),
        ...Array.from({ length: columnCount * rowCount }, (_, index) => {
            const column: number = index % columnCount;
            const row: number = Math.floor(index / columnCount);

            return createPanel(
                // A few darker tiles keep the surface from looking printed.
                (column * 3 + row * 5) % 7 === 0 ? CONCRETE : PAVING,
                [tileWidth - joint, tileDepth - joint],
                [
                    left + (column + 0.5) * tileWidth,
                    PAVING_Y,
                    front + (row + 0.5) * tileDepth,
                ],
            );
        }),
    ];
}

/** Creates the flower beds, benches, and lamps, and the edge to the lane. */
function createParkDetails(): Parts {
    const { front, left, right } = PARK;
    const benchX: number = PARK_ROW_X - 0.02;

    return [
        // Ambulances leave in front of this curb.
        block(
            CURB,
            [right - left, 0.07, 0.06],
            [(left + right) / 2 - 0.01, 0.035, front - 0.02],
        ),
        ...PARK_BEDS.flatMap(([x, z], index) => createFlowerBed(x, z, index)),
        // The benches face the building, and each one has a lamp beside it.
        ...PARK_BENCH_ROWS.flatMap((z) => [
            ...createBench(benchX, z),
            block(WOOD, [0.025, 0.1, 0.34], [benchX - 0.065, 0.21, z]),
            ...createLamp(benchX - 0.03, z + 0.26),
        ]),
        // Litter bin.
        cylinder(
            ROOF,
            0.045,
            0.14,
            [benchX - 0.02, 0.115, PARK_BENCH_ROWS[1] - 0.27],
            8,
            'y',
        ),
    ];
}

/** Creates a bed with a bush and small flowers on the side of the building. */
function createFlowerBed(x: number, z: number, index: number): Parts {
    const flowers: readonly string[] = [TRIM, FLOWER_ROSE, FLOWER_GOLD];

    return [
        block(CURB, [0.36, 0.09, 0.38], [x, 0.045, z]),
        block(SOIL, [0.3, 0.03, 0.32], [x, 0.09, z]),
        ...createBush(x - 0.04, z, index),
        ...(
            [
                [0.05, -0.13],
                [0.115, -0.075],
                [0.12, 0.01],
                [0.115, 0.09],
                [0.04, 0.135],
            ] as const
        ).map(([offsetX, offsetZ], flower) =>
            blob(
                flowers[(flower + index) % flowers.length],
                [0.07, 0.07, 0.07],
                [x + offsetX, 0.125, z + offsetZ],
            ),
        ),
    ];
}

/** Creates a round bush of two shades; the size changes along a row. */
function createBush(x: number, z: number, index: number): Parts {
    const size: number = [1, 0.84, 1.1, 0.92][index % 4];

    return [
        blob(
            index % 2 === 0 ? HEDGE : CYPRESS,
            [0.32 * size, 0.26 * size, 0.27 * size],
            [x, 0.15, z],
        ),
        blob(
            HEDGE_LIGHT,
            [0.2 * size, 0.15 * size, 0.18 * size],
            [x + 0.03, 0.15 + 0.08 * size, z - 0.03],
        ),
    ];
}

/** Creates curbs, wheel stops, lamps, and benches. */
function createParkingDetails(): Parts {
    const edgeX: number = SITE_WIDTH / 2 - 0.03;
    const edgeZ: number = SITE_DEPTH / 2 - 0.03;

    return [
        ...[-1, 1].map((side) =>
            block(
                CURB,
                [0.06, 0.07, SITE_DEPTH - 0.02],
                [side * edgeX, 0.035, 0],
            ),
        ),
        block(CURB, [SITE_WIDTH - 0.02, 0.07, 0.06], [0, 0.035, edgeZ]),
        ...MEDICAL_CENTER_SPACES.map(({ side, x, z }) =>
            block(
                CONCRETE,
                [0.05, 0.05, 0.32],
                [x + side * (MEDICAL_CENTER_SPACE_DEPTH / 2 - 0.05), 0.045, z],
            ),
        ),
        ...[-0.6, 2.75].flatMap((z) => createLamp(CLINIC.right + 0.2, z)),
        ...createLamp(PATH_X + 0.55, -2.8),
        ...[0.15, 1.25].flatMap((z) => createBench(CLINIC.right + 0.12, z)),
    ];
}

/** Creates a bench along a wall that runs in the z direction. */
function createBench(x: number, z: number): Parts {
    return [
        block(WOOD, [0.12, 0.03, 0.34], [x, 0.14, z]),
        box(METAL, [0.08, 0.07, 0.28], [x, 0.09, z]),
    ];
}

function createLamp(x: number, z: number): Parts {
    // A thinner post would disappear before its head does.
    const radius: number = getModelDetail() === 0 ? 0.015 : 0.023;

    return [
        cylinder(METAL, radius, 0.56, [x, 0.3, z], 6, 'y'),
        block(TRIM, [0.1, 0.05, 0.1], [x, 0.58, z]),
    ];
}

/** Creates a white plate with a red star of three bars. */
function createSign(
    [x, y, z]: Vector,
    facing: 'front' | 'parking',
    radius: number,
): Parts {
    return [
        box(TRIM, [radius * 2, radius * 2, 0.03], [0, 0, 0]),
        ...[0, 1, 2].map((index) =>
            box(
                RED,
                [radius * 1.6, radius * 0.42, 0.012],
                [0, 0, -0.02],
                Math.PI / 2 + (index * Math.PI) / 3,
            ),
        ),
    ].map((part) =>
        part.rotateY(facing === 'front' ? 0 : -Math.PI / 2).translate(x, y, z),
    );
}

/** Creates a panel on a wall that faces the street. */
function createFrontPanel(
    color: string,
    [width, height]: readonly [width: number, height: number],
    [x, y, z]: Vector,
): BufferGeometry {
    return box(color, [width, height, 0.02], [x, y, z]);
}
