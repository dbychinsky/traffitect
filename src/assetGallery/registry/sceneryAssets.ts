import type {
    Asset,
    AssetSubcategoryId,
} from '#/assetGallery/registry/assetTypes';
import { getDepotModel } from '#/scene/roadService/depotModelGeometry';
import {
    getSceneryFlagMount,
    getSceneryFlagpole,
} from '#/scene/scenery/sceneryFlag';
import {
    getSceneryModel,
    getSceneryAsphaltModel,
    getSceneryScale,
} from '#/scene/scenery/sceneryGeometry';
import {
    SCENERY_KINDS,
    type SceneryCategory,
    type SceneryKind,
} from '#/scenery/scenery';

/** Optional display names and gallery categories for existing scenery kinds. */
const SCENERY: Readonly<
    Partial<Record<SceneryKind, readonly [name: string, AssetSubcategoryId]>>
> = {
    'ambulance-station': ['Ambulance station', 'buildings-services'],
    bench: ['Bench', 'buildings-grounds'],
    'birch-tree': ['Birch', 'nature-trees'],
    bungalow: ['Bungalow', 'buildings-residential'],
    church: ['Church', 'buildings-services'],
    'city-hall': ['City hall', 'buildings-services'],
    cottage: ['Cottage', 'buildings-residential'],
    creek: ['Creek', 'nature-vegetation'],
    'department-store': ['Shopping center', 'buildings-commercial'],
    diner: ['Diner', 'buildings-commercial'],
    driveway: ['Driveway', 'buildings-grounds'],
    factory: ['Factory', 'buildings-industrial'],
    'family-house': ['Family house', 'buildings-residential'],
    'family-restaurant': ['Family restaurant', 'buildings-commercial'],
    field: ['Field', 'nature-vegetation'],
    'fire-station': ['Small fire station', 'buildings-services'],
    'fire-station-complex': ['Fire station', 'buildings-services'],
    'flower-bed': ['Flower bed', 'nature-vegetation'],
    footpath: ['Footpath', 'buildings-grounds'],
    'gas-station': ['Gas station', 'buildings-commercial'],
    'grocery-store': ['Grocery store', 'buildings-commercial'],
    'hardware-store': ['Hardware store', 'buildings-commercial'],
    'home-driveway': ['Home driveway', 'buildings-grounds'],
    'house-yard': ['House yard', 'buildings-grounds'],
    'local-shops': ['Local shops', 'buildings-commercial'],
    'maple-tree': ['Maple', 'nature-trees'],
    'medical-center': ['Medical center', 'buildings-services'],
    park: ['Park', 'nature-vegetation'],
    'parking-entrance': ['Parking entrance', 'buildings-grounds'],
    'parking-lot': ['Parking lot', 'buildings-grounds'],
    pharmacy: ['Pharmacy', 'buildings-commercial'],
    'pine-tree': ['Pine tree', 'nature-trees'],
    'police-station': ['Police station', 'buildings-services'],
    'round-tree': ['Round tree', 'nature-trees'],
    school: ['School', 'buildings-services'],
    shop: ['Shop', 'buildings-commercial'],
    'shop-forecourt': ['Shop forecourt', 'buildings-grounds'],
    'shop-row': ['Shop row', 'buildings-commercial'],
    shrub: ['Shrub', 'nature-bushes'],
    hedge: ['Hedge', 'nature-bushes'],
    'sports-field': ['Sports field', 'buildings-grounds'],
    'station-apron': ['Station apron', 'buildings-grounds'],
    'storage-tanks': ['Storage tanks', 'buildings-industrial'],
    'storage-yard': ['Storage yard', 'buildings-grounds'],
    'street-lamp': ['Street lamp', 'buildings-grounds'],
    supermarket: ['Supermarket', 'buildings-commercial'],
    'town-hall': ['Town hall', 'buildings-services'],
    warehouse: ['Warehouse', 'buildings-industrial'],
    'water-tower': ['Water tower', 'buildings-industrial'],
};

/** First camera directions of buildings whose front would face away. */
const VIEW_DIRECTIONS: Readonly<
    Partial<Record<SceneryKind, Asset['viewDirection']>>
> = {
    'department-store': [0.6, 0.65, -1],
    'family-restaurant': [-0.6, 0.65, -1],
    'grocery-store': [0.6, 0.65, -1],
    'hardware-store': [-0.6, 0.65, -1],
    'local-shops': [0.6, 0.65, -1],
    pharmacy: [0.6, 0.65, -1],
};

const DEFAULT_SUBCATEGORY: Readonly<
    Record<SceneryCategory, AssetSubcategoryId>
> = {
    building: 'buildings-services',
    furniture: 'buildings-grounds',
    ground: 'buildings-grounds',
    plant: 'nature-vegetation',
};

export const sceneryAssets: readonly Asset[] = [
    ...(Object.keys(SCENERY_KINDS) as SceneryKind[]).map((kind): Asset => {
        const [name, subcategory] = SCENERY[kind] ?? [
            kind.charAt(0).toUpperCase() + kind.slice(1).replaceAll('-', ' '),
            DEFAULT_SUBCATEGORY[SCENERY_KINDS[kind].category],
        ];
        const flagpole = getSceneryFlagpole(kind);

        return {
            id: `scenery-${kind}`,
            levels: [0, 1, 2],
            model: {
                getModel: (variant) => getSceneryModel(kind, variant),
                getAsphaltModel: (variant) =>
                    getSceneryAsphaltModel(kind, variant),
                getScale: (variant) => getSceneryScale(kind, variant),
                ...(flagpole === null
                    ? {}
                    : { flagpole, flagMount: getSceneryFlagMount(kind) }),
                kind: 'lod',
            },
            name,
            subcategory,
            variantCount:
                kind === 'hardware-store'
                    ? 1
                    : SCENERY_KINDS[kind].variantCount,
            viewDirection: VIEW_DIRECTIONS[kind],
        };
    }),
    {
        id: 'scenery-farm-supply',
        levels: [0, 1, 2],
        model: {
            kind: 'lod',
            getModel: () => getSceneryModel('hardware-store', 1),
            getAsphaltModel: () => getSceneryAsphaltModel('hardware-store', 1),
        },
        name: 'Farm Supply',
        subcategory: 'buildings-commercial',
        viewDirection: [-0.6, 0.65, -1],
    },
    {
        id: 'depot',
        levels: [0, 1, 2],
        model: { getModel: getDepotModel, kind: 'lod' },
        name: 'Road service depot',
        subcategory: 'buildings-services',
        // The gates of a depot are on its negative side.
        viewDirection: [0.75, 0.75, -1],
    },
];
