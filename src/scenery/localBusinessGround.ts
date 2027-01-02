import {
    BUSINESS_AISLE_HALF_WIDTH,
    BUSINESS_SITES,
    BUSINESS_SPACE_DEPTH,
    BUSINESS_SPACE_WIDTH,
    GROCERY_AISLE_Z,
    GROCERY_REAR_PARKING_BACK,
    GROCERY_REAR_PARKING_FRONT,
    GROCERY_REAR_WALK,
    GROCERY_WASTE_YARD,
    PHARMACY_PARKING_FRONT,
    type BusinessSite,
} from '#/scenery/localBusinessLayout';
import {
    createThroat,
    type SiteArea,
    type SiteGround,
} from '#/scenery/siteArea';

/*
 * The asphalt, the walks, and the yard of a small business. The model draws
 * them, and the greenery of the town keeps clear of them.
 */

const INSET: number = 0.02;
/** The walkway before the shop windows, between the building and the street. */
export const BUSINESS_WALKWAY_DEPTH: number = 0.42;
/** The diner porch is deep enough for two rows of outdoor tables. */
export const DINER_PORCH_DEPTH: number = 0.82;
const PORCH_WALKWAY_MARGIN: number = 0.04;
/** As wide as the footpaths that lead to the sidewalk. */
export const BUSINESS_PATH_WIDTH: number = 0.56;
/** Open ground between the yard and the back of the site. */
const YARD_SETBACK: number = 0.4;
const DEAD_END_SETBACK: number = 0.24;
/** Cars that turn into the rear aisle of the grocery store need this space. */
const TURNING_MARGIN: number = 0.1;
/** The lines at the end of a row lie on the asphalt. */
const ROW_MARGIN: number = 0.03;
export const WASTE_ENCLOSURE_WIDTH: number = 0.8;
const WASTE_ENCLOSURE_DEPTH: number = 0.42;
const DINER_SERVICE_CLEARANCE: number = 0.25;

/** Fenced goods beside the hardware store. */
export const TIMBER_YARD: SiteArea = {
    back: BUSINESS_SITES['hardware-store'].building.back,
    front: BUSINESS_SITES['hardware-store'].building.front + 0.5,
    left: BUSINESS_SITES['hardware-store'].building.right + 0.04,
    right: 3.4,
};

/** Describes the ground of a business with its named parts. */
export interface BusinessGround extends SiteGround {
    /** Walk from the street to the door. */
    readonly path: SiteArea;
    /** Walk between the parking and the building. */
    readonly sideWalkway: SiteArea;
    /** Walk before the shop windows. */
    readonly walkway: SiteArea;
    readonly wasteEnclosure: SiteArea;
}

/** Ground areas of a pharmacy with parking across its front. */
export interface PharmacyGround extends SiteGround {
    readonly parking: SiteArea;
    readonly path: SiteArea;
    readonly walkway: SiteArea;
}

/** Returns the ground of a business with one row or two beside its way in. */
export function getBusinessGround(
    site: BusinessSite,
    isDiner: boolean = false,
): BusinessGround {
    const { aisleX, building, buildingSide, depth, pathX, spaces } = site;
    const back: number = depth / 2 - INSET;
    const front: number = -depth / 2 + INSET;
    const walkwayFront: number =
        building.front -
        (isDiner
            ? DINER_PORCH_DEPTH + PORCH_WALKWAY_MARGIN
            : BUSINESS_WALKWAY_DEPTH);
    const aisle: SiteArea = {
        back: back - (site.isDeadEnd ? DEAD_END_SETBACK : INSET),
        front,
        left: aisleX - BUSINESS_AISLE_HALF_WIDTH,
        // The lawn begins at the driveway.
        right: aisleX + BUSINESS_AISLE_HALF_WIDTH,
    };
    const rows: readonly SiteArea[] = ([-1, 1] as const).flatMap((side) => {
        const row = spaces.filter((space) => space.side === side);
        if (row.length === 0) return [];
        const outer: number =
            aisleX + side * (BUSINESS_AISLE_HALF_WIDTH + BUSINESS_SPACE_DEPTH);

        return [
            {
                back:
                    row[row.length - 1].z +
                    BUSINESS_SPACE_WIDTH / 2 +
                    ROW_MARGIN,
                front: row[0].z - BUSINESS_SPACE_WIDTH / 2 - ROW_MARGIN,
                left: side === -1 ? outer : aisle.right,
                right: side === -1 ? aisle.left : outer,
            },
        ];
    });
    const buildingRow: SiteArea =
        rows[buildingSide === 1 ? rows.length - 1 : 0];
    const walkway: SiteArea = {
        back: building.front,
        front: walkwayFront,
        left: building.left,
        right: building.right,
    };
    const sideWalkway: SiteArea = {
        back: building.back,
        front: walkwayFront,
        left: buildingSide === -1 ? building.right : buildingRow.right,
        right: buildingSide === -1 ? buildingRow.left : building.left,
    };
    const path: SiteArea = {
        back: walkwayFront,
        front,
        left: pathX - BUSINESS_PATH_WIDTH / 2,
        right: pathX + BUSINESS_PATH_WIDTH / 2,
    };
    const yardBack: number = back - YARD_SETBACK;
    const wasteLeft: number =
        building.left +
        (buildingSide === -1 ? 0.5 : 0) +
        0.1 -
        WASTE_ENCLOSURE_WIDTH / 2;
    const wasteEnclosure: SiteArea = {
        back: yardBack,
        front: yardBack - WASTE_ENCLOSURE_DEPTH,
        left: wasteLeft,
        right: wasteLeft + WASTE_ENCLOSURE_WIDTH,
    };
    const yardOuter: number =
        buildingSide === -1
            ? building.left
            : isDiner
              ? wasteEnclosure.right + DINER_SERVICE_CLEARANCE
              : building.right;
    // The yard begins beside the row and continues behind the building.
    const yard: readonly SiteArea[] = [
        {
            back: yardBack,
            front: buildingRow.back,
            left: buildingRow.left,
            right: buildingRow.right,
        },
        {
            back: yardBack,
            front: building.back,
            left: buildingSide === -1 ? yardOuter : buildingRow.right,
            right: buildingSide === -1 ? buildingRow.left : yardOuter,
        },
    ];

    return {
        asphalt: [aisle, ...rows, ...yard],
        covered: [building, walkway, sideWalkway, path, wasteEnclosure],
        entrances: [
            createThroat(aisle, Math.min(...rows.map(({ front }) => front))),
        ],
        path,
        sideWalkway,
        walkway,
        wasteEnclosure,
    };
}

