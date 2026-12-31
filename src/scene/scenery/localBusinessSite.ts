import type { BufferGeometry } from 'three';
import { block, box, cylinder } from '#/scene/models/modelParts';
import { createBush, flat } from '#/scene/scenery/groundGeometry';
import {
    createGroceryEntranceYard,
    createGroceryPallets,
    createGroceryWasteYard,
} from '#/scene/scenery/groceryStoreDetails';
import {
    createArrow,
    createNoParkingZone,
    createWheelchairSymbol,
} from '#/scene/scenery/parkingMarkings';
import {
    createBrickPaving,
    createPlazaPaving,
} from '#/scene/scenery/plazaPaving';
import {
    createJoinedLawn,
    createLamp,
    createLawn,
    createTree,
} from '#/scene/scenery/shoppingCenterGeometry';
import {
    BUSINESS_AISLE_HALF_WIDTH,
    BUSINESS_SPACE_DEPTH,
    BUSINESS_SPACE_WIDTH,
    GROCERY_DOCK_X,
    GROCERY_GARDEN,
    GROCERY_ISLANDS,
    GROCERY_REAR_DOOR_X,
    GROCERY_REAR_PARKING_BACK,
    GROCERY_REAR_PARKING_FRONT,
    GROCERY_REAR_WALK,
    GROCERY_WASTE_YARD,
    type BusinessArea,
    type BusinessSite,
    type BusinessSpace,
    type LocalBusinessKind,
} from '#/scenery/localBusinessLayout';
import { sceneColors } from '#/shared/theme/colors';

/* The ground around a small business: parking, walkway, lawns, and yard. */

type Parts = readonly BufferGeometry[];

const {
    depotRoof: CONTAINER,
    foliageTrunk: WOOD,
    policeFascia: DARK,
    roadCurbTop: CURB,
    roadMarking: LINE,
    sceneryAccessibleParking: ACCESSIBLE,
    sceneryConcrete: CONCRETE,
    sceneryLot: ASPHALT,
    sceneryWalk: PATH,
    scenerySoil: CRATE,
    sceneryWoodDark: FENCE,
} = sceneColors;

const INSET: number = 0.02;
/** The walkway before the shop windows, between the building and the lawn. */
export const BUSINESS_WALKWAY_DEPTH: number = 0.42;
/** The diner porch is deep enough for two rows of outdoor tables. */
export const DINER_PORCH_DEPTH: number = 0.82;
const PORCH_WALKWAY_MARGIN: number = 0.04;
const DINER_WALKWAY_DEPTH: number = DINER_PORCH_DEPTH + PORCH_WALKWAY_MARGIN;
const PATH_WIDTH: number = 0.5;
const DEAD_END_DEPTH: number = 0.24;
const BACK_HEDGE_DEPTH: number = 0.4;
const WASTE_ENCLOSURE_WIDTH: number = 0.8;
const DINER_SERVICE_CLEARANCE: number = 0.25;

/** Bounds of the parts of a site that depend on each other. */
interface SiteEdges {
    readonly back: number;
    readonly front: number;
    /** Parking without the walkway beside the building. */
    readonly parkingLeft: number;
    readonly parkingRight: number;
    readonly walkway: BusinessArea;
    readonly sideWalkway: BusinessArea;
}

function getEdges(
    { aisleX, building, buildingSide, depth, spaces }: BusinessSite,
    walkwayDepth: number = BUSINESS_WALKWAY_DEPTH,
): SiteEdges {
    const isLeft: boolean = buildingSide === -1;
    const getEdge = (side: -1 | 1): number =>
        aisleX +
        side *
            (BUSINESS_AISLE_HALF_WIDTH +
                (spaces.some((space) => space.side === side)
                    ? BUSINESS_SPACE_DEPTH
                    : 0));
    const parkingLeft: number = getEdge(-1);
    const parkingRight: number = getEdge(1);
    const front: number = building.front - walkwayDepth;

    return {
        back: depth / 2 - INSET,
        front: -depth / 2 + INSET,
        parkingLeft,
        parkingRight,
        sideWalkway: {
            back: building.back,
            front,
            left: isLeft ? building.right : parkingRight,
            right: isLeft ? parkingLeft : building.left,
        },
        walkway: {
            back: building.front,
            front,
            left: building.left,
            right: building.right,
        },
    };
}

