import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TOWN_NAME } from '#/scenery/townName';
import {
    assembleModel,
    blob,
    block,
    box,
    cylinder,
    getModelDetail,
    type Vector,
} from '#/scene/models/modelParts';
import {
    createReflections,
    createWindow,
} from '#/scene/scenery/buildingWindows';
import {
    createLettering,
    createPoliceEmblem,
} from '#/scene/scenery/policeSignage';
import { flat } from '#/scene/scenery/groundGeometry';
import {
    createAmbulanceSymbol,
    createArrow,
    createGroundText,
    createWheelchairSymbol,
} from '#/scene/scenery/parkingMarkings';
import {
    POLICE_STATION_AISLE_X,
    POLICE_STATION_PARKING_Z,
    POLICE_STATION_SPACE_DEPTH,
    POLICE_STATION_SPACE_WIDTH,
    POLICE_STATION_SPACES,
    type PoliceStationSpace,
    type PoliceStationSpaceUse,
} from '#/scenery/policeStationLayout';
import { sceneColors } from '#/shared/theme/colors';

/*
 * The front faces negative z. The L-shaped brick building stands behind a lawn
 * on the negative x side, and its wing closes the parking at the back.
 *
 * All parts are placed around the middle of the parking. The complete model is
 * then moved, because the wing shifts the middle of the site.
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
    ambulanceEmblem: BLUE,
    foliageDark: HEDGE,
    foliageLight: HEDGE_LIGHT,
    foliageTrunk: WOOD,
    policeFascia: FASCIA,
    policePanelWhite: WHITE,
    roadCurbTop: CURB,
    roadMarking: LINE,
    roadSignRed: RED,
    sceneryAccessibleParking: ACCESSIBLE,
    sceneryBrick: BRICK,
    sceneryConcrete: CONCRETE,
    sceneryGlass: GLASS,
    sceneryLawn: LAWN,
    sceneryLot: ASPHALT,
    sceneryTrim: TRIM,
    serviceMetal: METAL,
    serviceVehicleDark: ROOF,
    vehicleFront: LIGHT,
} = sceneColors;

const SITE_WIDTH: number = 7;
const SITE_DEPTH: number = 8;
const SITE_Z: number = -POLICE_STATION_PARKING_Z;
const FRONT_Z: number = SITE_Z - SITE_DEPTH / 2;
const SPACES: readonly PoliceStationSpace[] = POLICE_STATION_SPACES.map(
    (space) => ({ ...space, z: space.z - POLICE_STATION_PARKING_Z }),
);

/** One storey with the offices beside the parking. */
const OFFICES: Block = { back: 2.95, front: -0.75, left: -3.1, right: 0 };
/** Wing behind the parking, which makes the building L-shaped. */
const WING: Block = { back: 5, front: 2.95, left: -3.1, right: 3.3 };
/** Higher entrance hall with the dark band and the lettering. */
const HALL: Block = { back: 0.3, front: -1.2, left: -2.75, right: -1.15 };
const OFFICES_HEIGHT: number = 0.74;
const HALL_HEIGHT: number = 1.02;
const FASCIA_HEIGHT: number = 0.26;
const NAME_LINES: readonly string[] = [
    TOWN_NAME.toUpperCase(),
    'POLICE DEPARTMENT',
];
const HALL_X: number = (HALL.left + HALL.right) / 2;
/** The band and its columns stand in front of the glass. */
const PORTICO_Z: number = -1.52;

/** Half of the free way between the rows; the lawns continue their edges. */
const DRIVE_HALF_WIDTH: number =
    SPACES[SPACES.length - 1].x -
    POLICE_STATION_SPACE_DEPTH / 2 -
    POLICE_STATION_AISLE_X;
const LAWN_RIGHT: number = POLICE_STATION_AISLE_X - DRIVE_HALF_WIDTH;
const OUTER_LAWN_LEFT: number = POLICE_STATION_AISLE_X + DRIVE_HALF_WIDTH;
const LAWN_BACK: number = -1.74;
const PATH_WIDTH: number = 0.56;

