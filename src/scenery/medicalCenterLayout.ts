/*
 * The shared parking of the medical center in its local coordinates: the front
 * faces negative z. The model and the traffic use the same spaces.
 */

export const MEDICAL_CENTER_SPACE_WIDTH: number = 0.52;
export const MEDICAL_CENTER_SPACE_DEPTH: number = 0.95;
/** The aisle runs from the street to the back of the site. */
export const MEDICAL_CENTER_AISLE_X: number = 2.35;

/**
 * Describes one space beside the aisle.
 */
export interface MedicalCenterSpace {
    /** Marked for people with disabilities. */
    readonly isAccessible: boolean;
    /** Ambulances use this space, so visitors never park there. */
    readonly isReserved: boolean;
    /** Side of the aisle; the building is on the negative one. */
    readonly side: -1 | 1;
    readonly x: number;
    readonly z: number;
}

const ROW_OFFSET: number = 1.1;
const LAST_SPACE_Z: number = 2.52;
/** The row at the building is shorter, because the ambulance lane starts there. */
const SPACE_COUNTS: readonly (readonly [side: -1 | 1, count: number])[] = [
    [-1, 8],
    [1, 9],
];
const RESERVED_SPACE_COUNT: number = 2;
/** Nobody parks in front of the entrance, which is this wide. */
const NO_PARKING_INDEXES: readonly number[] = [3, 4];

/** The marked area in front of the entrance for visitors. */
export const MEDICAL_CENTER_NO_PARKING_ZONE: {
    readonly length: number;
    readonly x: number;
    readonly z: number;
} = {
    length: NO_PARKING_INDEXES.length * MEDICAL_CENTER_SPACE_WIDTH,
    x: MEDICAL_CENTER_AISLE_X - ROW_OFFSET,
    z:
        LAST_SPACE_Z -
        ((NO_PARKING_INDEXES[0] +
            NO_PARKING_INDEXES[NO_PARKING_INDEXES.length - 1]) /
            2) *
            MEDICAL_CENTER_SPACE_WIDTH,
};

/**
 * Lists the spaces. At the building, the ones nearest to the ambulance lane are
 * reserved, and all others are for people with disabilities.
 */
export const MEDICAL_CENTER_SPACES: readonly MedicalCenterSpace[] =
    SPACE_COUNTS.flatMap(([side, count]) =>
        Array.from({ length: count }, (_, index) => ({
            isAccessible: side === -1 && index < count - RESERVED_SPACE_COUNT,
            isReserved: side === -1 && index >= count - RESERVED_SPACE_COUNT,
            side,
            x: MEDICAL_CENTER_AISLE_X + side * ROW_OFFSET,
            z: LAST_SPACE_Z - index * MEDICAL_CENTER_SPACE_WIDTH,
        })).filter(
            (_, index) => side === 1 || !NO_PARKING_INDEXES.includes(index),
        ),
    );

/** Under the canopy, in front of the doors for patients. */
export const AMBULANCE_UNLOADING_POINT: readonly [x: number, z: number] = [
    -1.42, -2.1,
];

/** Points of the lane under the canopy, from the aisle to the exit. */
export const AMBULANCE_LANE_WAYPOINTS: readonly (readonly [
    x: number,
    z: number,
])[] = [
    [1.1, -2.1],
    [-2.2, -2.1],
];
