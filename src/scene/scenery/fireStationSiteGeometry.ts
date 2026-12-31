import { RingGeometry, type BufferGeometry } from 'three';
import {
    assembleModel,
    block,
    box,
    cylinder,
    paint,
} from '#/scene/models/modelParts';
import { createFireStation } from '#/scene/scenery/fireStationGeometry';
import { createFlagpole } from '#/scene/scenery/americanFlag';
import { FIRE_FLAGPOLE } from '#/scene/scenery/sceneryFlag';
import {
    createBirchTree,
    createBush,
    createMapleTree,
    createRoundTree,
    flat,
} from '#/scene/scenery/groundGeometry';
import {
    createAmbulanceSymbol,
    createArrow,
    createGroundText,
    createNoParkingZone,
    createWheelchairSymbol,
} from '#/scene/scenery/parkingMarkings';
import {
    FIRE_SITE_DEPTH,
    FIRE_SITE_WIDTH,
    FIRE_REAR_DEPTH,
    FIRE_STATION_BUILDING_X,
    FIRE_STATION_BUILDING_Z,
    FIRE_YARD_BOUNDS,
    FIRE_YARD_DRIVEWAY_WIDTH,
    FIRE_YARD_DRIVEWAY_X,
    FIRE_YARD_ISLAND_DEPTH,
    FIRE_YARD_ISLAND_WIDTH,
    FIRE_YARD_NO_PARKING_ZONE,
    FIRE_YARD_SIDE_ROW_X,
    FIRE_YARD_SIDE_SPACES,
    FIRE_YARD_SPACE_DEPTH,
    FIRE_YARD_SPACE_WIDTH,
    FIRE_YARD_STREET_SPACES_X,
    LADDER_TRUCK_SPACE,
    type FireYardSpace,
    type FireYardSpaceUse,
} from '#/scenery/fireStationLayout';
import { sceneColors } from '#/shared/theme/colors';

type Parts = readonly BufferGeometry[];

const {
    roadCurbTop: CURB,
    roadMarking: LINE,
    sceneryConcrete: CONCRETE,
    sceneryLawn: LAWN,
    roadSignRed: RED,
    sceneryAccessibleParking: ACCESSIBLE,
    sceneryLot: ASPHALT,
} = sceneColors;

const { back: BACK, front: FRONT, left: LEFT, right: RIGHT } = FIRE_YARD_BOUNDS;
const STREET_Z: number = -FIRE_SITE_DEPTH / 2;
const DRIVEWAY_LEFT: number =
    FIRE_YARD_DRIVEWAY_X - FIRE_YARD_DRIVEWAY_WIDTH / 2;
const DRIVEWAY_RIGHT: number =
    FIRE_YARD_DRIVEWAY_X + FIRE_YARD_DRIVEWAY_WIDTH / 2;
/** Middle of the spaces along the street. */
const STREET_ROW_Z: number = FRONT + FIRE_YARD_SPACE_DEPTH / 2;
const ARROW_Z: number = FRONT + 0.65;
const CURB_WIDTH: number = 0.06;
/** From the edge of the asphalt to the middle of the row of bushes. */
const HEDGE_SETBACK: number = 0.2;
const HEDGE_STEP: number = 0.34;
/** The rows of bushes at the sides continue beside the station. */
const HEDGE_BACK_Z: number = 2.66;
const SIDE_TREE_X: number = FIRE_SITE_WIDTH / 2 - 0.4;

const TREES = [createRoundTree, createMapleTree, createBirchTree] as const;

const TREE_PLACES: readonly (readonly [x: number, z: number])[] = [
    // Along the side street. No tree stands between the site and Main Street.
    ...[-4.05, -2.7, -1.35, 0, 1.35, 2.7].map((z) => [SIDE_TREE_X, z] as const),
];

/**
 * Creates the site of a fire station: the building, a yard with a curb and
 * bushes around it, spaces for visitors, and trees.
 */
export function createFireStationSite(): BufferGeometry {
    return assembleModel([
        createFireStation().translate(
            FIRE_STATION_BUILDING_X,
            0,
            FIRE_STATION_BUILDING_Z,
        ),
        ...createSiteGround(),
        ...createYard(),
        ...createRearGround(),
        ...createCurbs(),
        ...createWheelStops(),
        ...createHedges(),
        ...createCornerIsland(),
        ...createFlagpole(FIRE_FLAGPOLE[0], FIRE_FLAGPOLE[2]),
        // Islands on both sides of the way in.
        ...createIsland(
            LEFT +
                FIRE_YARD_ISLAND_WIDTH +
                FIRE_YARD_STREET_SPACES_X.length * FIRE_YARD_SPACE_WIDTH,
            DRIVEWAY_LEFT,
        ),
        ...createIsland(DRIVEWAY_RIGHT, RIGHT),
        ...TREE_PLACES.map(([x, z], index) =>
            TREES[index % TREES.length](index % 3).translate(x, 0, z),
        ),
    ]);
}

