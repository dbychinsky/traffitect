/** Bounds of a rectangle in the local coordinates of an object. */
export interface SiteArea {
    readonly back: number;
    readonly front: number;
    readonly left: number;
    readonly right: number;
}

/** A tree or a shrub; `look` chooses the appearance. */
export interface SitePlant {
    /** A grown tree with a broad crown instead of a young one. */
    readonly isSpreading?: boolean;
    readonly look: number;
    /** Size of a grown tree; a mature one is larger than 1. */
    readonly size?: number;
    readonly x: number;
    readonly z: number;
}

export interface SitePlanting {
    /** Curbed soil with shrubs along a walk. */
    readonly beds: readonly SiteArea[];
    /** Low flowers at the edge of a bed or beside shrubs. */
    readonly flowers?: readonly SitePlant[];
    /** Clipped hedges; the longer side gives their direction. */
    readonly hedges: readonly SiteArea[];
    readonly shrubs: readonly SitePlant[];
    readonly trees: readonly SitePlant[];
}

/**
 * Describes how a site uses its land, in the local coordinates of its object.
 *
 * Everything that is not listed is open ground. The meadow of the map shows
 * there, and the greenery of the town grows there, so a site has no visible
 * edge of its own.
 */
export interface SiteGround {
    /** Plants of the site itself. They do not affect its curbs. */
    readonly planting?: SitePlanting;
    /** Asphalt for vehicles. A curb separates it from open ground. */
    readonly asphalt: readonly SiteArea[];
    /** Buildings, walks, terraces, and composed beds. Nothing else grows here. */
    readonly covered: readonly SiteArea[];
    /** Places where vehicles cross the edge of the asphalt without a curb. */
    readonly entrances: readonly SiteArea[];
}

/** Reaches a little over the edges, so that they count as open. */
const THROAT_MARGIN: number = 0.02;

/** Returns an entrance that continues an area across one of its edges. */
export function createEntrance(
    area: SiteArea,
    side: keyof SiteArea,
    length: number = 1,
): SiteArea {
    switch (side) {
        case 'back':
            return { ...area, back: area.back + length, front: area.back };
        case 'front':
            return { ...area, back: area.front, front: area.front - length };
        case 'left':
            return { ...area, left: area.left - length, right: area.left };
        case 'right':
            return { ...area, left: area.right, right: area.right + length };
    }
}

/**
 * Returns the way from the street to the first space. It has no curb on either
 * side, like the driveway that it continues.
 */
export function createThroat(way: SiteArea, back: number): SiteArea {
    return {
        back,
        front: way.front - 1,
        left: way.left - THROAT_MARGIN,
        right: way.right + THROAT_MARGIN,
    };
}

/** Returns an area moved from the front to the back. */
export function shiftArea(area: SiteArea, z: number): SiteArea {
    return { ...area, back: area.back + z, front: area.front + z };
}
