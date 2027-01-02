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
    readonly garage: SiteArea;
    readonly patio: SiteArea;
    readonly planting: SitePlanting;
    readonly porch: SiteArea;
    readonly walk: SiteArea;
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
export const TWO_STOREY_HOUSE: DetachedHouseSite = {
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
export const SINGLE_STOREY_HOUSE: DetachedHouseSite = {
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

/** Ends of the fence around the back yard. */
export const DETACHED_HOUSE_FENCE: SiteArea = {
    back: DETACHED_HOUSE_DEPTH / 2 - FENCE_INSET,
    front: 0.3,
    left: -DETACHED_HOUSE_WIDTH / 2 + FENCE_INSET,
    right: DETACHED_HOUSE_WIDTH / 2 - FENCE_INSET,
};

/** Returns the lot of a variant. Even variants have two storeys. */
export function getDetachedHouseSite(variant: number): DetachedHouseSite {
    return variant % 2 === 0 ? TWO_STOREY_HOUSE : SINGLE_STOREY_HOUSE;
}

/** Returns the land that a variant uses. The front lawn stays open ground. */
export function getDetachedHouseGround(variant: number): SiteGround {
    const { building, driveway, garage, planting, porch, walk } =
        getDetachedHouseSite(variant);

    return {
        asphalt: [],
        covered: [
            building,
            garage,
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
