import type { SiteArea, SiteGround, SitePlanting } from '#/scenery/siteArea';

/*
 * The lot of a detached house. Its front looks towards negative z. The lot stands
 * back from the street, so that the road can become wider.
 */

export const DETACHED_HOUSE_WIDTH: number = 4.9;
export const DETACHED_HOUSE_DEPTH: number = 4.8;

const FRONT: number = -DETACHED_HOUSE_DEPTH / 2;
/** The fence stands this far inside the lot. */
const FENCE_INSET: number = 0.06;

/** Describes where the parts of a house stand on its lot. */
export interface DetachedHouseSite {
    readonly building: SiteArea;
    readonly driveway: SiteArea;
    /** Attached or detached; some houses have none. */
    readonly garage?: SiteArea;
    readonly patio: SiteArea;
    readonly planting: SitePlanting;
    readonly porch: SiteArea;
    readonly walk: SiteArea;
    /** A part of the house that stands out from its main walls. */
    readonly wing?: SiteArea;
    /** Pool, playground, shed, or garden in the back yard. */
    readonly yard?: Readonly<Partial<Record<HouseYardItem, SiteArea>>>;
}

/** Things that take a place of their own in a back yard. */
export type HouseYardItem = 'garden' | 'playground' | 'pool' | 'shed';

/** A house that always has a garage beside it. */
export interface GarageHouseSite extends DetachedHouseSite {
    readonly garage: SiteArea;
}

const DRIVEWAY_X: number = 1.42;
/** Two cars stand side by side before the garage. */
const DRIVEWAY_HALF_WIDTH: number = 0.56;
const createDriveway = (back: number): SiteArea => ({
    back,
    front: FRONT,
    left: DRIVEWAY_X - DRIVEWAY_HALF_WIDTH,
    right: DRIVEWAY_X + DRIVEWAY_HALF_WIDTH,
});
const createWalk = (x: number, back: number): SiteArea => ({
    back,
    front: FRONT,
    left: x - 0.15,
    right: x + 0.15,
});

/** A house with two storeys and a porch along its front. */
export const TWO_STOREY_HOUSE: GarageHouseSite = {
    building: { back: 0.55, front: -0.95, left: -1.45, right: 0.72 },
    driveway: createDriveway(-0.75),
    garage: { back: 0.55, front: -0.75, left: 0.72, right: 2.12 },
    patio: { back: 1.5, front: 0.55, left: -1.1, right: 0.3 },
    planting: {
        beds: [],
        flowers: [
            { look: 0, x: -0.72, z: -1.48 },
            { look: 1, x: -0.02, z: -1.48 },
        ],
        hedges: [],
        shrubs: [
            { look: 0, x: -1.3, z: -1.5 },
            { look: 1, x: -1.0, z: -1.52 },
            { look: 2, x: 0.28, z: -1.52 },
            { look: 4, x: 0.58, z: -1.5 },
        ],
        trees: [
            { isSpreading: true, look: 1, x: -1.62, z: -1.96 },
            { isSpreading: true, look: 0, x: 1.5, z: 1.5 },
        ],
    },
    porch: { back: -0.95, front: -1.33, left: -1.45, right: 0.72 },
    walk: createWalk(-0.365, -1.33),
};

/** A long house with one storey and a gable beside its entrance. */
export const SINGLE_STOREY_HOUSE: GarageHouseSite = {
    building: { back: 0.6, front: -0.9, left: -1.8, right: 0.72 },
    driveway: createDriveway(-1.15),
    garage: { back: 0.6, front: -1.15, left: 0.72, right: 2.12 },
    patio: { back: 1.55, front: 0.6, left: -1.5, right: -0.1 },
    planting: {
        beds: [],
        flowers: [
            { look: 1, x: -0.62, z: -1.3 },
            { look: 0, x: 0.48, z: -1.3 },
        ],
        hedges: [],
        shrubs: [
            { look: 1, x: -1.65, z: -1.42 },
            { look: 3, x: -1.3, z: -1.44 },
            { look: 2, x: -0.95, z: -1.42 },
            { look: 0, x: 0.52, z: -1.5 },
        ],
        trees: [
            { isSpreading: true, look: 0, x: -1.55, z: -1.98 },
            { isSpreading: true, look: 1, x: 1.3, z: 1.55 },
        ],
    },
    porch: { back: -0.9, front: -1.18, left: -0.72, right: 0.72 },
    walk: createWalk(-0.05, -1.18),
};

