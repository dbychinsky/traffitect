/*
 * The sites of small businesses in their local coordinates: the front faces
 * negative z. One way leads from the street to the back of the site, with the
 * building on one side of it. The models, the traffic, and the rules for new
 * roads use the same layout.
 */

/** Names the small single-storey businesses of a town. */
export type LocalBusinessKind =
    | 'family-restaurant'
    | 'grocery-store'
    | 'hardware-store'
    | 'local-shops'
    | 'pharmacy';

/** Bounds of an area, seen from above. */
export interface BusinessArea {
    readonly back: number;
    readonly front: number;
    readonly left: number;
    readonly right: number;
}

/** Describes one space beside the aisle. */
export interface BusinessSpace {
    /** Marked for people with disabilities. */
    readonly isAccessible: boolean;
    readonly side: -1 | 1;
    readonly x: number;
    readonly z: number;
}

/** Describes the site of one business. */
export interface BusinessSite {
    readonly aisleX: number;
    /** Side of the aisle on which the building stands. */
    readonly buildingSide: -1 | 1;
    readonly building: BusinessArea;
    readonly depth: number;
    /** Offset of the site's centre from the building's origin. */
    readonly centerZ?: number;
    /** The parking aisle ends at a planted curb rather than a rear opening. */
    readonly isDeadEnd?: boolean;
    /** Character of the beds before the building. Plain beds have no flowers. */
    readonly garden?: 'cottage' | 'flowers';
    /** Middle of the path from the street to the door. */
    readonly pathX: number;
    readonly spaces: readonly BusinessSpace[];
    readonly width: number;
}

export const BUSINESS_SPACE_WIDTH: number = 0.52;
export const BUSINESS_SPACE_DEPTH: number = 0.95;
export const BUSINESS_AISLE_HALF_WIDTH: number = 0.625;
const ROW_OFFSET: number = BUSINESS_AISLE_HALF_WIDTH + BUSINESS_SPACE_DEPTH / 2;

/** The grocery store retains its street frontage and extends only backwards. */
export const GROCERY_SITE_CENTER_Z: number = 1.8;
export const GROCERY_SITE_DEPTH: number = 9.2;
export const GROCERY_AISLE_Z: number = 4.3;
export const GROCERY_REAR_PARKING_FRONT: number = 2.65;
export const GROCERY_REAR_PARKING_BACK: number = 5.9;
/** Middle of the loading dock at the left end of the store's back. */
export const GROCERY_DOCK_X: number = -3.25;
/** Middle of the customer entrance at the right end of the store's back. */
export const GROCERY_REAR_DOOR_X: number = -0.35;
/** The parking aisle before the pharmacy's front row. */
export const PHARMACY_AISLE_Z: number = -3.3;
/** Left end of the pharmacy aisle, from which the row is entered. */
export const PHARMACY_AISLE_START_X: number = -2.16;
/** Front edge of the pharmacy parking, where the direct entrance opens. */
export const PHARMACY_PARKING_FRONT: number = -3.84;
/**
 * The front row ends at the path to the pharmacy entrance. A car that backs out
 * of a space swings towards the driveway, so no space lies beyond it.
 */
const PHARMACY_SPACE_XS: readonly number[] = [-1.56, -1.04, -0.52];
const PHARMACY_SPACES: readonly BusinessSpace[] = PHARMACY_SPACE_XS.map(
    (x) => ({
        isAccessible: x === -0.52,
        side: 1,
        x,
        z: -2.25,
    }),
);

export const BUSINESS_SITES: Readonly<Record<LocalBusinessKind, BusinessSite>> =
    Object.freeze({
        'family-restaurant': {
            aisleX: -1.675,
            building: { back: 1.05, front: -0.95, left: 0.25, right: 2.9 },
            buildingSide: 1,
            depth: 5.2,
            garden: 'cottage',
            pathX: 1.05,
            spaces: [
                ...createRow(-1.675, 1, -1.3, 5, 1),
                ...createRow(-1.675, -1, -1.3, 6),
            ],
            width: 6.8,
        },
        'grocery-store': {
            aisleX: 2.325,
            building: { back: 1.2, front: -1.5, left: -3.95, right: 0.35 },
            buildingSide: -1,
            depth: GROCERY_SITE_DEPTH,
            centerZ: GROCERY_SITE_CENTER_Z,
            pathX: -0.75,
            spaces: ([-1, 1] as const).flatMap((side) =>
                Array.from({ length: side === -1 ? 6 : 7 }, (_, index) => ({
                    // The last two of the store's row, beside its rear entrance.
                    isAccessible: side === -1 && index >= 4,
                    side,
                    x: -2.5 + index * BUSINESS_SPACE_WIDTH,
                    z: GROCERY_AISLE_Z + side * 1.1,
                })),
            ),
            width: 8.2,
        },
        'hardware-store': {
            aisleX: -2.675,
            building: { back: 1.05, front: -1.55, left: -0.75, right: 2.4 },
            buildingSide: 1,
            depth: 5.6,
            pathX: 0.825,
            spaces: createRow(-2.675, 1, -1.6, 6, 1),
            width: 7,
        },
        'local-shops': {
            aisleX: 2.975,
            building: { back: 0.75, front: -0.85, left: -3.85, right: 1.05 },
            buildingSide: -1,
            depth: 4.8,
            garden: 'flowers',
            pathX: -1.4,
            spaces: createRow(2.975, -1, -1.15, 6, 1),
            width: 8,
        },
        pharmacy: {
            aisleX: 0,
            building: { back: 0.9, front: -1.35, left: -2.205, right: 0.495 },
            buildingSide: -1,
            // The parking reaches from the building to the sidewalk.
            centerZ: -0.74,
            depth: 6.28,
            pathX: 0,
            spaces: PHARMACY_SPACES,
            width: 5.8,
        },
    });

export const LOCAL_BUSINESS_KINDS = Object.keys(
    BUSINESS_SITES,
) as readonly LocalBusinessKind[];

/* No parking maneuver crosses the areas below. */

/** The fenced waste containers at the dead end of the rear aisle. */
export const GROCERY_WASTE_YARD: BusinessArea = {
    back: 4.9,
    front: 3.71,
    left: -4.07,
    right: -3.59,
};

const GROCERY_SITE = BUSINESS_SITES['grocery-store'];

/** The paved walk from the parking side to the rear entrance. */
export const GROCERY_REAR_WALK: BusinessArea = {
    back: GROCERY_SITE.building.back + 0.42,
    front: GROCERY_SITE.building.back,
    left: GROCERY_REAR_DOOR_X - 0.55,
    right: GROCERY_SITE.aisleX - BUSINESS_AISLE_HALF_WIDTH,
};

/** Creates a row from the street to the back; accessible spaces come first. */
function createRow(
    aisleX: number,
    side: -1 | 1,
    firstZ: number,
    count: number,
    accessibleCount: number = 0,
): readonly BusinessSpace[] {
    return Array.from({ length: count }, (_, index) => ({
        isAccessible: index < accessibleCount,
        side,
        x: aisleX + side * ROW_OFFSET,
        z: firstZ + index * BUSINESS_SPACE_WIDTH,
    }));
}
