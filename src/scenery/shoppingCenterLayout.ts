/*
 * The parking of the shopping center (`department-store`) in its local
 * coordinates: the front faces negative z. The model and the traffic use the
 * same spaces.
 */

export const SHOPPING_CENTER_WIDTH: number = 8;
export const SHOPPING_CENTER_DEPTH: number = 7.6;
/** Bounds of the building with its pavilions on the site. */
export const SHOPPING_CENTER_BUILDING = Object.freeze({
    back: -0.35,
    front: -2.53,
    left: -2.95,
    right: 3.65,
});
export const SHOPPING_CENTER_SPACE_WIDTH: number = 0.52;
export const SHOPPING_CENTER_SPACE_DEPTH: number = 0.95;
/**
 * The aisle lies behind the building and runs along it. Its entrance is on the
 * negative x side, which faces the side street.
 */
export const SHOPPING_CENTER_AISLE_Z: number = 1.625;
/** Half of the way for pedestrians that crosses the parking in the middle. */
export const SHOPPING_CENTER_WALKWAY_HALF_WIDTH: number = 0.31;

/**
 * Describes one space beside the aisle.
 */
export interface ShoppingCenterSpace {
    /** Marked for people with disabilities. */
    readonly isAccessible: boolean;
    /** Side of the aisle; the building is on the negative one. */
    readonly side: -1 | 1;
    readonly x: number;
    readonly z: number;
}

const ROW_OFFSET: number = 1.1;
/** The row at the building leaves room for the walkway and for deliveries. */
const SPACE_GROUPS: readonly {
    readonly count: number;
    readonly half: -1 | 1;
    readonly isAccessible: boolean;
    readonly side: -1 | 1;
}[] = [
    { count: 5, half: -1, isAccessible: false, side: -1 },
    { count: 2, half: 1, isAccessible: true, side: -1 },
    { count: 6, half: -1, isAccessible: false, side: 1 },
    { count: 6, half: 1, isAccessible: false, side: 1 },
];

/** Lists the spaces; the accessible ones are nearest to the rear entrance. */
export const SHOPPING_CENTER_SPACES: readonly ShoppingCenterSpace[] =
    SPACE_GROUPS.flatMap(({ count, half, isAccessible, side }) =>
        Array.from({ length: count }, (_, index) => ({
            isAccessible,
            side,
            x:
                half *
                (SHOPPING_CENTER_WALKWAY_HALF_WIDTH +
                    (index + 0.5) * SHOPPING_CENTER_SPACE_WIDTH),
            z: SHOPPING_CENTER_AISLE_Z + side * ROW_OFFSET,
        })),
    );
