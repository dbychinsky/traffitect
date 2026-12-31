import {
    BUSINESS_SITES,
    type BusinessArea,
    type BusinessSite,
} from '#/scenery/localBusinessLayout';
import type { SiteArea, SitePlant, SitePlanting } from '#/scenery/siteArea';
import {
    SHOPPING_CENTER_AISLE_Z,
    SHOPPING_CENTER_BUILDING,
    SHOPPING_CENTER_DEPTH,
    SHOPPING_CENTER_SPACE_DEPTH,
    SHOPPING_CENTER_SPACE_WIDTH,
    SHOPPING_CENTER_WALKWAY_HALF_WIDTH,
    SHOPPING_CENTER_WIDTH,
} from '#/scenery/shoppingCenterLayout';

/*
 * The decorative planting of each site: what its owner clips and waters. It is
 * part of the model and lies on the common ground, without a lawn of its own.
 * Boundaries between neighbours and the greenery behind a street belong to the
 * town, not to a site.
 */

/** Half of the ground that a shrub or a young tree takes. */
const SHRUB_REACH: number = 0.17;
const TREE_REACH: number = 0.24;

const BED_DEPTH: number = 0.24;
/** A strip of open ground lies between a bed and the walk behind it. */
const BED_SETBACK: number = 0.3;
const BED_PATH_GAP: number = 0.12;
const SHRUB_SPACING: number = 0.34;
const HEDGE_DEPTH: number = 0.16;
/** The hedge along the back stands this far inside the site. */
const HEDGE_INSET: number = 0.04;
/** A hedge does not grow over asphalt. */
const HEDGE_CLEARANCE: number = 0.1;
const SITE_INSET: number = 0.02;

/** Lists the ground that the planting covers. */
export function getPlantedAreas({
    beds,
    hedges,
    shrubs,
    trees,
}: SitePlanting): readonly SiteArea[] {
    const around = ({ x, z }: SitePlant, reach: number): SiteArea => ({
        back: z + reach,
        front: z - reach,
        left: x - reach,
        right: x + reach,
    });

    return [
        ...beds,
        ...hedges,
        ...shrubs.map((shrub) => around(shrub, SHRUB_REACH)),
        ...trees.map((tree) => around(tree, TREE_REACH)),
    ];
}

/** Returns the parts of a range that stay clear of the given ranges. */
function subtractRanges(
    [start, end]: readonly [number, number],
    holes: readonly (readonly [number, number])[],
): readonly (readonly [number, number])[] {
    return holes.reduce<readonly (readonly [number, number])[]>(
        (parts, [from, to]) =>
            parts.flatMap(([left, right]) => [
                ...(from > left
                    ? [[left, Math.min(right, from)] as const]
                    : []),
                ...(to < right ? [[Math.max(left, to), right] as const] : []),
            ]),
        [[start, end]],
    );
}

/** Returns a hedge at the back of a site, interrupted where asphalt ends there. */
export function getBackHedges(
    back: number,
    range: readonly [number, number],
    asphalt: readonly SiteArea[],
): readonly SiteArea[] {
    const front: number = back - HEDGE_INSET - HEDGE_DEPTH;
    const holes: readonly (readonly [number, number])[] = asphalt
        .filter((area) => area.back > front && area.front < back - HEDGE_INSET)
        .map((area) => [
            area.left - HEDGE_CLEARANCE,
            area.right + HEDGE_CLEARANCE,
        ]);

    return subtractRanges(range, holes)
        .filter(([left, right]) => right - left > 0.3)
        .map(([left, right]) => ({
            back: back - HEDGE_INSET,
            front,
            left,
            right,
        }));
}

/** Returns a bed with shrubs on each side of the path to a door. */
function getWalkBeds(
    building: BusinessArea,
    walkwayFront: number,
    path: SiteArea,
): Pick<SitePlanting, 'beds' | 'shrubs'> {
    const back: number = walkwayFront - BED_SETBACK;
    const beds: readonly SiteArea[] = [
        [building.left + 0.05, path.left - BED_PATH_GAP],
        [path.right + BED_PATH_GAP, building.right - 0.05],
    ]
        .filter(([left, right]) => right - left > 0.4)
        .map(([left, right]) => ({
            back,
            front: back - BED_DEPTH,
            left,
            right,
        }));

    return {
        beds,
        shrubs: beds.flatMap(({ left, right }) => {
            const count: number = Math.floor((right - left) / SHRUB_SPACING);

            return Array.from({ length: count }, (_, index) => ({
                look: index,
                x: left + ((index + 0.5) * (right - left)) / count,
                z: back - BED_DEPTH / 2,
            }));
        }),
    };
}

