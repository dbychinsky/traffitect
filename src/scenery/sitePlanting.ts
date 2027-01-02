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

/* The lawn behind the diner; the windows and the back door stay free. */
const DINER_GARDEN: Pick<SitePlanting, 'shrubs' | 'trees'> = {
    shrubs: [
        { look: 2, x: 1.36, z: 1.96 },
        { look: 1, x: 1.62, z: 2.14 },
        { look: 0, x: 2.72, z: 1.62 },
        { look: 4, x: 2.8, z: 1.34 },
        { look: 3, x: 1.98, z: 2.2 },
    ],
    trees: [{ isSpreading: true, look: 1, x: 2.46, z: 2.02 }],
};

/** Returns low flowers between the shrubs of a bed. */
function getBedFlowers(
    beds: readonly SiteArea[],
    garden: BusinessSite['garden'],
): readonly SitePlant[] {
    if (garden === undefined) return [];
    const spacing: number = garden === 'cottage' ? 0.34 : 0.17;

    return beds.flatMap(({ front, left, right }) => {
        const count: number = Math.floor((right - left) / spacing);

        return (
            Array.from({ length: count }, (_, index) => ({
                // Short drifts of one colour rather than a mix.
                look: garden === 'cottage' ? 1 : Math.floor(index / 4),
                x: left + ((index + 1) * (right - left)) / (count + 1),
                z: front + 0.045,
            }))
                // Gaps keep the drifts apart.
                .filter((_, index) => garden === 'cottage' || index % 4 !== 3)
        );
    });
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

    if (site.garden === 'cottage' && site.isDeadEnd) {
        shrubs.push(...DINER_GARDEN.shrubs);
        trees.push(...DINER_GARDEN.trees);
    }

    return {
        beds: walk.beds,
        flowers: getBedFlowers(walk.beds, site.garden),
        hedges: getBackHedges(back, [left, right], ground.asphalt),
        shrubs,
        trees,
    };
}

/* Low shrubs along the quiet walls of the pharmacy; its front stays open. */
const PHARMACY_PLANTING: SitePlanting = {
    beds: [],
    flowers: [
        { look: 1, x: -2.4, z: -1.02 },
        { look: 1, x: -2.4, z: -0.1 },
        { look: 1, x: -0.36, z: 1.1 },
        { look: 1, x: 0.7, z: 0.86 },
    ],
    hedges: [],
    shrubs: [
        { look: 2, x: -2.46, z: -0.78 },
        { look: 0, x: -2.44, z: -0.44 },
        { look: 3, x: -2.46, z: 0.04 },
        { look: 2, x: -0.72, z: 1.14 },
        { look: 4, x: -0.06, z: 1.16 },
        { look: 3, x: 0.28, z: 1.12 },
        { look: 0, x: 0.74, z: 0.52 },
        // The lawn between the parking and the next site.
        { look: 2, x: 1.28, z: -2.92 },
        { look: 1, x: 1.2, z: -2.6 },
        { look: 3, x: 1.52, z: 0.34 },
        { look: 0, x: 1.16, z: 0.66 },
    ],
    trees: [
        { look: 1, x: 1.56, z: -2.52 },
        { isSpreading: true, look: 0, x: 1.5, z: 0.84 },
    ],
};

/** Plants the pharmacy beside its building, clear of the parking. */
export function getPharmacyPlanting(): SitePlanting {
    return PHARMACY_PLANTING;
}