/** Returns the front parking, entrance path, and walk of a pharmacy. */
export function getPharmacyGround(site: BusinessSite): PharmacyGround {
    const { aisleX, building, pathX, width } = site;
    const walkwayFront: number = building.front - BUSINESS_WALKWAY_DEPTH;
    const parking: SiteArea = {
        back: walkwayFront + 0.04,
        front: PHARMACY_PARKING_FRONT,
        left: -width / 2 + INSET * 2,
        right: aisleX + BUSINESS_AISLE_HALF_WIDTH,
    };
    const walkway: SiteArea = {
        back: building.front,
        front: walkwayFront,
        left: building.left,
        right: building.right,
    };
    const path: SiteArea = {
        back: walkwayFront,
        front: parking.front,
        left: pathX - BUSINESS_PATH_WIDTH / 2,
        right: pathX + BUSINESS_PATH_WIDTH / 2,
    };

    return {
        asphalt: [parking],
        covered: [building, walkway, path],
        entrances: [
            createThroat(
                {
                    ...parking,
                    left: aisleX - BUSINESS_AISLE_HALF_WIDTH,
                    right: aisleX + BUSINESS_AISLE_HALF_WIDTH,
                },
                parking.front + 0.14,
            ),
        ],
        parking,
        path,
        walkway,
    };
}

/** Returns the ground of the grocery store with its parking at the back. */
export function getGroceryGround(site: BusinessSite): BusinessGround {
    const { aisleX, building, centerZ = 0, depth, pathX, spaces, width } = site;
    const front: number = centerZ - depth / 2 + INSET;
    const left: number = -width / 2 + INSET * 2;
    const accessLeft: number = aisleX - BUSINESS_AISLE_HALF_WIDTH;
    const accessRight: number = aisleX + BUSINESS_AISLE_HALF_WIDTH;
    const aisleBack: number = GROCERY_AISLE_Z + BUSINESS_AISLE_HALF_WIDTH;
    const aisleFront: number = GROCERY_AISLE_Z - BUSINESS_AISLE_HALF_WIDTH;
    const walkwayFront: number = building.front - BUSINESS_WALKWAY_DEPTH;
    const getRow = (side: -1 | 1): Pick<SiteArea, 'left' | 'right'> => {
        const row = spaces.filter((space) => space.side === side);
        const margin: number = BUSINESS_SPACE_WIDTH / 2 + ROW_MARGIN;

        return {
            left: row[0].x - margin,
            right: row[row.length - 1].x + margin,
        };
    };
    const access: SiteArea = {
        back: aisleBack,
        front,
        left: accessLeft,
        right: accessRight,
    };
    const sideWalkway: SiteArea = {
        back: GROCERY_REAR_WALK.back,
        front: walkwayFront,
        left: building.right,
        right: accessLeft,
    };
    const walkway: SiteArea = {
        back: building.front,
        front: walkwayFront,
        left: building.left,
        right: building.right,
    };
    const path: SiteArea = {
        back: walkwayFront,
        front,
        left: pathX - BUSINESS_PATH_WIDTH / 2,
        right: pathX + BUSINESS_PATH_WIDTH / 2,
    };

    return {
        asphalt: [
            access,
            // Deliveries stop between the store and the first row.
            {
                back: GROCERY_REAR_PARKING_FRONT,
                front: building.back,
                left,
                right: accessLeft,
            },
            {
                back: aisleFront,
                front: GROCERY_REAR_PARKING_FRONT,
                ...getRow(-1),
            },
            {
                back: aisleFront,
                front: GROCERY_REAR_PARKING_FRONT,
                left: accessLeft - TURNING_MARGIN,
                right: accessLeft,
            },
            { back: aisleBack, front: aisleFront, left, right: accessLeft },
            {
                back: GROCERY_REAR_PARKING_BACK,
                front: aisleBack,
                ...getRow(1),
            },
        ],
        covered: [
            building,
            walkway,
            sideWalkway,
            GROCERY_REAR_WALK,
            path,
            GROCERY_WASTE_YARD,
        ],
        entrances: [createThroat(access, walkwayFront)],
        path,
        sideWalkway,
        walkway,
        wasteEnclosure: GROCERY_WASTE_YARD,
    };
}
