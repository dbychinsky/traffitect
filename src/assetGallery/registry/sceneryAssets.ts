import type {
    Asset,
    AssetSubcategoryId,
} from '#/assetGallery/registry/assetTypes';
import { getDepotModel } from '#/scene/roadService/depotModelGeometry';
import {
    getSceneryModel,
    getSceneryScale,
} from '#/scene/scenery/sceneryGeometry';
import { SCENERY_KINDS, type SceneryKind } from '#/scenery/scenery';

/** A new scenery kind has to be named here before the project compiles. */
const SCENERY: Readonly<
    Record<SceneryKind, readonly [name: string, AssetSubcategoryId]>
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
    field: ['Field', 'nature-vegetation'],
    'fire-station': ['Small fire station', 'buildings-services'],
    'fire-station-complex': ['Fire station', 'buildings-services'],
    'flower-bed': ['Flower bed', 'nature-vegetation'],
    footpath: ['Footpath', 'buildings-grounds'],
    'gas-station': ['Gas station', 'buildings-commercial'],
    'home-driveway': ['Home driveway', 'buildings-grounds'],
    'house-yard': ['House yard', 'buildings-grounds'],
    'maple-tree': ['Maple', 'nature-trees'],
    'medical-center': ['Medical center', 'buildings-services'],
    park: ['Park', 'nature-vegetation'],
    'parking-entrance': ['Parking entrance', 'buildings-grounds'],
    'parking-lot': ['Parking lot', 'buildings-grounds'],
    'pine-tree': ['Pine tree', 'nature-trees'],
    'police-station': ['Police station', 'buildings-services'],
    'round-tree': ['Round tree', 'nature-trees'],
    school: ['School', 'buildings-services'],
    shop: ['Shop', 'buildings-commercial'],
    'shop-forecourt': ['Shop forecourt', 'buildings-grounds'],
    'shop-row': ['Shop row', 'buildings-commercial'],
    shrub: ['Shrub', 'nature-bushes'],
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
};

export const sceneryAssets: readonly Asset[] = [
    ...(Object.keys(SCENERY) as SceneryKind[]).map((kind): Asset => {
        const [name, subcategory] = SCENERY[kind];

        return {
            id: `scenery-${kind}`,
            levels: [0, 1, 2],
            model: {
                getModel: (variant) => getSceneryModel(kind, variant),
                getScale: (variant) => getSceneryScale(kind, variant),
                kind: 'lod',
            },
            name,
            subcategory,
            variantCount: SCENERY_KINDS[kind].variantCount,
            viewDirection: VIEW_DIRECTIONS[kind],
        };
    }),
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
