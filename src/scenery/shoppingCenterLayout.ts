/*
 * The parking of the shopping center (`department-store`) in its local
 * coordinates: the front faces negative z. The model and the traffic use the
 * same spaces.
 */

export const SHOPPING_CENTER_WIDTH: number = 8;
export const SHOPPING_CENTER_DEPTH: number = 8;
export const SHOPPING_CENTER_SPACE_WIDTH: number = 0.52;
export const SHOPPING_CENTER_SPACE_DEPTH: number = 0.95;
/**
 * The aisle runs along the shops; its entrance is on the positive x side. The
 * green strip at the front keeps this entrance away from a crossing, where
 * waiting vehicles would block each other.
 */
export const SHOPPING_CENTER_AISLE_Z: number = -1.045;
/** Half of the way for pedestrians that crosses the parking in the middle. */
export const SHOPPING_CENTER_WALKWAY_HALF_WIDTH: number = 0.31;

/**
 * Describes one space beside the aisle.
 */
export interface ShoppingCenterSpace {
    /** Marked for people with disabilities. */
    readonly isAccessible: boolean;
    /** Side of the aisle; the shops are on the positive one. */
    readonly side: -1 | 1;
    readonly x: number;
    readonly z: number;
}

const ROW_OFFSET: number = 1.1;
const ACCESSIBLE_SPACE_COUNT: number = 2;
/** The row at the shops ends before the way to the service yard. */
const SPACE_COUNTS: readonly {
    readonly count: number;
    readonly half: -1 | 1;
    readonly side: -1 | 1;
}[] = [
    { count: 6, half: -1, side: -1 },
    { count: 6, half: 1, side: -1 },
    { count: 6, half: -1, side: 1 },
    { count: 4, half: 1, side: 1 },
];

/** Lists the spaces; the accessible ones are nearest to the crossing. */
export const SHOPPING_CENTER_SPACES: readonly ShoppingCenterSpace[] =
    SPACE_COUNTS.flatMap(({ count, half, side }) =>
        Array.from({ length: count }, (_, index) => ({
            isAccessible:
                side === 1 && half === 1 && index < ACCESSIBLE_SPACE_COUNT,
            side,
            x:
                half *
                (SHOPPING_CENTER_WALKWAY_HALF_WIDTH +
                    (index + 0.5) * SHOPPING_CENTER_SPACE_WIDTH),
            z: SHOPPING_CENTER_AISLE_Z + side * ROW_OFFSET,
        })),
    );