/** Creates a police station with a parking for patrol cars and visitors. */
export function createPoliceStation(): BufferGeometry {
    return mergeGeometries([
        ...createGround(),
        assembleModel([
            ...createBuilding(),
            ...createPortico(),
            ...createRoof(),
            ...createLawns(),
            ...createFlag(0.55, -2.3),
            ...createMast(-2.75, 4.6),
            ...createParkingDetails(),
        ]),
    ]).translate(0, 0, POLICE_STATION_PARKING_Z);
}

function createGround(): Parts {
    return [
        flat(ASPHALT, [SITE_WIDTH - 0.04, SITE_DEPTH - 0.04], [0, SITE_Z]),
        // One lane leads in on the right, and one leads out.
        flat(
            LINE,
            [0.5, 0.06],
            [POLICE_STATION_AISLE_X + 0.33, FRONT_Z + 0.28],
            'detail',
        ),
        ...createArrow([POLICE_STATION_AISLE_X - 0.33, FRONT_Z + 0.65], [0, 1]),
        ...createArrow(
            [POLICE_STATION_AISLE_X + 0.33, FRONT_Z + 0.65],
            [0, -1],
        ),
        ...SPACES.flatMap(createSpaceMarking),
        ...([-1, 1] as const).flatMap((side) => {
            const row = SPACES.filter((space) => space.side === side);
            const back: number = row[0].z + POLICE_STATION_SPACE_WIDTH / 2;

            return Array.from({ length: row.length + 1 }, (_, index) =>
                flat(
                    LINE,
                    [POLICE_STATION_SPACE_DEPTH, 0.035],
                    [row[0].x, back - index * POLICE_STATION_SPACE_WIDTH],
                    'detail',
                ),
            );
        }),
    ];
}

const SPACE_COLORS: Readonly<Record<PoliceStationSpaceUse, string | null>> = {
    accessible: ACCESSIBLE,
    emergency: RED,
    patrol: null,
    visitor: null,
};

/** Creates the coloured ground of a reserved space. */
function createSpaceMarking({ use, x, z }: PoliceStationSpace): Parts {
    const color: string | null = SPACE_COLORS[use];

    return [
        ...(color === null
            ? []
            : [
                  flat(
                      color,
                      [
                          POLICE_STATION_SPACE_DEPTH - 0.04,
                          POLICE_STATION_SPACE_WIDTH - 0.08,
                      ],
                      [x, z],
                      'water',
                  ),
              ]),
        ...(use === 'accessible' ? createWheelchairSymbol(x, z) : []),
        ...(use === 'emergency' ? createAmbulanceSymbol(x, z) : []),
        ...(use === 'patrol'
            ? createGroundText('POLICE', [x + 0.2, z], 0.022)
            : []),
    ];
}

