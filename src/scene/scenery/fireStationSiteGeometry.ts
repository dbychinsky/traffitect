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
import { flat } from '#/scene/scenery/groundGeometry';
import {
    createAmbulanceSymbol,
    createArrow,
    createGroundText,
    createNoParkingZone,
    createWheelchairSymbol,
} from '#/scene/scenery/parkingMarkings';
import {
    createSiteAsphalt,
    createSiteCurbs,
} from '#/scene/scenery/siteGroundGeometry';
import {
    FIRE_STATION_BUILDING_X,
    FIRE_STATION_BUILDING_Z,
    FIRE_YARD_BOUNDS,
    FIRE_YARD_DRIVEWAY_X,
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
import { FIRE_STATION_GROUND } from '#/scenery/siteGround';
import { sceneColors } from '#/shared/theme/colors';

type Parts = readonly BufferGeometry[];

const {
    roadCurbTop: CURB,
    roadMarking: LINE,
    sceneryConcrete: CONCRETE,
    roadSignRed: RED,
    sceneryAccessibleParking: ACCESSIBLE,
} = sceneColors;

const { front: FRONT, left: LEFT } = FIRE_YARD_BOUNDS;
/** Middle of the spaces along the street. */
const STREET_ROW_Z: number = FRONT + FIRE_YARD_SPACE_DEPTH / 2;
const ARROW_Z: number = FRONT + 0.65;

/**
 * Creates the site of a fire station: the building, a yard with a curb around
 * its asphalt, and spaces for visitors.
 */
export function createFireStationSite(): BufferGeometry {
    return assembleModel([
        createFireStation().translate(
            FIRE_STATION_BUILDING_X,
            0,
            FIRE_STATION_BUILDING_Z,
        ),
        ...createYard(),
        ...createRearGround(),
        ...createSiteCurbs(FIRE_STATION_GROUND),
        ...createWheelStops(),
        ...createFlagpole(FIRE_FLAGPOLE[0], FIRE_FLAGPOLE[2]),
    ]);
}

/** Creates the helipad and the open space behind the garage. */
function createRearGround(): Parts {
    const padX: number = -1.25;
    const padZ: number = 5.95;

    return [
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
        ...createSiteAsphalt(FIRE_STATION_GROUND),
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
