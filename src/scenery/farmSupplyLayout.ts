import {
    BUSINESS_SITES,
    type BusinessArea,
    type BusinessSite,
} from '#/scenery/localBusinessLayout';

/** Farm Supply keeps the original street edge and extends its site backwards. */
export const FARM_SITE_CENTER_Z: number = 1.7;
export const FARM_SITE_DEPTH: number = 9;
/** Outer edge of the paved yard beside and behind the store. */
export const FARM_YARD_RIGHT: number = 4.06;
export const FARM_YARD_BACK: number = 5.9;
export const FARM_AISLE_Z: number = -1.75;
/** The store stands behind and to the side of its place as a hardware store. */
export const FARM_BUILDING_SHIFT_X: number = -0.85;
export const FARM_BUILDING_SHIFT_Z: number = 2;
export const FARM_SPACE_WIDTH: number = 0.6;

const STORE: BusinessSite = BUSINESS_SITES['hardware-store'];

/** Front parking and the separate yard of the Farm Supply appearance. */
export const FARM_SUPPLY_SITE: BusinessSite = {
    aisleX: -2.675,
    building: {
        back: STORE.building.back + FARM_BUILDING_SHIFT_Z,
        front: STORE.building.front + FARM_BUILDING_SHIFT_Z,
        left: STORE.building.left + FARM_BUILDING_SHIFT_X,
        right: STORE.building.right + FARM_BUILDING_SHIFT_X,
    },
    buildingSide: 1,
    centerZ: FARM_SITE_CENTER_Z,
    depth: FARM_SITE_DEPTH,
    pathX: STORE.pathX + FARM_BUILDING_SHIFT_X,
    spaces: Array.from({ length: 7 }, (_, index) => ({
        isAccessible: index === 4,
        side: 1,
        x: -1.5 + index * FARM_SPACE_WIDTH,
        z: -0.65,
    })),
    width: 8.2,
};

/**
 * Part of the paved yard where the machines on sale stand, beside the blank wall
 * of the store.
 */
export const FARM_DISPLAY_AREA: BusinessArea = {
    back: 3.95,
    front: 0.12,
    left: 2.54,
    right: FARM_YARD_RIGHT,
};
/** Part of the yard with the goods in front of the back fence. */
export const FARM_STORAGE_AREA: BusinessArea = {
    back: FARM_YARD_BACK,
    front: 4.05,
    left: -3.28,
    right: FARM_YARD_RIGHT,
};
/** Machines stand side by side, turned toward the parking and the street. */
export const FARM_DISPLAY_TURN_RADIANS: number = Math.PI - 0.6;
export const FARM_DISPLAY_X: number = 3.37;
export const FARM_DISPLAY_Z: readonly number[] = [0.66, 1.58, 2.5, 3.42];