function createBuilding(): Parts {
    return [
        // Paved walkway around the building.
        block(CONCRETE, [3.42, 0.06, 4.45], [-1.45, 0.03, 0.575]),
        block(CONCRETE, [6.56, 0.06, 2.32], [0.12, 0.03, 3.96]),
        ...createVolume(OFFICES, OFFICES_HEIGHT),
        ...createVolume(WING, OFFICES_HEIGHT),
        ...createVolume(HALL, HALL_HEIGHT),
        ...createWingDoor(1.95),
        ...[0.55, 1.25, 2.65].flatMap((x) =>
            createWindow([x, 0.4, WING.front], 'street', [0.46, 0.26]),
        ),
        ...[-2.5, -1.4, -0.3, 0.8, 1.9, 2.8].flatMap((x) =>
            createWindow([x, 0.4, WING.back], 'street', [0.5, 0.26]),
        ),
        ...[3.5, 4.4].flatMap((z) =>
            createWindow([WING.right, 0.4, z], 'side', [0.5, 0.26]),
        ),
        // Dark band above the windows at the parking.
        block(
            FASCIA,
            [0.08, 0.2, 2.2],
            [OFFICES.right + 0.02, OFFICES_HEIGHT - 0.09, 1.15],
        ),
        ...[0.5, 1.15, 1.8].flatMap((z) =>
            createWindow([OFFICES.right, 0.37, z], 'side', [0.44, 0.26]),
        ),
        ...[-2.93, -0.72, -0.28].flatMap((x) =>
            createWindow([x, 0.38, OFFICES.front], 'street', [0.26, 0.28]),
        ),
        ...[-0.2, 0.7, 1.6, 2.6, 3.7].flatMap((z) =>
            createWindow([OFFICES.left, 0.4, z], 'side', [0.5, 0.26]),
        ),
        ...createSideEntrance(-0.36),
        // Rain pipes at the corners.
        ...(
            [
                [WING.left, WING.back],
                [WING.right, WING.back],
                [WING.right, WING.front],
                [OFFICES.left, OFFICES.front],
            ] as const
        ).map(([x, z]) =>
            box(
                METAL,
                [0.03, OFFICES_HEIGHT, 0.03],
                [x, OFFICES_HEIGHT / 2, z],
            ),
        ),
        // Glazed front of the hall with two doors.
        box(GLASS, [1.3, 0.6, 0.03], [HALL_X, 0.37, HALL.front]),
        ...[-0.62, -0.31, 0, 0.31, 0.62].map((x) =>
            box(TRIM, [0.03, 0.62, 0.05], [HALL_X + x, 0.37, HALL.front]),
        ),
        box(TRIM, [1.3, 0.03, 0.05], [HALL_X, 0.53, HALL.front]),
        ...[-0.465, -0.155, 0.155, 0.465].flatMap((x) =>
            createReflections([0.28, 0.44]).map((part) =>
                part.translate(HALL_X + x, 0.3, HALL.front),
            ),
        ),
        ...[-0.05, 0.05].map((x) =>
            box(METAL, [0.015, 0.12, 0.07], [HALL_X + x, 0.3, HALL.front]),
        ),
    ];
}

/** Creates brick walls with a concrete base and a dark roof. */
function createVolume(
    { back, front, left, right }: Block,
    height: number,
): Parts {
    const width: number = right - left;
    const depth: number = back - front;
    const x: number = (left + right) / 2;
    const z: number = (front + back) / 2;

    return [
        block(BRICK, [width, height, depth], [x, height / 2, z]),
        block(CONCRETE, [width + 0.03, 0.1, depth + 0.03], [x, 0.08, z]),
        block(
            FASCIA,
            [width + 0.05, 0.07, depth + 0.05],
            [x, height + 0.005, z],
        ),
        box(ROOF, [width - 0.06, 0.02, depth - 0.06], [x, height + 0.045, z]),
        // Light cornice below the roof.
        block(TRIM, [width + 0.03, 0.035, depth + 0.03], [x, height - 0.05, z]),
    ];
}

/** Creates the staff door between the wing and the parking. */
function createWingDoor(x: number): Parts {
    const z: number = WING.front;

    return [
        box(TRIM, [0.36, 0.48, 0.03], [x, 0.29, z]),
        box(GLASS, [0.28, 0.42, 0.045], [x, 0.28, z]),
        ...createReflections([0.28, 0.42]).map((part) =>
            part.translate(x, 0.28, z),
        ),
        box(METAL, [0.014, 0.1, 0.07], [x + 0.1, 0.27, z]),
        block(FASCIA, [0.5, 0.05, 0.2], [x, 0.6, z - 0.09]),
        box(TRIM, [0.3, 0.012, 0.14], [x, 0.066, z - 0.1]),
    ];
}

