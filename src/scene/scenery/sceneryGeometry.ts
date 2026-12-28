import type { BufferGeometry } from 'three';
import type { SceneryKind } from '#/scenery/scenery';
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

const geometries: Map<string, BufferGeometry> = new Map();

/**
 * Returns the shared model of a scenery kind in one of its appearances.
 *
 * The geometry belongs to `miniatureMaterial`. Do not dispose or change it.
 */
export function getSceneryGeometry(
    kind: SceneryKind,
    variant: number,
): BufferGeometry {
    const key: string = `${kind}:${variant}`;
    let geometry: BufferGeometry | undefined = geometries.get(key);
    if (geometry === undefined) {
        geometry = BUILDERS[kind](variant);
        geometries.set(key, geometry);
    }

    return geometry;
}