/** Keeps the complete site on one continuous landscaped base. */
function createSiteGround(): Parts {
    return [
        flat(
            LAWN,
            [FIRE_SITE_WIDTH, FIRE_SITE_DEPTH + FIRE_REAR_DEPTH],
            [0, FIRE_REAR_DEPTH / 2],
            'access',
        ),
    ];
}

/** Creates the helipad and the open space behind the garage. */
function createRearGround(): Parts {
    const back: number = FIRE_SITE_DEPTH / 2 + FIRE_REAR_DEPTH;
    const padX: number = -1.25;
    const padZ: number = 5.95;
    const yardFront: number = 3.68;
    const yardBack: number = back - 0.92;
    const yardLeft: number = LEFT;
    const yardRight: number = RIGHT;
    const boundary: number = back - 0.3;
    const leftHedge: number = LEFT - HEDGE_SETBACK;
    const rightHedge: number = RIGHT + HEDGE_SETBACK;
    const trees: readonly (readonly [number, number])[] = [
        [-3.65, 4.7],
        [-3.65, 6.35],
        [3.8, 4.7],
        [3.8, 6.35],
        [-2.7, back - 0.48],
        [0, back - 0.48],
        [2.7, back - 0.48],
    ];
    const bush = (x: number, z: number, index: number): Parts =>
        trees.some(([treeX, treeZ]) => Math.hypot(x - treeX, z - treeZ) < 0.5)
            ? []
            : createYardBush(x, z, index);
    return [
        flat(
            ASPHALT,
            [yardRight - yardLeft, yardFront - BACK],
            [(yardLeft + yardRight) / 2, (BACK + yardFront) / 2],
        ),
        flat(
            ASPHALT,
            [yardRight - yardLeft, yardBack - yardFront],
            [(yardLeft + yardRight) / 2, (yardFront + yardBack) / 2],
        ),
        ...[yardLeft, yardRight].map((x) =>
            block(
                CURB,
                [CURB_WIDTH, 0.07, yardBack - yardFront],
                [x, 0.035, (yardFront + yardBack) / 2],
            ),
        ),
        block(
            CURB,
            [yardRight - yardLeft, 0.07, CURB_WIDTH],
            [(yardLeft + yardRight) / 2, 0.035, yardBack],
        ),
        paint(
            new RingGeometry(1.05, 1.12, 32)
                .rotateX(-Math.PI / 2)
                .translate(padX, 0.04, padZ),
            LINE,
        ),
        ...[-0.3, 0.3].map((x) =>
            flat(LINE, [0.12, 1.05], [padX + x, padZ], 'detail'),
        ),
        flat(LINE, [0.65, 0.12], [padX, padZ], 'detail'),
        ...spread(leftHedge, rightHedge).flatMap((x, index) =>
            bush(x, boundary, index),
        ),
        ...[leftHedge, rightHedge].flatMap((x) =>
            spread(HEDGE_BACK_Z, boundary).flatMap((z, index) =>
                bush(x, z, index),
            ),
        ),
        ...trees.map(([x, z], index) =>
            TREES[index % TREES.length](index % 3).translate(x, 0, z),
        ),
        ...createWaterTank(),
    ];
}

/** Adds a low water tank with a pump at the side of the rear yard. */
function createWaterTank(): Parts {
    const x: number = 2.5;
    const z: number = 6.4;
    return [
        block(CONCRETE, [1.35, 0.08, 1.35], [x - 0.18, 0.04, z]),
        ...[-0.35, 0.35].map((offset) =>
            block(CURB, [0.48, 0.14, 0.1], [x, 0.15, z + offset]),
        ),
        cylinder(sceneColors.serviceMetal, 0.25, 0.95, [x, 0.4, z], 16, 'z'),
        ...[-0.3, 0.3].map((offset) =>
            cylinder(
                sceneColors.serviceVehicleDark,
                0.26,
                0.04,
                [x, 0.4, z + offset],
                16,
                'z',
            ),
        ),
        cylinder(sceneColors.serviceMetal, 0.09, 0.08, [x, 0.68, z], 12, 'y'),
        box(sceneColors.sceneryTrim, [0.34, 0.3, 0.38], [x - 0.48, 0.23, z]),
        box(sceneColors.serviceMetal, [0.25, 0.06, 0.06], [x - 0.3, 0.3, z]),
        box(
            sceneColors.serviceMetal,
            [0.07, 0.07, 0.3],
            [x - 0.48, 0.2, z - 0.28],
        ),
        cylinder(
            sceneColors.sceneryWater,
            0.075,
            0.035,
            [x - 0.48, 0.2, z - 0.45],
            12,
            'z',
        ),
    ];
}