/** Creates the second entrance, for visitors who come from the parking. */
function createSideEntrance(z: number): Parts {
    const x: number = OFFICES.right;

    return [
        box(TRIM, [0.03, 0.48, 0.52], [x, 0.29, z]),
        ...[-1, 1].flatMap((side) => [
            box(GLASS, [0.045, 0.42, 0.21], [x, 0.28, z + side * 0.12]),
            ...createReflections([0.21, 0.42]).map((part) =>
                part.rotateY(Math.PI / 2).translate(x, 0.28, z + side * 0.12),
            ),
            box(METAL, [0.07, 0.1, 0.014], [x, 0.27, z + side * 0.03]),
        ]),
        // Canopy on two brick posts over a light mat.
        block(FASCIA, [0.3, 0.08, 0.66], [x + 0.13, 0.6, z]),
        block(TRIM, [0.31, 0.02, 0.67], [x + 0.13, 0.55, z]),
        ...[-1, 1].map((side) =>
            block(BRICK, [0.06, 0.5, 0.06], [x + 0.22, 0.31, z + side * 0.29]),
        ),
        box(TRIM, [0.18, 0.012, 0.4], [x + 0.13, 0.066, z]),
        ...createWallLamp([x + 0.03, 0.5, z]),
    ];
}

/** Creates the dark band on brick columns with the lettering. */
function createPortico(): Parts {
    const depth: number = HALL.front - PORTICO_Z + 0.1;
    const y: number = HALL_HEIGHT - FASCIA_HEIGHT / 2 - 0.04;

    return [
        block(
            FASCIA,
            [1.74, FASCIA_HEIGHT, depth],
            [HALL_X, y, PORTICO_Z + depth / 2],
        ),
        ...[-0.78, -0.36, 0.36, 0.78].map((x) =>
            block(
                BRICK,
                [0.12, HALL_HEIGHT - FASCIA_HEIGHT, 0.12],
                [
                    HALL_X + x,
                    (HALL_HEIGHT - FASCIA_HEIGHT) / 2,
                    PORTICO_Z + 0.08,
                ],
            ),
        ),
        ...NAME_LINES.flatMap((line, index) =>
            createLettering(
                line,
                [HALL_X + 0.12, y + 0.055 - index * 0.11, PORTICO_Z],
                1.36,
            ),
        ),
        // Small emblem of the police next to the name.
        ...createPoliceEmblem([HALL_X - 0.59, y, PORTICO_Z], 0.18),
        // The same name for drivers on the parking.
        ...createLettering(NAME_LINES.join(' '), [0, 0, 0], 2.08).map((part) =>
            part
                .rotateY(-Math.PI / 2)
                .translate(OFFICES.right + 0.06, OFFICES_HEIGHT - 0.09, 1.15),
        ),
        ...[-0.57, 0.57].flatMap((x) =>
            createWallLamp([
                HALL_X + x,
                y - FASCIA_HEIGHT / 2 - 0.025,
                PORTICO_Z + 0.05,
            ]),
        ),
    ];
}

function createWallLamp([x, y, z]: Vector): Parts {
    return [box(LIGHT, [0.05, 0.05, 0.05], [x, y, z])];
}

function createRoof(): Parts {
    const top: number = OFFICES_HEIGHT + 0.05;

    return [
        // Air conditioning with a duct, a skylight, and pipes.
        block(CONCRETE, [0.46, 0.18, 0.4], [-0.7, top + 0.09, 1.7]),
        block(ROOF, [0.32, 0.02, 0.28], [-0.7, top + 0.185, 1.7]),
        block(METAL, [0.09, 0.08, 0.8], [-0.7, top + 0.05, 1.1]),
        block(CONCRETE, [0.34, 0.14, 0.34], [-1.5, top + 0.07, 1.8]),
        block(TRIM, [0.3, 0.05, 0.3], [-0.6, top + 0.02, 0.1]),
        ...[0.8, 1.2].map((z) =>
            cylinder(METAL, 0.045, 0.14, [-1.95, top + 0.07, z], 8, 'y'),
        ),
        // Equipment of the wing.
        block(CONCRETE, [0.5, 0.18, 0.42], [1.2, top + 0.09, 4]),
        block(ROOF, [0.36, 0.02, 0.3], [1.2, top + 0.185, 4]),
        block(METAL, [1.1, 0.08, 0.09], [0.35, top + 0.05, 4]),
        ...[2.2, 2.7].map((x) =>
            block(TRIM, [0.3, 0.05, 0.3], [x, top + 0.02, 3.9]),
        ),
        block(
            CONCRETE,
            [0.36, 0.13, 0.36],
            [HALL_X, HALL_HEIGHT + 0.12, -0.35],
        ),
    ];
}