/** A square house of two storeys with a hipped roof and a detached garage. */
export const AMERICAN_FOURSQUARE: DetachedHouseSite = {
    building: { back: 0.85, front: -0.8, left: -1.2, right: 0.75 },
    driveway: { back: 0.55, front: FRONT, left: 1.26, right: 1.94 },
    garage: { back: 1.75, front: 0.55, left: 1.15, right: 2.25 },
    patio: { back: 1.75, front: 0.95, left: -1.0, right: 0.35 },
    porch: { back: -0.8, front: -1.22, left: -1.2, right: 0.75 },
    walk: createWalk(-0.22, -1.22),
    yard: { garden: { back: 2.15, front: 1.15, left: -2.25, right: -1.35 } },
    planting: {
        beds: [],
        flowers: [
            { look: 0, x: -0.48, z: -1.36 },
            { look: 1, x: 0.08, z: -1.36 },
        ],
        hedges: [],
        shrubs: [
            { look: 0, x: -1.05, z: -1.4 },
            { look: 2, x: -0.75, z: -1.42 },
            { look: 1, x: 0.35, z: -1.42 },
            { look: 3, x: 0.65, z: -1.4 },
            { look: 4, x: -2.2, z: -0.3 },
        ],
        trees: [
            { isSpreading: true, look: 0, size: 1.5, x: -1.75, z: -1.5 },
            { look: 1, x: 0.9, z: 1.9 },
        ],
    },
};

/** A house with a steep roof, a gabled wing, and a garage on its right. */
export const TUDOR_HOUSE: DetachedHouseSite = {
    building: { back: 0.75, front: -0.65, left: -1.0, right: 1.35 },
    driveway: { back: -0.85, front: FRONT, left: -2.19, right: -1.07 },
    garage: { back: 0.5, front: -0.85, left: -2.25, right: -1.0 },
    patio: { back: 1.65, front: 0.85, left: -0.35, right: 1.05 },
    porch: { back: -0.65, front: -0.9, left: -0.55, right: 0.15 },
    walk: createWalk(-0.2, -0.9),
    wing: { back: -0.65, front: -1.15, left: 0.15, right: 1.35 },
    planting: {
        beds: [],
        flowers: [{ look: 1, x: -0.52, z: -1.05 }],
        hedges: [{ back: 0.75, front: -0.5, left: 1.55, right: 1.7 }],
        shrubs: [
            { look: 0, x: 0.3, z: -1.32 },
            { look: 2, x: 0.58, z: -1.34 },
            { look: 0, x: 0.92, z: -1.34 },
            { look: 1, x: 1.22, z: -1.32 },
            { look: 3, x: -0.75, z: -0.82 },
        ],
        trees: [
            { isSpreading: true, look: 1, x: 1.9, z: -1.4 },
            { look: 2, x: -1.9, z: 1.5 },
            { isSpreading: true, look: 0, size: 1.45, x: 1.75, z: 1.7 },
        ],
    },
};

/** A long low house with a pool behind it and a garage on its right. */
export const MODERN_RANCH: DetachedHouseSite = {
    building: { back: 0.55, front: -0.6, left: -0.85, right: 2.2 },
    driveway: { back: -0.9, front: FRONT, left: -2.11, right: -0.99 },
    garage: { back: 0.55, front: -0.9, left: -2.25, right: -0.85 },
    patio: { back: 1.5, front: 0.7, left: -1.2, right: 0.2 },
    porch: { back: -0.6, front: -0.85, left: -0.15, right: 0.55 },
    walk: createWalk(0.2, -0.85),
    yard: { pool: { back: 1.95, front: 0.95, left: 0.45, right: 1.95 } },
    planting: {
        beds: [],
        flowers: [],
        hedges: [],
        shrubs: [
            { look: 2, x: -0.6, z: -0.8 },
            { look: 2, x: 0.85, z: -0.8 },
            { look: 2, x: 1.25, z: -0.8 },
            { look: 2, x: 1.65, z: -0.8 },
            { look: 2, x: 2.05, z: -0.8 },
        ],
        trees: [
            { isSpreading: true, look: 1, x: 1.75, z: -1.6 },
            { look: 0, x: -2.05, z: 1.8 },
        ],
    },
};

