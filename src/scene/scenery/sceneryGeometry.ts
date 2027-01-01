import type { BufferGeometry } from 'three';
import type { SceneryKind } from '#/scenery/scenery';
import { createLodModel, type LodModel } from '#/scene/lod/lodModel';
import { createFireStationSite } from '#/scene/scenery/fireStationSiteGeometry';
import {
    createDriveway,
    createFootpath,
    createStationApron,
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
import {
    createBirchTree,
    createHedgeSegment,
    createMapleTree,
    createPineTree,
    createRoundTree,
    createShrub,
} from '#/scene/scenery/plantGeometry';
import { createPoliceStation } from '#/scene/scenery/policeStationGeometry';
import { createStreetLampModel } from '#/scene/scenery/streetFurniture';
import { createShoppingCenter } from '#/scene/scenery/shoppingCenterGeometry';
import { createParkingAsphaltModel } from '#/scene/scenery/parkingAsphaltGeometry';

const BUILDERS: Readonly<
    Record<SceneryKind, (variant: number) => BufferGeometry>
> = {
    'birch-tree': createBirchTree,
    'department-store': createShoppingCenter,
    driveway: createDriveway,
    'family-restaurant': createFamilyRestaurant,
    'fire-station-complex': createFireStationSite,
    footpath: createFootpath,
    'grocery-store': createGroceryStore,
    'hardware-store': createHardwareStore,
    'local-shops': createLocalShops,
    'maple-tree': createMapleTree,
    'medical-center': createMedicalCenter,
    pharmacy: createPharmacy,
    'pine-tree': createPineTree,
    'police-station': createPoliceStation,
    'round-tree': createRoundTree,
    shrub: createShrub,
    hedge: createHedgeSegment,
    'station-apron': createStationApron,
    'street-lamp': createStreetLampModel,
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
    // The other two have a different yard or building in each variant.
    ...LOCAL_BUSINESS_KINDS.filter(
        (kind) => kind !== 'hardware-store' && kind !== 'family-restaurant',
    ),
    'maple-tree',
    'pine-tree',
    'round-tree',
    'shrub',
]);

/** Kinds that are too low to cast a visible shadow. */
const FLAT_KINDS: ReadonlySet<SceneryKind> = new Set([
    'driveway',
    'footpath',
    'station-apron',
]);

const models: Map<string, LodModel> = new Map();
const asphaltModels: Map<string, LodModel | null> = new Map();
const ASPHALT_KINDS: ReadonlySet<SceneryKind> = new Set([
    'department-store',
    'fire-station-complex',
    ...LOCAL_BUSINESS_KINDS,
    'medical-center',
    'police-station',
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