/** Creates the lawns on both sides of the path to the doors. */
function createLawns(): Parts {
    const pathLeft: number = -2 - PATH_WIDTH / 2;
    const pathRight: number = -2 + PATH_WIDTH / 2;
    const edge: number = SITE_WIDTH / 2 - 0.06;
    const depth: number = LAWN_BACK - FRONT_Z - 0.06;
    const z: number = (LAWN_BACK + FRONT_Z) / 2 + 0.02;

    return [
        block(
            CONCRETE,
            [PATH_WIDTH, 0.06, LAWN_BACK - FRONT_Z],
            [-2, 0.03, (LAWN_BACK + FRONT_Z) / 2],
        ),
        ...(
            [
                [-edge, pathLeft],
                [pathRight, LAWN_RIGHT],
            ] as const
        ).flatMap(([left, right]) => [
            block(
                CURB,
                [right - left, 0.06, depth],
                [(left + right) / 2, 0.03, z],
            ),
            block(
                LAWN,
                [right - left - 0.06, 0.03, depth - 0.06],
                [(left + right) / 2, 0.06, z],
            ),
        ]),
        // Green strip along the far side of the building.
        block(LAWN, [0.24, 0.05, 6.6], [-3.3, 0.03, 1.8]),
        ...[-0.4, 0.45, 1.3, 2.15, 3, 3.85, 4.7].flatMap((bushZ, index) =>
            createBush(-3.3, bushZ, index),
        ),
        ...[-3.22, -2.9, -2.58].flatMap((x, index) =>
            createBush(x, -1.92, index),
        ),
        ...[-1.4, -1.06, -0.3, 0].flatMap((x, index) =>
            createBush(x, -1.9, index + 1),
        ),
        // Brick stand with a sign, as beside many public buildings.
        block(BRICK, [0.62, 0.24, 0.12], [-1.28, 0.18, -2.4]),
        block(CURB, [0.68, 0.04, 0.16], [-1.28, 0.32, -2.4]),
        box(WHITE, [0.46, 0.13, 0.135], [-1.28, 0.19, -2.4]),
        box(BLUE, [0.38, 0.05, 0.145], [-1.28, 0.19, -2.4]),
        ...createBush(-0.08, -2.45, 2),
        ...[0.36, 0.7, 0.98].flatMap((x, index) =>
            createBush(x - 0.06, -1.95, index),
        ),
        ...createBush(0.82, -2.5, 1),
        ...createTree(-2.95, -2.35),
    ];
}

/** Creates a round bush of two shades; the size changes along a row. */
function createBush(x: number, z: number, index: number): Parts {
    const size: number = [1, 0.84, 1.1, 0.92][index % 4];

    return [
        blob(HEDGE, [0.3 * size, 0.26 * size, 0.24 * size], [x, 0.15, z]),
        blob(
            HEDGE_LIGHT,
            [0.19 * size, 0.15 * size, 0.16 * size],
            [x + 0.03, 0.15 + 0.08 * size, z - 0.03],
        ),
    ];
}

function createTree(x: number, z: number): Parts {
    return [
        cylinder(WOOD, 0.035, 0.6, [x, 0.36, z], 6, 'y', 0.025),
        blob(HEDGE, [0.6, 0.56, 0.58], [x, 0.85, z]),
        blob(HEDGE_LIGHT, [0.42, 0.38, 0.42], [x + 0.09, 1.02, z - 0.06]),
    ];
}

