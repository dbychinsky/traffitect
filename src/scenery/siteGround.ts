import {
    DETACHED_HOUSE_VARIANT_COUNT,
    getDetachedHouseGround,
} from '#/scenery/detachedHouseLayout';
import {
    FARM_SUPPLY_SITE,
    FARM_YARD_BACK,
    FARM_YARD_RIGHT,
} from '#/scenery/farmSupplyLayout';
import {
    FIRE_REAR_DEPTH,
    FIRE_SITE_DEPTH,
    FIRE_STATION_BUILDING,
    FIRE_YARD_BOUNDS,
    FIRE_YARD_DRIVEWAY_WIDTH,
    FIRE_YARD_DRIVEWAY_X,
    FIRE_YARD_ISLAND_DEPTH,
    FIRE_YARD_ISLAND_WIDTH,
    FIRE_YARD_SPACE_DEPTH,
    FIRE_YARD_SPACE_WIDTH,
    FIRE_YARD_STREET_SPACES_X,
} from '#/scenery/fireStationLayout';
import {
    BUSINESS_AISLE_HALF_WIDTH,
    BUSINESS_SITES,
    type BusinessSite,
} from '#/scenery/localBusinessLayout';
import {
    BUSINESS_PATH_WIDTH,
    getBusinessGround,
    getGroceryGround,
    getPharmacyGround,
    TIMBER_YARD,
    type BusinessGround,
} from '#/scenery/localBusinessGround';
import {
    getSceneryFootprint,
    type SceneryKind,
    type SceneryObject,
} from '#/scenery/scenery';
import {
    createEntrance,
    createThroat,
    shiftArea,
    type SiteArea,
    type SiteGround,
    type SitePlanting,
} from '#/scenery/siteArea';
import {
    getBusinessPlanting,
    getGroceryPlanting,
    getPharmacyPlanting,
    getPlantedAreas,
    getShoppingCenterPlanting,
} from '#/scenery/sitePlanting';
import { toMapPoint } from '#/roadService/mapPose';
import type { RoadPoint } from '#/roads/model';
import { POLICE_STATION_PARKING_Z } from '#/scenery/policeStationLayout';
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
 * The land of each larger site: where its asphalt lies, and what else covers
 * the ground. The models draw the same areas, and the greenery of the town
 * grows on the rest. A new kind of site only needs an entry here.
 */

/** Paved ground between the sidewalk and the canopy of the medical center. */
export const MEDICAL_CENTER_FORECOURT: SiteArea = Object.freeze({
    back: -2.63,
    front: -2.98,
    left: -2.3,
    right: -0.45,
});

/** Walk from the street to the police station, from the middle of its parking. */
export const POLICE_STATION_PATH: SiteArea = Object.freeze({
    back: -1.65,
    front: -2.8,
    left: -2.28,
    right: -1.72,
});

export const FARM_SUPPLY_GROUND: SiteGround = createFarmSupplyGround();
export const FIRE_STATION_GROUND: SiteGround = createFireStationGround();
export const MEDICAL_CENTER_GROUND: SiteGround = createMedicalCenterGround();
export const POLICE_STATION_GROUND: SiteGround = createPoliceStationGround();
export const SHOPPING_CENTER_GROUND: SiteGround = createShoppingCenterGround();

/** Width of the asphalt of each station apron, which is a driveway. */
export const STATION_APRON_WIDTHS: readonly number[] = [3.3, 1.5, 1.25];

const GROUNDS: Partial<Record<SceneryKind, readonly SiteGround[]>> = {
    'department-store': [SHOPPING_CENTER_GROUND],
    'detached-house': Array.from(
        { length: DETACHED_HOUSE_VARIANT_COUNT },
        (_, variant) => getDetachedHouseGround(variant),
    ),
    'family-restaurant': [
        createPlantedGround(
            { ...BUSINESS_SITES['family-restaurant'], isDeadEnd: true },
            true,
        ),
        createPlantedGround(BUSINESS_SITES['family-restaurant']),
    ],
    'fire-station-complex': [FIRE_STATION_GROUND],
    'grocery-store': [createGroceryStoreGround()],
    'hardware-store': [createHardwareStoreGround(), FARM_SUPPLY_GROUND],
    'local-shops': [createPlantedGround(BUSINESS_SITES['local-shops'])],
    'medical-center': [MEDICAL_CENTER_GROUND],
    pharmacy: [
        {
            ...getPharmacyGround(BUSINESS_SITES.pharmacy),
            planting: getPharmacyPlanting(),
        },
    ],
    'police-station': [POLICE_STATION_GROUND],
    // Lawns begin at the asphalt, which can be narrower than the footprint.
    'station-apron': STATION_APRON_WIDTHS.map((width) => ({
        asphalt: [
            { back: 0.9, front: -0.9, left: -width / 2, right: width / 2 },
        ],
        covered: [],
        entrances: [],
    })),
};

