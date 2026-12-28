import type { RoadPoint } from '#/roads/model';
import {
    getFootprintPolygon,
    type MapFootprint,
    type MapPose,
} from '#/roadService/mapPose';

/**
 * Names the static objects that surround the roads.
 */
export type SceneryKind =
    | 'bungalow'
    | 'church'
    | 'cottage'
    | 'creek'
    | 'diner'
    | 'driveway'
    | 'factory'
    | 'family-house'
    | 'field'
    | 'gas-station'
    | 'house-yard'
    | 'park'
    | 'parking-lot'
    | 'pine-tree'
    | 'round-tree'
    | 'shop-row'
    | 'shrub'
    | 'storage-tanks'
    | 'storage-yard'
    | 'supermarket'
    | 'town-hall'
    | 'warehouse'
    | 'water-tower';

/**
 * Groups scenery by its role on the map.
 *
 * A building is an obstacle that construction has to respect. Ground is a flat
 * area that other objects can stand on. A plant can be removed freely.
 */
export type SceneryCategory = 'building' | 'ground' | 'plant';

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

/** Describes every kind of scenery. One scene unit is about 5.85 m. */
export const SCENERY_KINDS: Readonly<
    Record<SceneryKind, SceneryKindDescriptor>
> = Object.freeze({
    bungalow: describe('building', 2.3, 1.5, 4),
    church: describe('building', 1.6, 2.9, 1),
    cottage: describe('building', 1.6, 1.6, 4),
    creek: describe('ground', 8.5, 3.4, 3),
    diner: describe('building', 2.6, 1.6, 1),
    driveway: describe('ground', 1.1, 2, 1),
    factory: describe('building', 5.2, 3.2, 1),
    'family-house': describe('building', 2.2, 1.75, 4),
    field: describe('ground', 7, 6, 2),
    'gas-station': describe('building', 3.2, 2.8, 1),
    'house-yard': describe('ground', 4.4, 4.8, 4),
    park: describe('ground', 6, 6, 1),
    'parking-lot': describe('ground', 5, 3.4, 2),
    'pine-tree': describe('plant', 0.8, 0.8, 3),
    'round-tree': describe('plant', 0.9, 0.9, 3),
    'shop-row': describe('building', 4.5, 1.9, 2),
    shrub: describe('plant', 0.5, 0.4, 2),
    'storage-tanks': describe('building', 2.4, 1.4, 1),
    'storage-yard': describe('ground', 4.4, 3.2, 1),
    supermarket: describe('building', 4.8, 2.8, 1),
    'town-hall': describe('building', 3.4, 2, 1),
    warehouse: describe('building', 4.4, 2.8, 2),
    'water-tower': describe('building', 1.2, 1.2, 1),
});

/**
 * Returns the bounds of an object as a rectangle on the map.
 *
 * Together with the category, this is what a construction rule needs to test
 * whether a new road or depot would cover a building.
 */
export function getSceneryPolygon(object: SceneryObject): readonly RoadPoint[] {
    return getFootprintPolygon(object, SCENERY_KINDS[object.kind].footprint);
}

/**
 * Returns whether an object is a building.
 */
export function isBuilding({ kind }: SceneryObject): boolean {
    return SCENERY_KINDS[kind].category === 'building';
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
