import type { RoadPoint } from '#/roads/model';
import {
    getFootprintPolygon,
    type MapFootprint,
    type MapPose,
} from '#/roadService/mapPose';
import { FARM_SUPPLY_SITE } from '#/scenery/farmSupplyLayout';
import {
    FIRE_REAR_DEPTH,
    FIRE_SITE_DEPTH,
    FIRE_SITE_WIDTH,
} from '#/scenery/fireStationLayout';
import {
    BUSINESS_SITES,
    type LocalBusinessKind,
} from '#/scenery/localBusinessLayout';
import {
    SHOPPING_CENTER_DEPTH,
    SHOPPING_CENTER_WIDTH,
} from '#/scenery/shoppingCenterLayout';

/**
 * Names the static objects that surround the roads.
 */
export type SceneryKind =
    | 'ambulance-station'
    | 'bench'
    | 'birch-tree'
    | 'bungalow'
    | 'church'
    | 'city-hall'
    | 'cottage'
    | 'creek'
    | 'department-store'
    | 'diner'
    | 'driveway'
    | 'factory'
    | 'family-house'
    | 'family-restaurant'
    | 'field'
    | 'fire-station'
    | 'fire-station-complex'
    | 'flower-bed'
    | 'footpath'
    | 'gas-station'
    | 'grocery-store'
    | 'hardware-store'
    | 'hedge'
    | 'home-driveway'
    | 'house-yard'
    | 'local-shops'
    | 'maple-tree'
    | 'medical-center'
    | 'park'
    | 'parking-entrance'
    | 'parking-lot'
    | 'pharmacy'
    | 'pine-tree'
    | 'police-station'
    | 'round-tree'
    | 'school'
    | 'shop'
    | 'shop-forecourt'
    | 'shop-row'
    | 'shrub'
    | 'sports-field'
    | 'station-apron'
    | 'storage-tanks'
    | 'storage-yard'
    | 'street-lamp'
    | 'supermarket'
    | 'town-hall'
    | 'warehouse'
    | 'water-tower';

/**
 * Groups scenery by its role on the map.
 *
 * A building is an obstacle that construction has to respect. Ground is a flat
 * area that other objects can stand on. Plants and the furniture of streets and
 * gardens give way to roads.
 */
export type SceneryCategory = 'building' | 'furniture' | 'ground' | 'plant';

/**
 * Describes the properties that all objects of one kind share.
 */
export interface SceneryKindDescriptor {
    readonly category: SceneryCategory;
    /** Bounds of the complete object, seen from above. */
    readonly footprint: MapFootprint;
    /** Number of appearances with the same shape and different colours. */
    readonly variantCount: number;
}

/**
 * Describes one static object on the map.
 *
 * It stores no road identifiers, so road edits never change it.
 */
export interface SceneryObject extends MapPose {
    readonly id: string;
    readonly kind: SceneryKind;
    /** Selects the appearance, from zero to the number of variants. */
    readonly variant: number;
}

/** Length of the piece of hedge that stands on the map as one object. */
export const HEDGE_SEGMENT_LENGTH: number = 0.5;

/** Describes every kind of scenery. One scene unit is about 5.85 m. */
export const SCENERY_KINDS: Readonly<
    Record<SceneryKind, SceneryKindDescriptor>