/** Returns the ground of a described site with its own planting. */
export function getSiteGround(
    kind: SceneryKind,
    variant: number,
): SiteGround & { readonly planting: SitePlanting } {
    const grounds: readonly SiteGround[] | undefined = GROUNDS[kind];
    if (grounds === undefined) throw new Error(`No ground for ${kind}.`);
    const ground: SiteGround = grounds[variant % grounds.length];

    return {
        ...ground,
        planting: ground.planting ?? {
            beds: [],
            hedges: [],
            shrubs: [],
            trees: [],
        },
    };
}

/**
 * Lists the areas of an object on which nothing can grow. An object without a
 * described site covers its complete footprint.
 */
export function getUsedAreas(
    object: Pick<SceneryObject, 'kind' | 'variant'>,
): readonly SiteArea[] {
    const grounds: readonly SiteGround[] | undefined = GROUNDS[object.kind];
    if (grounds !== undefined) {
        const { asphalt, covered, planting } =
            grounds[object.variant % grounds.length];

        return [
            ...asphalt,
            ...covered,
            ...(planting === undefined ? [] : getPlantedAreas(planting)),
        ];
    }
    const { centerZ = 0, depth, width } = getSceneryFootprint(object);

    return [
        {
            back: centerZ + depth / 2,
            front: centerZ - depth / 2,
            left: -width / 2,
            right: width / 2,
        },
    ];
}

/** Returns the same areas as map rectangles around an object. */
export function getUsedPolygons(
    object: SceneryObject,
): readonly (readonly RoadPoint[])[] {
    return getUsedAreas(object).map(({ back, front, left, right }) => [
        toMapPoint(object, left, front),
        toMapPoint(object, right, front),
        toMapPoint(object, right, back),
        toMapPoint(object, left, back),
    ]);
}

function createPlantedGround(
    site: BusinessSite,
    isDiner: boolean = false,
): SiteGround {
    const ground: BusinessGround = getBusinessGround(site, isDiner);

    return { ...ground, planting: getBusinessPlanting(site, ground) };
}

function createGroceryStoreGround(): SiteGround {
    const site: BusinessSite = BUSINESS_SITES['grocery-store'];
    const ground: BusinessGround = getGroceryGround(site);

    return {
        ...ground,
        planting: getGroceryPlanting(ground, site.centerZ ?? 0, site.depth),
    };
}

function createHardwareStoreGround(): SiteGround {
    const ground: SiteGround = createPlantedGround(
        BUSINESS_SITES['hardware-store'],
    );

    return { ...ground, covered: [...ground.covered, TIMBER_YARD] };
}

function createFarmSupplyGround(): SiteGround {
    const { aisleX, building, pathX } = FARM_SUPPLY_SITE;
    const left: number = -3.3;
    const siteFront: number = -2.8;
    // The curb along the street stays on the site.
    const front: number = siteFront + 0.03;
    const lotBack: number = 0.1;
    const lot: SiteArea = { back: lotBack, front, left, right: 3.3 };
    const yard: SiteArea = {
        back: FARM_YARD_BACK,
        front: building.back,
        left,
        right: FARM_YARD_RIGHT,
    };
    const halfPath: number = BUSINESS_PATH_WIDTH / 2;

    return {
        asphalt: [
            lot,
            // The footpath from the street ends at the front of the site.
            {
                back: front,
                front: siteFront,
                left: pathX - halfPath,
                right: pathX + halfPath,
            },
            // Beside the store, on the way to the yard and under the machines.
            {
                back: building.back,
                front: lotBack,
                left,
                right: building.left,
            },
            {
                back: building.back,
                front: lotBack,
                left: building.right,
                right: FARM_YARD_RIGHT,
            },
            yard,
        ],
        covered: [building],
        entrances: [
            createEntrance(
                {
                    ...lot,
                    left: aisleX - BUSINESS_AISLE_HALF_WIDTH,
                    right: aisleX + BUSINESS_AISLE_HALF_WIDTH,
                },
                'front',
            ),
            createEntrance(
                { ...lot, left: pathX - halfPath, right: pathX + halfPath },
                'front',
            ),
            // A fence closes the yard.
            createEntrance(yard, 'back'),
        ],
    };
}

function createFireStationGround(): SiteGround {
    const { back, front, left, right } = FIRE_YARD_BOUNDS;
    const rowBack: number = front + FIRE_YARD_SPACE_DEPTH;
    const islandBack: number = front + FIRE_YARD_ISLAND_DEPTH;
    const rowLeft: number = left + FIRE_YARD_ISLAND_WIDTH;
    const driveway: SiteArea = {
        back: rowBack,
        front: -FIRE_SITE_DEPTH / 2,
        left: FIRE_YARD_DRIVEWAY_X - FIRE_YARD_DRIVEWAY_WIDTH / 2,
        right: FIRE_YARD_DRIVEWAY_X + FIRE_YARD_DRIVEWAY_WIDTH / 2,
    };

    return {
        asphalt: [
            driveway,
            {
                back: rowBack,
                front,
                left: rowLeft,
                right:
                    rowLeft +
                    FIRE_YARD_STREET_SPACES_X.length * FIRE_YARD_SPACE_WIDTH,
            },
            { back: islandBack, front: rowBack, left: rowLeft, right },
            { back, front: islandBack, left, right },
            // The yard with the helipad behind the garage.
            {
                back: FIRE_SITE_DEPTH / 2 + FIRE_REAR_DEPTH - 0.92,
                front: back,
                left,
                right,
            },
        ],
        covered: [FIRE_STATION_BUILDING],
        entrances: [createThroat(driveway, front)],
    };
}

