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
    createAmbulanceStation,
    createCityHall,
    createSchool,
    createShop,
    createSportsField,
} from '#/scene/scenery/civicBuildingGeometry';
import { createFireStation } from '#/scene/scenery/fireStationGeometry';
import { createFireStationSite } from '#/scene/scenery/fireStationSiteGeometry';
import {
    createBirchTree,
    createCreek,
    createDriveway,
    createField,
    createFootpath,
    createHomeDriveway,
    createHouseYard,
    createPark,
    createParkingEntrance,
    createParkingLot,
    createMapleTree,
    createPineTree,
    createRoundTree,
    createShopForecourt,
    createShrub,
    createHedgeSegment,
    createStationApron,
    createStorageYard,
} from '#/scene/scenery/groundGeometry';
import {
    createFamilyRestaurant,
    createGroceryStore,
    createHardwareStore,
    createLocalShops,
    createPharmacy,
} from '#/scene/scenery/localBusinessGeometry';
import { LOCAL_BUSINESS_KINDS } from '#/scenery/localBusinessLayout';
import { createMedicalCenter } from '#/scene/scenery/medicalCenterGeometry';
import { createPoliceStation } from '#/scene/scenery/policeStationGeometry';
import {
    createBenchModel,
    createFlowerBed,
    createStreetLampModel,
} from '#/scene/scenery/streetFurniture';
import { createShoppingCenter } from '#/scene/scenery/shoppingCenterGeometry';
import { createParkingAsphaltModel } from '#/scene/scenery/parkingAsphaltGeometry';

const BUILDERS: Readonly<
    Record<SceneryKind, (variant: number) => BufferGeometry>
> = {
    'ambulance-station': createAmbulanceStation,
    bench: createBenchModel,
    'birch-tree': createBirchTree,
    bungalow: createBungalow,
    church: createChurch,
    'city-hall': createCityHall,
    cottage: createCottage,
    creek: createCreek,
    'department-store': createShoppingCenter,
    diner: createDiner,
    driveway: createDriveway,
    factory: createFactory,
    'family-house': createFamilyHouse,
    'family-restaurant': createFamilyRestaurant,
    field: createField,
    'fire-station': createFireStation,
    'fire-station-complex': createFireStationSite,
    'flower-bed': createFlowerBed,
    footpath: createFootpath,
    'gas-station': createGasStation,
    'grocery-store': createGroceryStore,
    'hardware-store': createHardwareStore,
    'home-driveway': createHomeDriveway,
    'house-yard': createHouseYard,
    'local-shops': createLocalShops,
    'maple-tree': createMapleTree,
    'medical-center': createMedicalCenter,
    park: createPark,
    'parking-entrance': createParkingEntrance,
    'parking-lot': createParkingLot,
    pharmacy: createPharmacy,
    'pine-tree': createPineTree,
    'police-station': createPoliceStation,
    'round-tree': createRoundTree,
    school: createSchool,
    shop: createShop,
    'shop-forecourt': createShopForecourt,
    'shop-row': createShopRow,
    shrub: createShrub,
    hedge: createHedgeSegment,
    'sports-field': createSportsField,
    'station-apron': createStationApron,
    'storage-tanks': createStorageTanks,
    'storage-yard': createStorageYard,
    'street-lamp': createStreetLampModel,
    supermarket: createSupermarket,
    'town-hall': createTownHall,
    warehouse: createWarehouse,
    'water-tower': createWaterTower,
};

/** Sizes of the variants of a kind that differ in more than their colours. */
const VARIANT_SCALES: Partial<Record<SceneryKind, readonly number[]>> = {
    'birch-tree': [1, 0.82, 1.14],
    'maple-tree': [1, 0.8, 1.14],
    'pine-tree': [1, 0.76, 1.22],
    'round-tree': [1, 0.78, 1.16],
};

/** Kinds whose variants have the same shape, so they share their shadows. */
const SAME_SHAPE_KINDS: ReadonlySet<SceneryKind> = new Set([
    'birch-tree',
    'bungalow',
    'cottage',
    'family-house',
    // The other two have a different yard or building in each variant.
    ...LOCAL_BUSINESS_KINDS.filter(
        (kind) => kind !== 'hardware-store' && kind !== 'family-restaurant',
    ),
    'maple-tree',
    'pine-tree',
    'round-tree',
    'shop',
    'shrub',
    'warehouse',
]);

/** Kinds that are too low to cast a visible shadow. */
const FLAT_KINDS: ReadonlySet<SceneryKind> = new Set([
    'creek',
    'driveway',
    'footpath',
    'home-driveway',
    'parking-entrance',
    'shop-forecourt',
    'station-apron',
]);

const models: Map<string, LodModel> = new Map();
const asphaltModels: Map<string, LodModel | null> = new Map();
const ASPHALT_KINDS: ReadonlySet<SceneryKind> = new Set([
    'department-store',
    'fire-station-complex',
    ...LOCAL_BUSINESS_KINDS,
    'medical-center',
    'parking-lot',
    'parking-entrance',
    'police-station',
    'shop-forecourt',
    'station-apron',
    'driveway',
]);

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

/** Returns the textured parking surface for an appearance, if it has one. */
export function getSceneryAsphaltModel(
    kind: SceneryKind,
    variant: number,
): LodModel | null {
    if (!ASPHALT_KINDS.has(kind)) return null;
    const key: string = `${kind}:${variant}`;
    if (!asphaltModels.has(key)) {
        asphaltModels.set(
            key,
            createParkingAsphaltModel(getSceneryModel(kind, variant)),
        );
    }
    return asphaltModels.get(key) ?? null;
}