> = Object.freeze({
    'ambulance-station': describe('building', 3.4, 3.6, 1),
    bench: describe('furniture', 0.48, 0.36, 1),
    'birch-tree': describe('plant', 0.7, 0.7, 3),
    bungalow: describe('building', 2.3, 1.5, 4),
    church: describe('building', 1.6, 2.9, 1),
    'city-hall': describe('building', 8, 6, 1),
    cottage: describe('building', 1.6, 1.6, 4),
    creek: describe('ground', 8.5, 3.4, 3),
    'department-store': describe(
        'building',
        SHOPPING_CENTER_WIDTH,
        SHOPPING_CENTER_DEPTH,
        1,
    ),
    diner: describe('building', 2.6, 1.6, 1),
    driveway: describe('ground', 1.1, 2, 1),
    factory: describe('building', 5.2, 3.2, 1),
    'family-house': describe('building', 2.2, 1.75, 4),
    field: describe('ground', 7, 6, 2),
    'family-restaurant': describeBusiness('family-restaurant'),
    'fire-station': describe('building', 5.6, 3.8, 1),
    'fire-station-complex': {
        ...describe(
            'building',
            FIRE_SITE_WIDTH,
            FIRE_SITE_DEPTH + FIRE_REAR_DEPTH,
            1,
        ),
        footprint: Object.freeze({
            width: FIRE_SITE_WIDTH,
            depth: FIRE_SITE_DEPTH + FIRE_REAR_DEPTH,
            centerZ: FIRE_REAR_DEPTH / 2,
        }),
    },
    'flower-bed': describe('furniture', 0.9, 0.9, 1),
    footpath: describe('ground', 0.6, 1.8, 1),
    'gas-station': describe('building', 3.2, 2.8, 1),
    'grocery-store': describeBusiness('grocery-store'),
    'hardware-store': describeBusiness('hardware-store'),
    hedge: describe('plant', HEDGE_SEGMENT_LENGTH, 0.2, 2),
    'home-driveway': describe('ground', 2.3, 1.75, 2),
    'house-yard': describe('ground', 4.4, 4.8, 4),
    'local-shops': describeBusiness('local-shops'),
    'maple-tree': describe('plant', 0.9, 0.9, 3),
    'medical-center': describe('building', 8, 6, 1),
    park: describe('ground', 6, 6, 1),
    'parking-entrance': describe('ground', 1.6, 2.5, 1),
    'parking-lot': describe('ground', 5, 3.4, 3),
    pharmacy: describeBusiness('pharmacy'),
    'pine-tree': describe('plant', 0.8, 0.8, 3),
    'police-station': describe('building', 7, 8, 1),
    'round-tree': describe('plant', 0.9, 0.9, 3),
    school: describe('building', 14, 12, 1),
    shop: describe('building', 2.4, 2.2, 4),
    'shop-forecourt': describe('ground', 2.4, 2.1, 1),
    'shop-row': describe('building', 4.5, 1.9, 2),
    shrub: describe('plant', 0.5, 0.4, 2),
    'sports-field': describe('ground', 5, 8, 1),
    'station-apron': describe('ground', 3.4, 1.8, 3),
    'storage-tanks': describe('building', 2.4, 1.4, 1),
    'storage-yard': describe('ground', 4.4, 3.2, 1),
    'street-lamp': describe('furniture', 0.34, 0.2, 2),
    supermarket: describe('building', 4.8, 2.8, 1),
    'town-hall': describe('building', 3.4, 2, 1),
    warehouse: describe('building', 4.4, 2.8, 2),
    'water-tower': describe('building', 1.2, 1.2, 1),
});

/** Kinds that connect a building with a road, so they touch its pavement. */
const ROAD_ACCESS_KINDS: ReadonlySet<SceneryKind> = new Set([
    'driveway',
    'footpath',
    'home-driveway',
    'parking-entrance',
    'shop-forecourt',
    'station-apron',
]);

/**
 * Returns the bounds of an object as a rectangle on the map.
 *
 * Together with the category, this is what a construction rule needs to test
 * whether a new road or depot would cover a building.
 */
export function getSceneryPolygon(object: SceneryObject): readonly RoadPoint[] {
    return getFootprintPolygon(object, getSceneryFootprint(object));
}

/** Returns the footprint of an appearance without changing other variants. */
export function getSceneryFootprint({
    kind,
    variant,
}: Pick<SceneryObject, 'kind' | 'variant'>): MapFootprint {
    return kind === 'hardware-store' && variant === 1
        ? {
              width: FARM_SUPPLY_SITE.width,
              depth: FARM_SUPPLY_SITE.depth,
              centerZ: FARM_SUPPLY_SITE.centerZ,
          }
        : SCENERY_KINDS[kind].footprint;
}

/**
 * Returns whether an object connects a building with a road.
 *
 * Its front lies at the road.
 */
export function isRoadAccess({ kind }: Pick<SceneryObject, 'kind'>): boolean {
    return ROAD_ACCESS_KINDS.has(kind);
}

/**
 * Returns whether an object is a building.
 */
export function isBuilding({ kind }: SceneryObject): boolean {
    return SCENERY_KINDS[kind].category === 'building';
}

/** A business has two appearances with other colours and names. */
function describeBusiness(kind: LocalBusinessKind): SceneryKindDescriptor {
    const { centerZ, depth, width } = BUSINESS_SITES[kind];

    const descriptor = describe('building', width, depth, 2);
    return centerZ === undefined
        ? descriptor
        : {
              ...descriptor,
              footprint: Object.freeze({ width, depth, centerZ }),
          };
}

function describe(
    category: SceneryCategory,
    width: number,
    depth: number,
    variantCount: number,
): SceneryKindDescriptor {
    return Object.freeze({
        category,
        footprint: Object.freeze({ depth, width }),
        variantCount,
    });
}