function createYard(): Parts {
    return [
        flat(
            ASPHALT,
            [RIGHT - LEFT, BACK - FRONT],
            [(LEFT + RIGHT) / 2, (FRONT + BACK) / 2],
        ),
        flat(
            ASPHALT,
            [FIRE_YARD_DRIVEWAY_WIDTH, FRONT - STREET_Z],
            [FIRE_YARD_DRIVEWAY_X, (STREET_Z + FRONT) / 2],
        ),
        // One lane leads in and one leads out.
        ...createArrow([FIRE_YARD_DRIVEWAY_X - 0.3, ARROW_Z], [0, 1]),
        ...createArrow([FIRE_YARD_DRIVEWAY_X + 0.3, ARROW_Z], [0, -1]),
        flat(
            LINE,
            [0.5, 0.06],
            [FIRE_YARD_DRIVEWAY_X + 0.3, FRONT + 0.28],
            'detail',
        ),
        ...FIRE_YARD_SIDE_SPACES.flatMap(createSpaceMarking),
        ...createSideRowLines(),
        ...createStreetRowLines(),
        ...createLadderTruckSpace(),
        ...createNoParkingZone(
            [FIRE_YARD_NO_PARKING_ZONE.x, FIRE_YARD_NO_PARKING_ZONE.z],
            [FIRE_YARD_NO_PARKING_ZONE.width, FIRE_YARD_NO_PARKING_ZONE.depth],
            25,
        ),
    ];
}

/** Creates the red frame of the space for the ladder truck and its name. */
function createLadderTruckSpace(): Parts {
    const { depth, width, x, z } = LADDER_TRUCK_SPACE;
    const line: number = 0.045;

    return [
        ...[-1, 1].flatMap((side) => [
            flat(
                RED,
                [line, depth],
                [x + (side * (width - line)) / 2, z],
                'detail',
            ),
            flat(
                RED,
                [width - line * 2, line],
                [x, z + (side * (depth - line)) / 2],
                'detail',
            ),
        ]),
        // Drivers on the way to the gates can read the word.
        ...createGroundText('FIRE', [0, 0], 0.034).map((part) =>
            part.rotateY(Math.PI / 2).translate(x, 0, z - depth / 2 - 0.12),
        ),
    ];
}

const SPACE_COLORS: Readonly<Record<FireYardSpaceUse, string | null>> = {
    accessible: ACCESSIBLE,
    emergency: RED,
    visitor: null,
};

/** Creates the coloured ground and the symbol of a reserved space. */
function createSpaceMarking({ use, z }: FireYardSpace): Parts {
    const color: string | null = SPACE_COLORS[use];
    const x: number = FIRE_YARD_SIDE_ROW_X;

    return [
        ...(color === null
            ? []
            : [
                  flat(
                      color,
                      [
                          FIRE_YARD_SPACE_DEPTH - 0.04,
                          FIRE_YARD_SPACE_WIDTH - 0.08,
                      ],
                      [x, z],
                      'water',
                  ),
              ]),
        ...(use === 'accessible' ? createWheelchairSymbol(x, z) : []),
        ...(use === 'emergency' ? createAmbulanceSymbol(x, z) : []),
    ];
}

/** Creates the lines between the spaces beside the way out. */
function createSideRowLines(): Parts {
    const back: number = FIRE_YARD_SIDE_SPACES[0].z + FIRE_YARD_SPACE_WIDTH / 2;

    return Array.from(
        { length: FIRE_YARD_SIDE_SPACES.length + 1 },
        (_, index) =>
            flat(
                LINE,
                [FIRE_YARD_SPACE_DEPTH, 0.035],
                [FIRE_YARD_SIDE_ROW_X, back - index * FIRE_YARD_SPACE_WIDTH],
                'detail',
            ),
    );
}

function createStreetRowLines(): Parts {
    return Array.from(
        { length: FIRE_YARD_STREET_SPACES_X.length + 1 },
        (_, index) =>
            flat(
                LINE,
                [0.035, FIRE_YARD_SPACE_DEPTH],
                [
                    LEFT +
                        FIRE_YARD_ISLAND_WIDTH +
                        index * FIRE_YARD_SPACE_WIDTH,
                    STREET_ROW_Z,
                ],
                'detail',
            ),
    );
}