/** Creates the side approach and the two rows behind the grocery store. */
export function createGroceryGround(site: BusinessSite): Parts {
    const front: number = (site.centerZ ?? 0) - site.depth / 2 + INSET;
    const left: number = -site.width / 2 + INSET;
    const right: number = site.aisleX + BUSINESS_AISLE_HALF_WIDTH;
    const accessLeft: number = site.aisleX - BUSINESS_AISLE_HALF_WIDTH;
    const rear = GROCERY_REAR_PARKING_BACK;
    const entry = GROCERY_REAR_PARKING_FRONT;
    const sheet = ({
        left,
        right,
        front,
        back,
    }: BusinessArea): BufferGeometry =>
        flat(
            ASPHALT,
            [right - left, back - front],
            [(left + right) / 2, (front + back) / 2],
        );
    return [
        sheet({ left: accessLeft, right, front, back: entry }),
        sheet({ left, right, front: entry, back: rear }),
        sheet({
            left,
            right: accessLeft,
            front: site.building.back,
            back: entry,
        }),
        ...createArrow([site.aisleX - 0.3, front + 0.5], [0, 1]),
        ...createArrow([site.aisleX + 0.3, front + 0.5], [0, -1]),
        flat(LINE, [0.5, 0.06], [site.aisleX + 0.3, front + 0.2], 'detail'),
        ...([-1, 1] as const).flatMap((side) =>
            createGroceryRow(
                site.spaces.filter((space) => space.side === side),
            ),
        ),
    ];
}

function createGroceryRow(row: readonly BusinessSpace[]): Parts {
    const first = row[0];
    if (first === undefined) return [];
    const left: number = first.x - BUSINESS_SPACE_WIDTH / 2;
    const width: number = row.length * BUSINESS_SPACE_WIDTH;
    return [
        ...Array.from({ length: row.length + 1 }, (_, index) =>
            flat(
                LINE,
                [0.035, BUSINESS_SPACE_DEPTH],
                [left + index * BUSINESS_SPACE_WIDTH, first.z],
                'detail',
            ),
        ),
        // Only the row behind the store has no curb at the head of its spaces.
        ...(first.side === -1
            ? [
                  flat(
                      LINE,
                      [width + 0.035, 0.035],
                      [left + width / 2, first.z - BUSINESS_SPACE_DEPTH / 2],
                      'detail',
                  ),
              ]
            : []),
        ...row
            .filter(({ isAccessible }) => isAccessible)
            .flatMap(({ x, z }) => [
                flat(
                    ACCESSIBLE,
                    [BUSINESS_SPACE_WIDTH - 0.08, BUSINESS_SPACE_DEPTH - 0.04],
                    [x, z],
                    'water',
                ),
                ...createWheelchairSymbol(x, z),
            ]),
    ];
}

/** Provides walks, a yellow loading zone, and planting around the parking. */
export function createGrocerySurroundings(site: BusinessSite): Parts {
    const front: number = (site.centerZ ?? 0) - site.depth / 2 + INSET;
    const left: number = -site.width / 2 + INSET;
    const accessLeft: number = site.aisleX - BUSINESS_AISLE_HALF_WIDTH;
    const walkwayFront: number = site.building.front - BUSINESS_WALKWAY_DEPTH;
    const lawns: readonly BusinessArea[] = [
        {
            left,
            right: site.pathX - PATH_WIDTH / 2,
            front,
            back: walkwayFront,
        },
        {
            left: site.pathX + PATH_WIDTH / 2,
            right: accessLeft,
            front,
            back: walkwayFront,
        },
    ];

    return [
        ...createRaisedPaving({
            left: site.building.left,
            right: site.building.right,
            front: walkwayFront,
            back: site.building.front,
        }),
        ...createRaisedPaving({
            left: site.building.right,
            right: accessLeft,
            front: walkwayFront,
            back: GROCERY_REAR_WALK.back,
        }),
        ...createRaisedPaving({
            ...GROCERY_REAR_WALK,
            right: site.building.right,
        }),
        ...lawns.flatMap((lawn, index) => [
            ...createLawn(lawn),
            ...createGroceryLawnPlants(lawn, index),
        ]),
        box(
            PATH,
            [PATH_WIDTH, 0.05, walkwayFront - front],
            [site.pathX, 0.031, (front + walkwayFront) / 2],
        ),
        ...GROCERY_ISLANDS.flatMap(createLawn),
        ...createJoinedLawn(GROCERY_GARDEN),
        ...createGroceryGarden(),
        ...createNoParkingZone(
            [GROCERY_DOCK_X + 0.15, site.building.back + 0.96],
            [1.8, 0.86],
            9,
        ),
        ...site.spaces.map(({ x, z, side }) =>
            block(
                CONCRETE,
                [0.32, 0.05, 0.05],
                [x, 0.045, z + side * (BUSINESS_SPACE_DEPTH / 2 - 0.06)],
            ),
        ),
        ...createGroceryWasteYard(GROCERY_WASTE_YARD),
        ...createGroceryPallets(-1.8, site.building.back + 0.24),
        ...createGroceryEntranceYard(
            GROCERY_REAR_DOOR_X,
            GROCERY_REAR_WALK,
            GROCERY_REAR_PARKING_FRONT + 0.05,
        ),
    ];
}

