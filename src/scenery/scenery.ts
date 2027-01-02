import type { RoadPoint } from '#/roads/model';
import {
    getFootprintPolygon,
    type MapFootprint,
    type MapPose,
} from '#/roadService/mapPose';
import {
    DETACHED_HOUSE_DEPTH,
    DETACHED_HOUSE_VARIANT_COUNT,
    DETACHED_HOUSE_WIDTH,
} from '#/scenery/detachedHouseLayout';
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
    | 'birch-tree'
    | 'department-store'
    | 'driveway'
    | 'detached-house'
    | 'family-restaurant'
    | 'fire-station-complex'
    | 'footpath'
    | 'grocery-store'
    | 'hardware-store'
    | 'hedge'
    | 'local-shops'
    | 'maple-tree'
    | 'medical-center'
    | 'pharmacy'
    | 'pine-tree'
    | 'police-station'
    | 'round-tree'
    | 'shrub'
    | 'station-apron'
    | 'street-lamp';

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
    'birch-tree': describe('plant', 0.7, 0.7, 3),
    'department-store': describe(
        'building',
        SHOPPING_CENTER_WIDTH,
        SHOPPING_CENTER_DEPTH,
        1,
    ),
    driveway: describe('ground', 1.1, 2, 3),
    'detached-house': describe(
        'building',
        DETACHED_HOUSE_WIDTH,
        DETACHED_HOUSE_DEPTH,
        DETACHED_HOUSE_VARIANT_COUNT,
    ),
    'family-restaurant': describeBusiness('family-restaurant'),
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
    footpath: describe('ground', 0.6, 1.8, 2),
    'grocery-store': describeBusiness('grocery-store'),
    'hardware-store': describeBusiness('hardware-store'),
    hedge: describe('plant', HEDGE_SEGMENT_LENGTH, 0.2, 2),
    'local-shops': describeBusiness('local-shops'),
    'maple-tree': describe('plant', 0.9, 0.9, 3),
    'medical-center': describe('building', 8, 6, 1),
    pharmacy: describeBusiness('pharmacy'),
    'pine-tree': describe('plant', 0.8, 0.8, 3),
    'police-station': describe('building', 7, 8, 1),
    'round-tree': describe('plant', 0.9, 0.9, 3),
    shrub: describe('plant', 0.5, 0.4, 2),
    'station-apron': describe('ground', 3.4, 1.8, 3),
    'street-lamp': describe('furniture', 0.34, 0.2, 2),
});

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