/* Uneven groups look grown rather than laid out. */
const GROCERY_TREES: readonly SitePlant[] = [
    // Behind the outer row.
    { isSpreading: true, look: 0, x: 1.72, z: 5.5 },
    { look: 1, x: 2.72, z: 5.6 },
    { isSpreading: true, look: 1, x: -3.55, z: 5.5 },
    // At the ends of the row behind the store.
    { look: 0, x: -3.62, z: 3.08 },
    { isSpreading: true, look: 1, x: 1.02, z: 3.2 },
    // Beside the side way.
    { look: 2, x: 3.3, z: 1.38 },
];
/* Groups beside the side way, then around the ends of the rows. */
const GROCERY_SHRUBS: readonly SitePlant[] = [
    { look: 4, x: 3.2, z: -2.42 },
    { look: 2, x: 3.34, z: -2.16 },
    { look: 0, x: 3.18, z: -0.42 },
    { look: 1, x: 3.34, z: -0.18 },
    { look: 3, x: 3.16, z: 0.02 },
    { look: 4, x: 3.18, z: 1.7 },
    { look: 2, x: 3.2, z: 3.1 },
    { look: 1, x: 3.34, z: 3.34 },
    { look: 0, x: 3.16, z: 3.56 },
    { look: 3, x: 3.2, z: 4.9 },
    { look: 4, x: 2.38, z: 5.42 },
    { look: 2, x: 2.2, z: 5.72 },
    { look: 1, x: -3.08, z: 5.2 },
    { look: 0, x: -3.1, z: 5.72 },
    { look: 4, x: -3.24, z: 3.4 },
    { look: 2, x: -3.42, z: 2.84 },
    { look: 1, x: 0.64, z: 3.44 },
    { look: 2, x: 0.68, z: 3.14 },
];
const GROCERY_FLOWERS: readonly SitePlant[] = [
    { look: 0, x: 3.1, z: -2.2 },
    { look: 1, x: 3.12, z: 0.2 },
    { look: 1, x: 3.1, z: 3.3 },
    { look: 0, x: 0.86, z: 3.5 },
    { look: 1, x: 1.18, z: 3.46 },
    { look: 0, x: 1.3, z: 2.86 },
    { look: 1, x: -2.9, z: 5.46 },
    { look: 0, x: 2.04, z: 5.38 },
];

const GROCERY_BED_DEPTH: number = 0.36;
const GROCERY_BED_SETBACK: number = 0.06;
/** Looks of the shrubs along a bed of the grocery store; 1 and 4 bloom. */
const GROCERY_BED_LOOKS: readonly number[] = [2, 1, 0, 4, 3, 2, 1, 0];

/** Returns beds with shrubs at the back and low flowers before them. */
function getGroceryBeds(
    { left, right }: BusinessArea,
    walkwayFront: number,
    path: SiteArea,
): Required<Pick<SitePlanting, 'beds' | 'flowers' | 'shrubs'>> {
    const back: number = walkwayFront - GROCERY_BED_SETBACK;
    const front: number = back - GROCERY_BED_DEPTH;
    const beds: readonly SiteArea[] = [
        { back, front, left: left + 0.05, right: path.left - BED_PATH_GAP },
        { back, front, left: path.right + BED_PATH_GAP, right: right + 0.9 },
    ];
    const fill = (spacing: number, z: number): readonly SitePlant[] =>
        beds.flatMap((bed) => {
            const length: number = bed.right - bed.left - 0.1;
            const count: number = Math.floor(length / spacing);

            return Array.from({ length: count }, (_, index) => ({
                look: index,
                x: bed.left + 0.05 + ((index + 0.5) * length) / count,
                z,
            }));
        });

    return {
        beds,
        // Every third place stays open, so the flowers form short drifts.
        flowers: fill(0.17, front + 0.1)
            .filter(({ look }) => look % 3 !== 2)
            .map((plant) => ({ ...plant, look: Math.floor(plant.look / 3) })),
        shrubs: fill(0.34, back - 0.13).map((plant) => ({
            ...plant,
            look: GROCERY_BED_LOOKS[plant.look % GROCERY_BED_LOOKS.length],
        })),
    };
}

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
    const { beds, flowers, shrubs } = getGroceryBeds(
        BUSINESS_SITES['grocery-store'].building,
        ground.walkway.front,
        ground.path,
    );

    return {
        beds,
        flowers: [...flowers, ...GROCERY_FLOWERS],
        hedges: getBackHedges(
            centerZ + depth / 2 - SITE_INSET,
            [-3.75, 3.3],
            ground.asphalt,
        ),
        shrubs: [...shrubs, ...GROCERY_SHRUBS],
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