/** Positions of the plants around the grocery parking. */
type Planting = readonly (readonly [x: number, z: number, look: number])[];

/* Uneven groups look grown rather than laid out. */
const GROCERY_TREES: Planting = [
    // Beside the side way, away from the street that drivers watch.
    [3.55, 0.05, 0],
    [3.72, 2.3, 2],
    [3.4, 4.3, 1],
    // Behind the outer row.
    [1.45, 5.45, 0],
    [3.6, 5.6, 2],
    [-2.5, 6.12, 1],
    [-0.15, 6.14, 0],
    // At the ends of the rows.
    [-3.55, 5.48, 2],
    [-3.6, 3.08, 0],
    [1.12, 3.12, 1],
];
const GROCERY_BUSHES: Planting = [
    [3.28, -2.45, 0],
    [3.66, -2.18, 1],
    [3.78, -0.62, 2],
    [3.22, 0.42, 3],
    [3.2, 1.22, 2],
    [3.48, 1.5, 1],
    [3.28, 2.62, 0],
    [3.72, 3.4, 3],
    [3.86, 4.72, 0],
    [3.5, -1.55, 2],
    [2.74, 5.36, 3],
    [1.92, 5.22, 1],
    [2.18, 5.55, 2],
    [3.14, 5.2, 0],
    [-3.72, 6.14, 0],
    [-3.4, 6.16, 2],
    [-1.72, 6.1, 3],
    [-1.4, 6.18, 0],
    [-1.12, 6.1, 1],
    [0.58, 6.16, 2],
    [1.5, 6.1, 3],
    [2.34, 6.18, 1],
    [2.66, 6.1, 0],
    [3.22, 6.15, 2],
    [-3.05, 5.18, 1],
    [-3.12, 5.66, 0],
    [-3.08, 3.38, 3],
    [-3.74, 3.46, 1],
    [0.68, 3.36, 0],
    [0.74, 2.98, 2],
];
/** Plants the lawns of the grocery parking and puts up its lamps. */
function createGroceryGarden(): Parts {
    return [
        ...GROCERY_TREES.flatMap(([x, z, look]) =>
            createTree(x, z, (look % 3) as 0 | 1 | 2),
        ),
        ...GROCERY_BUSHES.flatMap(([x, z, look]) =>
            createBush(
                x,
                z,
                look,
                look === 2 ? sceneColors.foliageLight : sceneColors.foliageDark,
            ),
        ),
        ...createLamp(1.42, 3.5, 0.86),
        ...createLamp(1.12, 5.12, 0.86),
    ];
}

/** Creates the asphalt with its markings; it is not part of the shaded model. */
export function createBusinessGround(
    site: BusinessSite,
    isDiner: boolean = false,
): Parts {
    const { aisleX, building, spaces } = site;
    const { back, front, parkingLeft, parkingRight, sideWalkway } =
        getEdges(site);
    const yardLeft: number = Math.min(building.left, sideWalkway.left);
    const yardRight: number = isDiner
        ? getDinerServiceYardRight(site)
        : Math.max(building.right, sideWalkway.right);
    const createSheet = (area: BusinessArea): BufferGeometry =>
        flat(
            ASPHALT,
            [area.right - area.left, area.back - area.front],
            [(area.left + area.right) / 2, (area.front + area.back) / 2],
        );

    return [
        createSheet({ back, front, left: parkingLeft, right: parkingRight }),
        createSheet({
            back,
            front: building.back,
            left: yardLeft,
            right: yardRight,
        }),
        // One lane leads in, and one leads out.
        flat(LINE, [0.5, 0.06], [aisleX + 0.31, front + 0.2], 'detail'),
        ...createArrow([aisleX - 0.31, front + 0.5], [0, 1]),
        ...createArrow([aisleX + 0.31, front + 0.5], [0, -1]),
        ...([-1, 1] as const).flatMap((side) =>
            createRowMarkings(spaces.filter((space) => space.side === side)),
        ),
    ];
}

