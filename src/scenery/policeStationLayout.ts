/*
 * The parking of the police station in its local coordinates: the front faces
 * negative z. The model and the traffic use the same spaces.
 */

export const POLICE_STATION_SPACE_WIDTH: number = 0.52;
export const POLICE_STATION_SPACE_DEPTH: number = 0.95;
/** The aisle runs from the street to the back of the site. */
export const POLICE_STATION_AISLE_X: number = 1.9;

/**
 * Names the users of a space: people with disabilities, patrol cars, other
 * emergency vehicles on a call, or all visitors.
 */
export type PoliceStationSpaceUse =
    'accessible' | 'emergency' | 'patrol' | 'visitor';

/** Describes one space beside the aisle. */
export interface PoliceStationSpace {
    /** Side of the aisle; the building is on the negative one. */
    readonly side: -1 | 1;
    readonly use: PoliceStationSpaceUse;
    readonly x: number;
    readonly z: number;
}

const ROW_OFFSET: number = 1.1;
/** Middle of the parking. The wing behind it ends the site. */
export const POLICE_STATION_PARKING_Z: number = -1.2;
/** Bounds of the station with its wing behind the parking. */
export const POLICE_STATION_BUILDING = {
    back: POLICE_STATION_PARKING_Z + 5.12,
    front: POLICE_STATION_PARKING_Z - 1.65,
    left: -3.16,
    right: 3.4,
} as const;
const LAST_SPACE_Z: number = POLICE_STATION_PARKING_Z + 1.7;
/** From the back to the street. */
const BUILDING_ROW: readonly PoliceStationSpaceUse[] = [
    'patrol',
    'patrol',
    'patrol',
    'patrol',
    'accessible',
    'accessible',
    'emergency',
];
const OUTER_ROW: readonly PoliceStationSpaceUse[] =
    Array<PoliceStationSpaceUse>(BUILDING_ROW.length).fill('visitor');

export const POLICE_STATION_SPACES: readonly PoliceStationSpace[] = (
    [
        [-1, BUILDING_ROW],
        [1, OUTER_ROW],
    ] as const
).flatMap(([side, uses]) =>
    uses.map((use, index) => ({
        side,
        use,
        x: POLICE_STATION_AISLE_X + side * ROW_OFFSET,
        z: LAST_SPACE_Z - index * POLICE_STATION_SPACE_WIDTH,
    })),
);