/** Plants the front, the ends of the rows, and the back of a business. */
export function getBusinessPlanting(
    site: BusinessSite,
    ground: {
        readonly asphalt: readonly SiteArea[];
        readonly path: SiteArea;
        readonly walkway: SiteArea;
    },
): SitePlanting {
    const { building, buildingSide, depth, spaces } = site;
    const front: number = -depth / 2 + SITE_INSET;
    const back: number = depth / 2 - SITE_INSET;
    const walk = getWalkBeds(building, ground.walkway.front, ground.path);
    const shrubs: SitePlant[] = [...walk.shrubs];
    const trees: SitePlant[] = [];

    for (const side of [-1, 1] as const) {
        const row = spaces.filter((space) => space.side === side);
        if (row.length === 0) continue;
        const { x } = row[0];
        const rowFront: number = row[0].z - 0.29;
        const rowBack: number = row[row.length - 1].z + 0.29;
        // Low plants do not hide the street from drivers.
        if (rowFront - front > 0.6) {
            shrubs.push(
                { look: 1, x: x - 0.22, z: (front + rowFront) / 2 },
                { look: 2, x: x + 0.22, z: (front + rowFront) / 2 + 0.06 },
            );
        }
        // The yard begins behind the row beside the building.
        if (side !== buildingSide && back - rowBack > 0.9) {
            trees.push({ look: 1, x: x + 0.14, z: rowBack + 0.42 });
            shrubs.push({ look: 0, x: x - 0.26, z: rowBack + 0.3 });
        }
    }

    const left: number = Math.min(
        building.left,
        ...ground.asphalt.map((area) => area.left),
    );
    const right: number = Math.max(
        building.right,
        ...ground.asphalt.map((area) => area.right),
    );

    return {
        beds: walk.beds,
        hedges: getBackHedges(back, [left, right], ground.asphalt),
        shrubs,
        trees,
    };
}

/* Uneven groups look grown rather than laid out. */
const GROCERY_TREES: readonly SitePlant[] = [
    // Behind the outer row.
    { look: 0, x: 1.45, z: 5.45 },
    { look: 1, x: 2.5, z: 5.55 },
    // At the ends of the rows.
    { look: 2, x: -3.55, z: 5.48 },
    { look: 0, x: -3.6, z: 3.08 },
    { look: 1, x: 1.12, z: 3.12 },
];
/* Beside the side way, then around the ends of the rows. */
const GROCERY_SHRUBS: readonly SitePlant[] = [
    { look: 0, x: 3.18, z: -2.45 },
    { look: 1, x: 3.22, z: -2.14 },
    { look: 2, x: 3.18, z: -0.62 },
    { look: 3, x: 3.2, z: 0.42 },
    { look: 2, x: 3.22, z: 1.22 },
    { look: 1, x: 3.18, z: 1.52 },
    { look: 0, x: 3.2, z: 2.62 },
    { look: 3, x: 3.2, z: 3.4 },
    { look: 0, x: 3.18, z: 4.72 },
    { look: 3, x: 2.74, z: 5.36 },
    { look: 1, x: -3.05, z: 5.18 },
    { look: 0, x: -3.12, z: 5.66 },
    { look: 3, x: -3.08, z: 3.38 },
    { look: 0, x: 0.68, z: 3.36 },
];

/** Plants the grocery store: the front beds and the edges of its parking. */
export function getGroceryPlanting(
    ground: {
        readonly asphalt: readonly SiteArea[];
        readonly path: SiteArea;
        readonly walkway: SiteArea;
    },
    centerZ: number,
    depth: number,
): SitePlanting {
    const { building } = BUSINESS_SITES['grocery-store'];
    const walk = getWalkBeds(building, ground.walkway.front, ground.path);

    return {
        beds: walk.beds,
        hedges: getBackHedges(
            centerZ + depth / 2 - SITE_INSET,
            [-3.75, 3.3],
            ground.asphalt,
        ),
        shrubs: [...walk.shrubs, ...GROCERY_SHRUBS],
        trees: GROCERY_TREES,
    };
}

/** Plants the far edge and the corners of the parking of the shopping center. */
export function getShoppingCenterPlanting(): SitePlanting {
    const edgeX: number = SHOPPING_CENTER_WIDTH / 2 - 0.04;
    const back: number = SHOPPING_CENTER_DEPTH / 2 - SITE_INSET;
    const aisleBack: number = SHOPPING_CENTER_AISLE_Z + 0.625;
    const rowEdge: number =
        SHOPPING_CENTER_WALKWAY_HALF_WIDTH +
        6 * SHOPPING_CENTER_SPACE_WIDTH +
        0.03;
    const islandX: number = (edgeX + rowEdge) / 2;
    const sideX: number = (SHOPPING_CENTER_BUILDING.right + edgeX) / 2;
    const rowBack: number = aisleBack + SHOPPING_CENTER_SPACE_DEPTH + 0.02;

    return {
        beds: [],
        hedges: getBackHedges(back, [-edgeX, edgeX], []),
        shrubs: [
            ...[-1, 1].map((side) => ({
                look: 1,
                x: side * islandX,
                z: aisleBack + 0.22,
            })),
            // Along the closed side of the building.
            ...Array.from({ length: 5 }, (_, index) => ({
                look: index,
                x: sideX,
                z: SHOPPING_CENTER_BUILDING.front + 0.32 + index * 0.34,
            })),
        ],
        trees: [
            ...[-2.6, -1.3, 0, 1.3, 2.6].map((x, index) => ({
                look: index,
                x,
                z: rowBack + 0.24,
            })),
            ...[-1, 1].map((side) => ({
                look: 0,
                x: side * islandX,
                z: aisleBack + 0.62,
            })),
        ],
    };
}