function createRowMarkings(row: readonly BusinessSpace[]): Parts {
    if (row.length === 0) return [];
    const first: number = row[0].z - BUSINESS_SPACE_WIDTH / 2;

    return [
        ...Array.from({ length: row.length + 1 }, (_, index) =>
            flat(
                LINE,
                [BUSINESS_SPACE_DEPTH, 0.035],
                [row[0].x, first + index * BUSINESS_SPACE_WIDTH],
                'detail',
            ),
        ),
        ...row
            .filter(({ isAccessible }) => isAccessible)
            .flatMap(({ side, x, z }) => [
                flat(
                    ACCESSIBLE,
                    [BUSINESS_SPACE_DEPTH - 0.04, BUSINESS_SPACE_WIDTH - 0.08],
                    [x, z],
                    'water',
                ),
                // Drivers read the sign from the aisle.
                ...createWheelchairSymbol(0, 0).map((part) =>
                    part.rotateY(side === 1 ? Math.PI : 0).translate(x, 0, z),
                ),
            ]),
    ];
}

/** Creates the walkway, the lawns, and the yard around the building. */
export function createBusinessSurroundings(
    site: BusinessSite,
    treeVariant: 0 | 1 | 2,
    kind: LocalBusinessKind,
    isDiner: boolean = false,
): Parts {
    const { aisleX, buildingSide, pathX, spaces, width } = site;
    const walkwayDepth: number = isDiner
        ? DINER_WALKWAY_DEPTH
        : BUSINESS_WALKWAY_DEPTH;
    const edges: SiteEdges = getEdges(site, walkwayDepth);
    const { back, front, walkway } = edges;
    const outerX: number = width / 2 - INSET;
    const lawnLeft: number =
        buildingSide === -1 ? -outerX : edges.sideWalkway.left;
    const lawnRight: number =
        buildingSide === -1 ? edges.sideWalkway.right : outerX;
    const lawnZ: number = (front + walkway.front) / 2;
    const lawns: readonly BusinessArea[] = [
        { left: lawnLeft, right: pathX - PATH_WIDTH / 2 },
        { left: pathX + PATH_WIDTH / 2, right: lawnRight },
    ].map((sides) => ({ ...sides, back: walkway.front, front }));

    return [
        ...[walkway, edges.sideWalkway].flatMap(createRaisedPaving),
        ...createDoorMat(pathX, walkway.front, walkway.back),
        ...(isDiner
            ? createJoinedLawn([...lawns, ...getFrontRowEndAreas(site, edges)])
            : lawns.flatMap(createLawn)),
        ...lawns.flatMap((lawn, index) =>
            kind === 'grocery-store'
                ? createGroceryLawnPlants(lawn, index)
                : createLawnPlants(lawn, index, treeVariant),
        ),
        box(
            PATH,
            [PATH_WIDTH, 0.05, walkway.front - front],
            [pathX, 0.031, lawnZ],
        ),
        ...createRowEnds(site, edges, treeVariant, isDiner),
        ...createOuterStrips(site, edges, isDiner),
        ...spaces.map(({ side, x, z }) =>
            block(
                CONCRETE,
                [0.05, 0.05, 0.32],
                [x + side * (BUSINESS_SPACE_DEPTH / 2 - 0.06), 0.045, z],
            ),
        ),
        ...(site.isDeadEnd
            ? createDeadEnd(edges, kind)
            : createLamp(aisleX, back - 0.16, 0.86)),
        ...createWasteEnclosure(
            getWasteEnclosureX(site),
            getWasteEnclosureZ(back),
        ),
    ];
}

/** Closes the rear of a parking aisle with a planted curb. */
function createDeadEnd(
    { back, parkingLeft, parkingRight }: SiteEdges,
    kind: LocalBusinessKind,
): Parts {
    const front: number = back - DEAD_END_DEPTH;
    const width: number = parkingRight - parkingLeft;
    const count: number = kind === 'grocery-store' ? 3 : 5;
    return [
        ...createLawn({ back, front, left: parkingLeft, right: parkingRight }),
        block(
            CURB,
            [width, 0.06, 0.05],
            [(parkingLeft + parkingRight) / 2, 0.03, front],
        ),
        ...Array.from({ length: count }, (_, index) =>
            cylinder(
                index % 2 === 0
                    ? sceneColors.foliageDark
                    : sceneColors.foliageLight,
                0.085,
                0.13,
                [
                    parkingLeft + ((index + 0.5) * width) / count,
                    0.1,
                    (front + back) / 2,
                ],
                6,
                'y',
            ),
        ),
    ];
}