/** Creates the planted island in the street-side corner of the yard. */
function createCornerIsland(): Parts {
    const width: number = FIRE_YARD_ISLAND_WIDTH;
    const depth: number = FIRE_YARD_ISLAND_DEPTH;
    const x: number = LEFT + width / 2;
    const z: number = FRONT + depth / 2;

    return [
        block(CURB, [width, 0.06, depth], [x, 0.03, z]),
        block(
            LAWN,
            [width - CURB_WIDTH, 0.03, depth - CURB_WIDTH],
            [x, 0.06, z],
        ),
        ...[-0.35, 0, 0.35].flatMap((offset, index) =>
            createYardBush(x, z + offset, index),
        ),
    ];
}

/** Creates the curb around the asphalt; it opens to the street and the gates. */
function createCurbs(): Parts {
    const half: number = CURB_WIDTH / 2;
    const curb = (
        [left, right]: readonly [left: number, right: number],
        [front, back]: readonly [front: number, back: number],
    ) =>
        block(
            CURB,
            [right - left, 0.07, back - front],
            [(left + right) / 2, 0.035, (front + back) / 2],
        );

    return [
        curb([LEFT - CURB_WIDTH, LEFT], [FRONT - CURB_WIDTH, BACK]),
        curb([RIGHT, RIGHT + CURB_WIDTH], [FRONT - CURB_WIDTH, BACK]),
        curb([LEFT, DRIVEWAY_LEFT], [FRONT - CURB_WIDTH, FRONT]),
        curb([DRIVEWAY_RIGHT, RIGHT], [FRONT - CURB_WIDTH, FRONT]),
        ...[DRIVEWAY_LEFT - half, DRIVEWAY_RIGHT + half].map((x) =>
            curb([x - half, x + half], [STREET_Z, FRONT - CURB_WIDTH]),
        ),
    ];
}

/** Creates a concrete bar at the closed end of every space. */
function createWheelStops(): Parts {
    const offset: number = FIRE_YARD_SPACE_DEPTH / 2 - 0.05;

    return [
        ...FIRE_YARD_SIDE_SPACES.map(({ z }) =>
            block(
                CONCRETE,
                [0.05, 0.05, 0.32],
                [FIRE_YARD_SIDE_ROW_X - offset, 0.045, z],
            ),
        ),
        ...FIRE_YARD_STREET_SPACES_X.map((x) =>
            block(
                CONCRETE,
                [0.32, 0.05, 0.05],
                [x, 0.045, STREET_ROW_Z - offset],
            ),
        ),
    ];
}

/** Creates the rows of bushes behind the curb. */
function createHedges(): Parts {
    const streetZ: number = FRONT - HEDGE_SETBACK + 0.02;

    return [
        ...[LEFT - HEDGE_SETBACK, RIGHT + HEDGE_SETBACK].flatMap((x) =>
            spread(FRONT, HEDGE_BACK_Z).flatMap((z, index) =>
                createYardBush(x, z, index),
            ),
        ),
        ...(
            [
                [LEFT, DRIVEWAY_LEFT - CURB_WIDTH],
                [DRIVEWAY_RIGHT + CURB_WIDTH, RIGHT],
            ] as const
        ).flatMap(([left, right]) =>
            spread(left, right).flatMap((x, index) =>
                createYardBush(x, streetZ, index + 1),
            ),
        ),
    ];
}

/** Alternates foliage shades and proportions without moving the planting. */
function createYardBush(x: number, z: number, index: number): Parts {
    const color: string =
        index % 2 === 0 ? sceneColors.foliageDark : sceneColors.sceneryPineDark;
    const height: number = [1, 1.18, 0.9, 1.1][index % 4];

    return createBush(x, z, index, color).map((part) =>
        part.scale(1, height, 1),
    );
}

/** Returns the middles of bushes which fill a stretch evenly. */
function spread(from: number, to: number): readonly number[] {
    const count: number = Math.round((to - from) / HEDGE_STEP);

    return Array.from(
        { length: count },
        (_, index) => from + ((index + 0.5) * (to - from)) / count,
    );
}

/** Creates a green island with two bushes beside the way in. */
function createIsland(left: number, right: number): Parts {
    const x: number = (left + right) / 2;
    const width: number = right - left;

    return [
        block(
            CURB,
            [width, 0.06, FIRE_YARD_SPACE_DEPTH],
            [x, 0.03, STREET_ROW_Z],
        ),
        block(
            LAWN,
            [width - CURB_WIDTH, 0.03, FIRE_YARD_SPACE_DEPTH - CURB_WIDTH],
            [x, 0.06, STREET_ROW_Z],
        ),
        ...[-0.2, 0.2].flatMap((offset, index) =>
            createYardBush(x, STREET_ROW_Z + offset, index),
        ),
    ];
}