/** Creates a flagpole; the flag flies along the street. */
function createFlag(x: number, z: number): Parts {
    const height: number = 1.75;
    const width: number = 0.46;
    const stripe: number = 0.036;
    const top: number = height - 0.05;
    const middle: number = x - width / 2 - 0.015;

    return [
        block(CONCRETE, [0.2, 0.08, 0.2], [x, 0.08, z]),
        cylinder(METAL, 0.017, height, [x, height / 2, z], 6, 'y', 0.012),
        blob(METAL, [0.05, 0.05, 0.05], [x, height + 0.01, z]),
        ...Array.from({ length: 7 }, (_, index) =>
            box(
                index % 2 === 0 ? RED : WHITE,
                [width, stripe, 0.014],
                [middle, top - (index + 0.5) * stripe, z],
            ),
        ),
        box(BLUE, [0.19, stripe * 4, 0.02], [x - 0.11, top - stripe * 2, z]),
    ];
}

/** Creates the radio mast behind the hall. */
function createMast(x: number, z: number): Parts {
    const base: number = OFFICES_HEIGHT;
    const height: number = 1.7;
    const width: number = 0.075;
    const sections: number = 7;
    const step: number = height / sections;
    if (getModelDetail() > 0) {
        // The thin bars would disappear, and with them the silhouette.
        return [block(METAL, [0.14, height, 0.14], [x, base + height / 2, z])];
    }

    return [
        ...[-1, 1].flatMap((sideX) =>
            [-1, 1].map((sideZ) =>
                cylinder(
                    METAL,
                    0.012,
                    height,
                    [x + sideX * width, base + height / 2, z + sideZ * width],
                    5,
                    'y',
                ),
            ),
        ),
        ...Array.from({ length: sections }, (_, index) =>
            block(
                METAL,
                [width * 2 + 0.02, 0.018, width * 2 + 0.02],
                [x, base + (index + 1) * step, z],
            ),
        ),
        ...[1.15, 1.45].map((y, index) =>
            block(
                WHITE,
                [0.05, 0.16, 0.06],
                [x + (index === 0 ? 0.12 : -0.12), base + y, z],
            ),
        ),
        cylinder(METAL, 0.008, 0.2, [x, base + height + 0.1, z], 5, 'y'),
        blob(RED, [0.05, 0.05, 0.05], [x, base + height + 0.21, z]),
    ];
}

/** Creates curbs, wheel stops, lamps, and signs. */
function createParkingDetails(): Parts {
    const edgeX: number = SITE_WIDTH / 2 - 0.03;
    const edgeZ: number = SITE_DEPTH / 2 - 0.03;

    return [
        ...[-1, 1].map((side) =>
            block(
                CURB,
                [0.06, 0.07, SITE_DEPTH - 0.02],
                [side * edgeX, 0.035, SITE_Z],
            ),
        ),
        block(
            CURB,
            [SITE_WIDTH - 0.02, 0.07, 0.06],
            [0, 0.035, SITE_Z + edgeZ],
        ),
        ...SPACES.map(({ side, x, z }) =>
            block(
                CONCRETE,
                [0.05, 0.05, 0.32],
                [x + side * (POLICE_STATION_SPACE_DEPTH / 2 - 0.05), 0.045, z],
            ),
        ),
        // Lawn between the outer row and the street.
        block(
            CURB,
            [3.44 - OUTER_LAWN_LEFT, 0.06, 0.98],
            [(3.44 + OUTER_LAWN_LEFT) / 2, 0.03, -2.23],
        ),
        block(
            LAWN,
            [3.38 - OUTER_LAWN_LEFT, 0.03, 0.92],
            [(3.44 + OUTER_LAWN_LEFT) / 2, 0.06, -2.23],
        ),
        ...[-2.52, -2.02].flatMap((z, index) => createBush(3.16, z, index)),
        ...[-2.27, 2.4].flatMap((z) => createLamp(3.34, z)),
        ...createLamp(0.12, -1.35),
    ];
}

function createLamp(x: number, z: number): Parts {
    // A thinner post would disappear before its head does.
    const radius: number = getModelDetail() === 0 ? 0.015 : 0.023;

    return [
        cylinder(METAL, radius, 0.7, [x, 0.37, z], 6, 'y'),
        block(TRIM, [0.1, 0.05, 0.1], [x, 0.72, z]),
    ];
}