function getFrontRowEndAreas(
    { aisleX, spaces }: BusinessSite,
    { front, parkingLeft, parkingRight }: SiteEdges,
): readonly BusinessArea[] {
    return ([-1, 1] as const).flatMap((side) => {
        const row = spaces.filter((space) => space.side === side);
        const first = row[0];
        if (first === undefined) return [];

        const inner: number = aisleX + side * BUSINESS_AISLE_HALF_WIDTH;
        const outer: number = side === -1 ? parkingLeft : parkingRight;

        return [
            {
                back: first.z - BUSINESS_SPACE_WIDTH / 2 - 0.03,
                front,
                left: Math.min(inner, outer),
                right: Math.max(inner, outer),
            },
        ];
    });
}

/** Groups low shrubs with an occasional tree rather than an even row. */
function createGroceryLawnPlants(
    { back, front, left, right }: BusinessArea,
    index: number,
): Parts {
    const width: number = right - left;
    if (width < 0.5) return [];
    const z: number = (front + back) / 2;
    return [
        ...createBush(left + width * 0.25, z + 0.04, index),
        ...(width > 1.4
            ? createTree(left + width * 0.69, z, 0)
            : createBush(left + width * 0.7, z - 0.04, index + 2)),
    ];
}

/** Lays brick on a walkway before a door. */
function createDoorMat(x: number, front: number, back: number): Parts {
    return createBrickPaving({
        back,
        front,
        left: x - 0.34,
        right: x + 0.34,
    });
}

function createRaisedPaving(area: BusinessArea): Parts {
    return [
        block(
            CURB,
            [area.right - area.left, 0.054, area.back - area.front],
            [(area.left + area.right) / 2, 0.027, (area.front + area.back) / 2],
        ),
        ...createPlazaPaving(area),
    ];
}

/** Fills a lawn with a tree and bushes that leave the windows visible. */
function createLawnPlants(
    { back, front, left, right }: BusinessArea,
    index: number,
    treeVariant: 0 | 1 | 2,
): Parts {
    const width: number = right - left;
    const z: number = (front + back) / 2;
    if (width < 0.5) return [];
    const bushCount: number = Math.floor(width / 0.62);

    return Array.from({ length: bushCount }, (_, item) => {
        const x: number = left + ((item + 0.5) * width) / bushCount;

        return item % 3 === 1
            ? createTree(x, z, ((treeVariant + index) % 3) as 0 | 1 | 2)
            : createBush(x, z + (item % 2 === 0 ? 0.05 : -0.05), item + index);
    }).flat();
}

/** Creates lawns before and behind the rows of spaces. */
function createRowEnds(
    { aisleX, spaces }: BusinessSite,
    { back, front, parkingLeft, parkingRight }: SiteEdges,
    treeVariant: 0 | 1 | 2,
    isDiner: boolean,
): Parts {
    return ([-1, 1] as const).flatMap((side) => {
        const row = spaces.filter((space) => space.side === side);
        if (row.length === 0) return [];
        const inner: number = aisleX + side * BUSINESS_AISLE_HALF_WIDTH;
        const outer: number = side === -1 ? parkingLeft : parkingRight;
        const left: number = Math.min(inner, outer);
        const right: number = Math.max(inner, outer);
        const x: number = (left + right) / 2;

        const ends = [
            [front, row[0].z - BUSINESS_SPACE_WIDTH / 2 - 0.03],
            [
                row[row.length - 1].z + BUSINESS_SPACE_WIDTH / 2 + 0.03,
                isDiner && side === -1 ? back - DEAD_END_DEPTH : back,
            ],
        ] as const;

        return ends.flatMap(([start, end], index) => {
            // The rear end of this row stays open to the diner's service yard.
            if (isDiner && side === 1 && index === 1) return [];

            return [
                ...(isDiner && index === 0
                    ? []
                    : createLawn({ back: end, front: start, left, right })),
                ...(index === 0
                    ? // Low plants do not hide the street from drivers.
                      [-0.24, 0.24].flatMap((offset, item) =>
                          createBush(x + offset, (start + end) / 2, item),
                      )
                    : [
                          ...createTree(
                              x + 0.12,
                              (start + end) / 2,
                              treeVariant,
                          ),
                          ...createBush(x - 0.26, (start + end) / 2, 2),
                      ]),
            ];
        });
    });
}

