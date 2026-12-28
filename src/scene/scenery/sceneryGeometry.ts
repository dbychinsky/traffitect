import type { BufferGeometry } from 'three';
import type { SceneryKind } from '#/scenery/scenery';
import { createLodModel, type LodModel } from '#/scene/lod/lodModel';
import {
    createBungalow,
    createChurch,
    createCottage,
    createDiner,
    createFactory,
    createFamilyHouse,
    createGasStation,
    createShopRow,
    createStorageTanks,
    createSupermarket,
    createTownHall,
    createWarehouse,
    createWaterTower,
} from '#/scene/scenery/buildingGeometry';
import {
    createCreek,
    createDriveway,
    createField,
    createHouseYard,
    createPark,
    createParkingLot,
    createPineTree,
    createRoundTree,
    createShrub,
    createStorageYard,
} from '#/scene/scenery/groundGeometry';

const BUILDERS: Readonly<
    Record<SceneryKind, (variant: number) => BufferGeometry>
> = {
    bungalow: createBungalow,
    church: createChurch,
    cottage: createCottage,
    creek: createCreek,
    diner: createDiner,
    driveway: createDriveway,
    factory: createFactory,
    'family-house': createFamilyHouse,
    field: createField,
    'gas-station': createGasStation,
    'house-yard': createHouseYard,
    park: createPark,
    'parking-lot': createParkingLot,
    'pine-tree': createPineTree,
    'round-tree': createRoundTree,
    'shop-row': createShopRow,
    shrub: createShrub,
    'storage-tanks': createStorageTanks,
    'storage-yard': createStorageYard,
    supermarket: createSupermarket,
    'town-hall': createTownHall,
    warehouse: createWarehouse,
    'water-tower': createWaterTower,
};

/** Sizes of the variants of a kind that differ in more than their colours. */
const VARIANT_SCALES: Partial<Record<SceneryKind, readonly number[]>> = {
    'pine-tree': [1, 0.76, 1.22],
    'round-tree': [1, 0.78, 1.16],
};

/** Kinds whose variants have the same shape, so they share their shadows. */
const SAME_SHAPE_KINDS: ReadonlySet<SceneryKind> = new Set([
    'bungalow',
    'cottage',
    'family-house',
    'pine-tree',
    'round-tree',
    'shrub',
    'warehouse',
]);

/** Kinds that are too low to cast a visible shadow. */
const FLAT_KINDS: ReadonlySet<SceneryKind> = new Set(['creek', 'driveway']);

const models: Map<string, LodModel> = new Map();

/**
 * Returns the shared model of a scenery kind in one of its appearances.
 *
 * Place it with the scale from `getSceneryScale`. The geometries belong to
 * `miniatureMaterial`. Do not dispose or change them.
 */
export function getSceneryModel(kind: SceneryKind, variant: number): LodModel {
    const key: string = `${kind}:${variant}`;
    let model: LodModel | undefined = models.get(key);
    if (model === undefined) {
        model = createLodModel(key, () => BUILDERS[kind](variant), {
            castsShadow: !FLAT_KINDS.has(kind),
            shadowKey: SAME_SHAPE_KINDS.has(kind) ? kind : key,
        });
        models.set(key, model);
    }

    return model;
}

/** Returns the size of a variant relative to its model. */
export function getSceneryScale(kind: SceneryKind, variant: number): number {
    return VARIANT_SCALES[kind]?.[variant] ?? 1;
}
