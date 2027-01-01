/*
 * The site of the fire station in its local coordinates: the street lies on the
 * side of negative z. One way leads from the street to a yard, straight to the
 * gates. The ground before the gates stays free for fire engines, and a ladder
 * truck stands beside it. Spaces line the other side and the street. Ambulances
 * on a call stop in the red space; no other traffic uses the spaces yet.
 */

export const FIRE_SITE_WIDTH: number = 8.4;
export const FIRE_SITE_DEPTH: number = 9.1;
/** Additional ground behind the existing station site. */
export const FIRE_REAR_DEPTH: number = 4.2;
/** Middle of the station building on the site. */
export const FIRE_STATION_BUILDING_X: number = 0.2;
export const FIRE_STATION_BUILDING_Z: number = 1.86;
/** Walls of the station. The yard around it belongs to the site only. */
export const FIRE_STATION_BUILDING = {
    back: FIRE_STATION_BUILDING_Z + 1.9,
    front: FIRE_STATION_BUILDING_Z - 1.9,
    left: FIRE_STATION_BUILDING_X - 2.8,
    right: FIRE_STATION_BUILDING_X + 2.8,
} as const;
/** Middles of the two gates, measured from the middle of the building. */
export const FIRE_STATION_GATES_X: readonly [first: number, second: number] = [
    0.82, 1.96,
];
export const FIRE_STATION_GATE_WIDTH: number = 0.95;
/** The porch of the offices with its columns, which vehicles keep clear of. */
export const FIRE_STATION_PORCH = {
    back: FIRE_STATION_BUILDING_Z - 1.35,
    front: FIRE_STATION_BUILDING_Z - 1.81,
    left: FIRE_STATION_BUILDING_X - 2.65,
    right: FIRE_STATION_BUILDING_X - 0.05,
} as const;

/** The way to the street leads straight to the gates. */
export const FIRE_YARD_DRIVEWAY_X: number =
    FIRE_STATION_BUILDING_X +
    (FIRE_STATION_GATES_X[0] + FIRE_STATION_GATES_X[1]) / 2;
export const FIRE_YARD_DRIVEWAY_WIDTH: number = 1.4;

export const FIRE_YARD_SPACE_WIDTH: number = 0.52;
export const FIRE_YARD_SPACE_DEPTH: number = 0.95;

/** Edges of the paved yard; the station closes it at the back. */
export const FIRE_YARD_BOUNDS = {
    back: 0.56,
    front: -FIRE_SITE_DEPTH / 2 + 0.36,
    left: -2.9,
    right: 3.25,
} as const;

/** Middles of the fire engines in the bays, behind the gates. */
export const FIRE_ENGINE_SPACES: readonly (readonly [x: number, z: number])[] =
    FIRE_STATION_GATES_X.map((x) => [FIRE_STATION_BUILDING_X + x, 1.4]);

/** The marked space of the ladder truck, beside the way to the gates. */
export const LADDER_TRUCK_SPACE = {
    x: 2.93,
    z: -1.4,
    width: 0.56,
    depth: 1.8,
} as const;

/** Middle of the space nearest to the station. */
const LAST_SIDE_SPACE_Z: number = -0.3;
const STREET_SPACES: number = 4;
/** Two former street spaces are occupied by the corner planting island. */
export const FIRE_YARD_ISLAND_WIDTH: number = 2 * FIRE_YARD_SPACE_WIDTH;
export const FIRE_YARD_ISLAND_DEPTH: number = 1.4;

/** Names who a space is for. */
export type FireYardSpaceUse = 'accessible' | 'emergency' | 'visitor';

export interface FireYardSpace {
    readonly use: FireYardSpaceUse;
    /** Middle of the space. */
    readonly z: number;
}

/**
 * From the station to the street. The red space is not the first one, so that a
 * vehicle which backs out of it stays clear of the porch.
 */
const SIDE_SPACE_USES: readonly FireYardSpaceUse[] = [
    'accessible',
    'emergency',
    'accessible',
    'visitor',
    'visitor',
];

/** Middle of the row of spaces beside the way out, away from the gates. */
export const FIRE_YARD_SIDE_ROW_X: number = -2.4;
export const FIRE_YARD_SIDE_SPACES: readonly FireYardSpace[] =
    SIDE_SPACE_USES.map((use, index) => ({
        use,
        z: LAST_SIDE_SPACE_Z - index * FIRE_YARD_SPACE_WIDTH,
    }));

/** Keeps the way to the offices and the station gates free. */
export const FIRE_YARD_NO_PARKING_ZONE = {
    x: 0.6,
    z: -0.15,
    width: 5,
    depth: 0.34,
} as const;

/** Middle of the way from which vehicles turn into the side spaces. */
export const FIRE_YARD_SIDE_AISLE_X: number = FIRE_YARD_SIDE_ROW_X + 1.1;

/** Middles of the spaces along the street, beside the way out. */
export const FIRE_YARD_STREET_SPACES_X: readonly number[] = Array.from(
    { length: STREET_SPACES },
    (_, index) =>
        FIRE_YARD_BOUNDS.left +
        FIRE_YARD_ISLAND_WIDTH +
        (index + 0.5) * FIRE_YARD_SPACE_WIDTH,
);