/** A tall house with a round bay and a veranda around one corner. */
export const VICTORIAN_HOUSE: DetachedHouseSite = {
    building: { back: 0.85, front: -0.7, left: -0.95, right: 0.75 },
    driveway: { back: 0.25, front: FRONT, left: 1.43, right: 2.11 },
    patio: { back: 1.75, front: 0.95, left: -0.6, right: 0.6 },
    porch: { back: -0.7, front: -1.15, left: -0.3, right: 1.15 },
    walk: createWalk(0.22, -1.15),
    wing: { back: 0.15, front: -0.7, left: 0.75, right: 1.15 },
    yard: { shed: { back: 2.15, front: 1.4, left: -2.2, right: -1.45 } },
    planting: {
        beds: [],
        flowers: [
            { look: 0, x: -0.28, z: -1.35 },
            { look: 1, x: 0.0, z: -1.45 },
            { look: 0, x: 0.45, z: -1.38 },
            { look: 1, x: -1.2, z: -1.0 },
        ],
        hedges: [],
        shrubs: [
            { look: 1, x: -0.9, z: -1.25 },
            { look: 3, x: -0.6, z: -1.3 },
            { look: 0, x: 0.65, z: -1.35 },
            { look: 4, x: 0.95, z: -1.35 },
        ],
        trees: [
            { isSpreading: true, look: 0, size: 1.65, x: -1.7, z: -1.65 },
            { isSpreading: true, look: 1, x: -1.8, z: 0.4 },
            { look: 2, x: 1.3, z: 1.75 },
        ],
    },
};

/** A small brick house without a garage, with a playground behind it. */
export const SMALL_BRICK_HOUSE: DetachedHouseSite = {
    building: { back: 0.7, front: -0.65, left: -0.8, right: 0.7 },
    driveway: { back: 0.35, front: FRONT, left: 1.06, right: 1.74 },
    patio: { back: 1.5, front: 0.8, left: -0.55, right: 0.55 },
    porch: { back: -0.65, front: -0.92, left: -0.1, right: 0.42 },
    walk: createWalk(0.16, -0.92),
    yard: {
        playground: { back: 2.15, front: 1.0, left: -2.2, right: -0.9 },
        shed: { back: 2.15, front: 1.4, left: 1.4, right: 2.2 },
    },
    planting: {
        beds: [],
        flowers: [{ look: 1, x: -0.5, z: -1.05 }],
        hedges: [],
        shrubs: [
            { look: 0, x: -0.65, z: -0.88 },
            { look: 1, x: -0.35, z: -0.88 },
            { look: 2, x: 0.6, z: -0.88 },
        ],
        trees: [
            { isSpreading: true, look: 0, size: 1.5, x: -1.65, z: -0.7 },
            { look: 1, x: -2.05, z: -1.95 },
            { look: 0, x: 2.05, z: -0.2 },
        ],
    },
};

/** Two flat-roofed boxes with a wooden deck and a garage on the left. */
export const CONTEMPORARY_HOUSE: DetachedHouseSite = {
    building: { back: 0.7, front: -0.65, left: -1.7, right: 0.75 },
    driveway: { back: -0.95, front: FRONT, left: 0.94, right: 2.06 },
    garage: { back: 0.45, front: -0.95, left: 0.75, right: 2.25 },
    patio: { back: 1.6, front: 0.8, left: -1.5, right: 0.4 },
    porch: { back: -0.65, front: -0.92, left: -0.22, right: 0.45 },
    walk: createWalk(0.12, -0.92),
    yard: { garden: { back: 2.05, front: 1.1, left: 0.9, right: 2.2 } },
    planting: {
        beds: [],
        flowers: [],
        hedges: [{ back: 0.9, front: -0.6, left: -2.2, right: -2.05 }],
        shrubs: [
            { look: 2, x: -1.55, z: -0.9 },
            { look: 2, x: -1.15, z: -0.9 },
            { look: 2, x: -0.75, z: -0.9 },
        ],
        trees: [
            { look: 1, x: -2.05, z: -1.55 },
            { isSpreading: true, look: 0, x: -2.0, z: 1.8 },
        ],
    },
};

/** A narrow home that stands across its lot, with a shed behind it. */
export const MANUFACTURED_HOME: DetachedHouseSite = {
    building: { back: 1.4, front: -1.3, left: -0.85, right: 0.25 },
    driveway: { back: 0.4, front: FRONT, left: 1.08, right: 1.76 },
    patio: { back: 1.3, front: 0.6, left: -2.1, right: -1.05 },
    porch: { back: 0.15, front: -0.55, left: 0.25, right: 0.72 },
    walk: createWalk(0.5, -0.55),
    yard: { shed: { back: 2.15, front: 1.35, left: 1.3, right: 2.2 } },
    planting: {
        beds: [],
        flowers: [{ look: 0, x: 0.12, z: -1.48 }],
        hedges: [],
        shrubs: [
            { look: 0, x: -0.65, z: -1.5 },
            { look: 3, x: -0.15, z: -1.5 },
        ],
        trees: [
            { isSpreading: true, look: 1, size: 1.55, x: -1.7, z: -1.35 },
            { isSpreading: true, look: 0, x: 0.75, z: 1.75 },
            { look: 2, x: -1.85, z: 1.85 },
        ],
    },
};