function createMedicalCenterGround(): SiteGround {
    const front: number = -2.98;
    const laneFront: number = -2.63;
    const laneBack: number = -1.34;
    const back: number = 2.92;
    const right: number = 3.94;
    const wayIn: SiteArea = {
        back: laneFront,
        front,
        left: 1.6,
        right: 3.1,
    };
    const wayOut: SiteArea = {
        back: laneFront,
        front,
        left: -3.77,
        right: -2.5,
    };

    return {
        asphalt: [
            wayIn,
            wayOut,
            // Ambulances pass under the canopy.
            { back: laneBack, front: laneFront, left: -3.77, right },
            { back, front: laneBack, left: 0.66, right },
        ],
        covered: [
            MEDICAL_CENTER_FORECOURT,
            // The building with its walkway and the paved park beside it.
            { back: 2.94, front: laneBack, left: -3.94, right: 0.66 },
        ],
        entrances: [
            createThroat(wayIn, laneFront),
            createThroat(wayOut, laneFront),
        ],
    };
}

function createPoliceStationGround(): SiteGround {
    const front: number = -2.8;
    const rowFront: number = -1.74;
    const wing: number = 2.8;
    const aisle: SiteArea = { back: wing, front, left: 1.275, right: 2.525 };
    // The model puts the middle of the parking at its origin.
    const shift = (area: SiteArea): SiteArea =>
        shiftArea(area, POLICE_STATION_PARKING_Z);

    return {
        asphalt: [
            aisle,
            { back: wing, front: rowFront, left: 0.26, right: aisle.left },
            { back: wing, front: rowFront, left: aisle.right, right: 3.47 },
        ].map(shift),
        covered: [
            { back: 5.12, front: wing, left: -3.16, right: 3.4 },
            { back: wing, front: -1.65, left: -3.16, right: 0.26 },
            POLICE_STATION_PATH,
            // The brick sign and the flagpole stay visible from the street.
            { back: -2.3, front: -2.75, left: -1.7, right: -0.86 },
            { back: -2.1, front: -2.75, left: 0.4, right: 0.7 },
        ].map(shift),
        entrances: [createThroat(aisle, rowFront)].map(shift),
    };
}

function createShoppingCenterGround(): SiteGround {
    const edgeX: number = SHOPPING_CENTER_WIDTH / 2 - 0.02;
    const front: number = -SHOPPING_CENTER_DEPTH / 2 + 0.02;
    const aisleFront: number = SHOPPING_CENTER_AISLE_Z - 0.625;
    const aisleBack: number = SHOPPING_CENTER_AISLE_Z + 0.625;
    const parkingFront: number = aisleFront - SHOPPING_CENTER_SPACE_DEPTH;
    /** The last space ends here; its line lies on the asphalt. */
    const rowEdge: number =
        SHOPPING_CENTER_WALKWAY_HALF_WIDTH +
        6 * SHOPPING_CENTER_SPACE_WIDTH +
        0.03;
    const promenadeRight: number = SHOPPING_CENTER_BUILDING.left + 0.05;
    const right: number = edgeX - 0.02;
    const aisle: SiteArea = {
        back: aisleBack,
        front: aisleFront,
        left: -right,
        right,
    };
    const promenade: SiteArea = {
        back: aisleFront,
        front: SHOPPING_CENTER_BUILDING.front,
        left: -edgeX,
        right: promenadeRight,
    };

    return {
        asphalt: [
            aisle,
            {
                back: aisleFront,
                front: parkingFront,
                left: promenadeRight,
                right,
            },
            {
                back: aisleBack + SHOPPING_CENTER_SPACE_DEPTH + 0.02,
                front: aisleBack,
                left: -rowEdge,
                right: rowEdge,
            },
        ],
        planting: getShoppingCenterPlanting(),
        covered: [
            promenade,
            // The plaza with its composed planting before the shops.
            {
                back: SHOPPING_CENTER_BUILDING.front + 0.1,
                front,
                left: -edgeX,
                right: edgeX,
            },
            SHOPPING_CENTER_BUILDING,
            // The walkway behind the building.
            {
                back: parkingFront,
                front: SHOPPING_CENTER_BUILDING.back,
                left: promenadeRight,
                right: edgeX,
            },
        ],
        entrances: [createEntrance(aisle, 'left')],
    };
}