/** Creates the hedge at the back and the strips at both sides. */
function createOuterStrips(
    site: BusinessSite,
    { back, front, parkingLeft, parkingRight, sideWalkway, walkway }: SiteEdges,
    isDiner: boolean,
): Parts {
    const { building, buildingSide, width } = site;
    const outerX: number = width / 2 - INSET;
    const parkingEdge: number =
        buildingSide === -1 ? parkingRight : parkingLeft;
    const hedge: BusinessArea = {
        back,
        front: isDiner ? building.back : back - BACK_HEDGE_DEPTH,
        left: isDiner
            ? getDinerServiceYardRight(site)
            : buildingSide === -1
              ? -outerX
              : sideWalkway.left,
        right: buildingSide === -1 ? sideWalkway.right : outerX,
    };
    const parkingStrip: BusinessArea = {
        back,
        front,
        left: Math.min(-buildingSide * outerX, parkingEdge),
        right: Math.max(-buildingSide * outerX, parkingEdge),
    };
    const buildingEdge: number =
        buildingSide === -1 ? building.left : building.right;
    const buildingStrip: BusinessArea = {
        back: hedge.front,
        front: walkway.front,
        left: Math.min(buildingSide * outerX, buildingEdge),
        right: Math.max(buildingSide * outerX, buildingEdge),
    };
    const lawnAreas: readonly BusinessArea[] = [
        hedge,
        parkingStrip,
        buildingStrip,
    ];
    const bushCount: number = Math.floor((hedge.right - hedge.left) / 0.44);
    const stripWidth: number = parkingStrip.right - parkingStrip.left;

    return [
        ...(isDiner
            ? createJoinedLawn(lawnAreas)
            : lawnAreas.flatMap(createLawn)),
        ...Array.from({ length: bushCount }, (_, index) =>
            createBush(
                hedge.left +
                    ((index + 0.5) * (hedge.right - hedge.left)) / bushCount,
                back - BACK_HEDGE_DEPTH / 2,
                index,
            ),
        ).flat(),
        ...(stripWidth < 0.34
            ? []
            : Array.from({ length: 7 }, (_, index) =>
                  createBush(
                      (parkingStrip.left + parkingStrip.right) / 2,
                      front + 0.7 + index * 0.55,
                      index + 1,
                  ),
              ).flat()),
    ];
}

function getWasteEnclosureX({ building, buildingSide }: BusinessSite): number {
    return building.left + (buildingSide === -1 ? 0.5 : 0) + 0.1;
}

function getWasteEnclosureZ(back: number): number {
    return back - BACK_HEDGE_DEPTH - 0.24;
}

function getDinerServiceYardRight(site: BusinessSite): number {
    return (
        getWasteEnclosureX(site) +
        WASTE_ENCLOSURE_WIDTH / 2 +
        DINER_SERVICE_CLEARANCE
    );
}

/** Creates a container and boxes behind a wooden fence. */
function createWasteEnclosure(x: number, z: number): Parts {
    return [
        block(CONCRETE, [WASTE_ENCLOSURE_WIDTH, 0.03, 0.42], [x, 0.03, z]),
        ...[-1, 1].map((side) =>
            block(FENCE, [0.04, 0.3, 0.42], [x + side * 0.38, 0.18, z]),
        ),
        block(FENCE, [WASTE_ENCLOSURE_WIDTH, 0.3, 0.04], [x, 0.18, z + 0.19]),
        block(CONTAINER, [0.36, 0.18, 0.26], [x - 0.14, 0.14, z]),
        block(DARK, [0.38, 0.03, 0.28], [x - 0.14, 0.24, z]),
        block(CRATE, [0.17, 0.13, 0.17], [x + 0.22, 0.11, z]),
        block(WOOD, [0.13, 0.08, 0.13], [x + 0.22, 0.21, z]),
    ];
}

/** Creates a round litter bin beside a door. */
export function createLitterBin(x: number, z: number): BufferGeometry {
    return cylinder(DARK, 0.04, 0.13, [x, 0.125, z], 8, 'y');
}
