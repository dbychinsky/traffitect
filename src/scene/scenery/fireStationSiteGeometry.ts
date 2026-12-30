import type { BufferGeometry } from 'three';
import { assembleModel, block } from '#/scene/models/modelParts';
import { createFireStation } from '#/scene/scenery/fireStationGeometry';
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
    createNoParkingZone,
    createWheelchairSymbol,
} from '#/scene/scenery/parkingMarkings';
import {
    FIRE_SITE_DEPTH,
    FIRE_SITE_WIDTH,
    FIRE_STATION_BUILDING_X,
    FIRE_STATION_BUILDING_Z,
    FIRE_YARD_BOUNDS,
    FIRE_YARD_DRIVEWAY_WIDTH,
    FIRE_YARD_DRIVEWAY_X,
    FIRE_YARD_NO_PARKING_ZONE,
    FIRE_YARD_SIDE_ROW_X,
    FIRE_YARD_SIDE_SPACES,
    FIRE_YARD_SPACE_DEPTH,
    FIRE_YARD_SPACE_WIDTH,
    FIRE_YARD_STREET_SPACES_X,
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
const ARROW_Z: number = -2.14;
const CURB_WIDTH: number = 0.06;
/** From the edge of the asphalt to the middle of the row of bushes. */
const HEDGE_SETBACK: number = 0.2;
const HEDGE_STEP: number = 0.34;
/** The rows of bushes at the sides continue beside the station. */
const HEDGE_BACK_Z: number = 2.66;
const BACK_TREE_Z: number = FIRE_SITE_DEPTH / 2 - 0.45;
const SIDE_TREE_X: number = FIRE_SITE_WIDTH / 2 - 0.4;

const TREES = [createRoundTree, createMapleTree, createBirchTree] as const;

const TREE_PLACES: readonly (readonly [x: number, z: number])[] = [
    // Along the side street. No tree stands between the site and Main Street.
    ...[-4.05, -2.7, -1.35, 0, 1.35, 2.7].map((z) => [SIDE_TREE_X, z] as const),
    // Behind the station.
    ...[3.8, 2.75, 1.7, 0.65, -0.4, -1.45, -2.5, -3.55].map(
        (x) => [x, BACK_TREE_Z] as const,
    ),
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
        ...createYard(),
        ...createCurbs(),
        ...createWheelStops(),
        ...createHedges(),
        // Islands on both sides of the way in.
        ...createIsland(
            LEFT + FIRE_YARD_STREET_SPACES_X.length * FIRE_YARD_SPACE_WIDTH,
            DRIVEWAY_LEFT,
        ),
        ...createIsland(DRIVEWAY_RIGHT, RIGHT),
        ...TREE_PLACES.map(([x, z], index) =>
            TREES[index % TREES.length](index % 3).translate(x, 0, z),
        ),
    ]);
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
        ...FIRE_YARD_SIDE_SPACES.flatMap(createSpaceMarking),
        ...createSideRowLines(),
        ...createStreetRowLines(),
        ...createNoParkingZone(
            [FIRE_YARD_NO_PARKING_ZONE.x, FIRE_YARD_NO_PARKING_ZONE.z],
            [FIRE_YARD_NO_PARKING_ZONE.width, FIRE_YARD_NO_PARKING_ZONE.depth],
            10,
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
                [LEFT + index * FIRE_YARD_SPACE_WIDTH, STREET_ROW_Z],
                'detail',
            ),
    );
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
                createBush(x, z, index),
            ),
        ),
        ...(
            [
                [LEFT, DRIVEWAY_LEFT - CURB_WIDTH],
                [DRIVEWAY_RIGHT + CURB_WIDTH, RIGHT],
            ] as const
        ).flatMap(([left, right]) =>
            spread(left, right).flatMap((x, index) =>
                createBush(x, streetZ, index + 1),
            ),
        ),
    ];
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
            createBush(x, STREET_ROW_Z + offset, index),
        ),
    ];
}