/** A family house of two storeys with a garage on its right. */
export const TRADITIONAL_HOUSE: DetachedHouseSite = {
    building: { back: 0.7, front: -0.7, left: -0.85, right: 1.55 },
    driveway: { back: -1.15, front: FRONT, left: -2.14, right: -1.02 },
    garage: { back: 0.45, front: -1.15, left: -2.3, right: -0.85 },
    patio: { back: 1.6, front: 0.8, left: 0.1, right: 1.4 },
    porch: { back: -0.7, front: -0.98, left: 0.0, right: 0.7 },
    walk: createWalk(0.35, -0.98),
    yard: { playground: { back: 2.15, front: 0.9, left: -2.2, right: -0.95 } },
    planting: {
        beds: [],
        flowers: [
            { look: 0, x: -0.14, z: -1.15 },
            { look: 1, x: 0.84, z: -1.15 },
        ],
        hedges: [],
        shrubs: [
            { look: 0, x: -0.65, z: -0.92 },
            { look: 1, x: -0.35, z: -0.92 },
            { look: 2, x: 1.0, z: -0.92 },
            { look: 3, x: 1.32, z: -0.92 },
        ],
        trees: [
            { isSpreading: true, look: 0, x: 1.9, z: -1.35 },
            { look: 0, x: 0.9, z: -1.8 },
            { isSpreading: true, look: 1, size: 1.45, x: 1.75, z: 1.65 },
        ],
    },
};

/** Ends of the fence around the back yard. */
export const DETACHED_HOUSE_FENCE: SiteArea = {
    back: DETACHED_HOUSE_DEPTH / 2 - FENCE_INSET,
    front: 0.3,
    left: -DETACHED_HOUSE_WIDTH / 2 + FENCE_INSET,
    right: DETACHED_HOUSE_WIDTH / 2 - FENCE_INSET,
};

/**
 * Lots in the order of the variants. The first four are the two houses of the
 * older street in two colours each; every later variant is a design of its own.
 */
const SITES: readonly DetachedHouseSite[] = [
    TWO_STOREY_HOUSE,
    SINGLE_STOREY_HOUSE,
    TWO_STOREY_HOUSE,
    SINGLE_STOREY_HOUSE,
    AMERICAN_FOURSQUARE,
    TUDOR_HOUSE,
    MODERN_RANCH,
    VICTORIAN_HOUSE,
    SMALL_BRICK_HOUSE,
    CONTEMPORARY_HOUSE,
    MANUFACTURED_HOME,
    TRADITIONAL_HOUSE,
];

export const DETACHED_HOUSE_VARIANT_COUNT: number = SITES.length;

/** Returns the lot of a variant. */
export function getDetachedHouseSite(variant: number): DetachedHouseSite {
    return SITES[variant % SITES.length];
}

/** Returns the rectangle around every house and garage of all variants. */
export function getDetachedHouseStructure(): SiteArea {
    const parts: readonly SiteArea[] = SITES.flatMap(
        ({ building, garage, porch, wing }) =>
            [building, garage, porch, wing].filter(
                (part) => part !== undefined,
            ),
    );

    return {
        back: Math.max(...parts.map((part) => part.back)),
        front: Math.min(...parts.map((part) => part.front)),
        left: Math.min(...parts.map((part) => part.left)),
        right: Math.max(...parts.map((part) => part.right)),
    };
}

/** Returns the land that a variant uses. The front lawn stays open ground. */
export function getDetachedHouseGround(variant: number): SiteGround {
    const { building, driveway, garage, planting, porch, walk, wing } =
        getDetachedHouseSite(variant);

    return {
        asphalt: [],
        covered: [
            building,
            ...[garage, wing].filter((part) => part !== undefined),
            porch,
            driveway,
            walk,
            // The fence keeps the greenery of the town out of the back yard.
            DETACHED_HOUSE_FENCE,
        ],
        entrances: [],
        planting,
    };
}
