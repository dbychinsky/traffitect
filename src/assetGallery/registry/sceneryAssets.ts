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
    getPlantSeasons,
    getPlantTone,
    isPlantKind,
    type PlantKind,
} from '#/scene/scenery/plants/plantLook';
import { SCENERY_KINDS, type SceneryKind } from '#/scenery/scenery';

/** Names and gallery categories. A test compares the kinds with the maps. */
const SCENERY: Readonly<
    Record<SceneryKind, readonly [name: string, AssetSubcategoryId]>
> = {
    'birch-tree': ['Birch', 'nature-trees'],
    'department-store': ['Shopping center', 'buildings-commercial'],
    driveway: ['Driveway', 'buildings-grounds'],
    'detached-house': ['Detached house', 'buildings-residential'],
    'family-restaurant': ['Family restaurant', 'buildings-commercial'],
    'fire-station-complex': ['Fire station', 'buildings-services'],
    footpath: ['Footpath', 'buildings-grounds'],
    'grocery-store': ['Grocery store', 'buildings-commercial'],
    'hardware-store': ['Hardware store', 'buildings-commercial'],
    'local-shops': ['Local shops', 'buildings-commercial'],
    'maple-tree': ['Maple', 'nature-trees'],
    'medical-center': ['Medical center', 'buildings-services'],
    pharmacy: ['Pharmacy', 'buildings-commercial'],
    'pine-tree': ['Conifer', 'nature-trees'],
    'police-station': ['Police station', 'buildings-services'],
    'round-tree': ['Broadleaf tree', 'nature-trees'],
    shrub: ['Shrub', 'nature-bushes'],
    hedge: ['Hedge', 'nature-bushes'],
    'station-apron': ['Station apron', 'buildings-grounds'],
    'street-lamp': ['Street lamp', 'buildings-grounds'],
};

/** Kinds that have a card for each variant, with the names of the cards. */
const VARIANT_CARDS: Readonly<Partial<Record<SceneryKind, readonly string[]>>> =
    {
        'detached-house': [
            'Two-storey house, cream',
            'One-storey house, sage',
            'Two-storey house, blue',
            'One-storey house, sand',
            'American Foursquare',
            'Tudor Revival house',
            'Modern ranch house',
            'Victorian house',
            'Small brick house',
            'Contemporary house',
            'Manufactured home',
            'Traditional two-storey house',
        ],
    };

/**
 * Variants that the gallery shows, for kinds whose other variants stand on no
 * map. Farm Supply is a variant with a card of its own.
 */
const SHOWN_VARIANTS: Readonly<
    Partial<Record<SceneryKind, readonly number[]>>
> = {
    'grocery-store': [0],
    'hardware-store': [0],
    pharmacy: [0],
    'station-apron': [1, 2],
};

/** First camera directions of buildings whose front would face away. */
const VIEW_DIRECTIONS: Readonly<
    Partial<Record<SceneryKind, Asset['viewDirection']>>
> = {
    'department-store': [0.6, 0.65, -1],
    'detached-house': [-0.6, 0.65, -1],
    'family-restaurant': [-0.6, 0.65, -1],
    'grocery-store': [0.6, 0.65, -1],
    'hardware-store': [-0.6, 0.65, -1],
    'local-shops': [0.6, 0.65, -1],
    pharmacy: [0.6, 0.65, -1],
};

export const sceneryAssets: readonly Asset[] = [
    ...(Object.keys(SCENERY_KINDS) as SceneryKind[]).flatMap(createAssets),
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

function createAssets(kind: SceneryKind): readonly Asset[] {
    if (isPlantKind(kind)) return [createPlantAsset(kind)];
    const [name, subcategory] = SCENERY[kind];
    const names: readonly string[] | undefined = VARIANT_CARDS[kind];
    if (names !== undefined) {
        return names.map((cardName, variant) =>
            createSceneryAsset(
                kind,
                `scenery-${kind}-${variant + 1}`,
                cardName,
                subcategory,
                [variant],
            ),
        );
    }
    const variants: readonly number[] =
        SHOWN_VARIANTS[kind] ??
        Array.from(
            { length: SCENERY_KINDS[kind].variantCount },
            (_, variant) => variant,
        );

    return [
        createSceneryAsset(
            kind,
            `scenery-${kind}`,
            name,
            subcategory,
            variants,
        ),
    ];
}

/** Creates a card that offers some variants of a kind. */
function createSceneryAsset(
    kind: SceneryKind,
    id: string,
    name: string,
    subcategory: AssetSubcategoryId,
    variants: readonly number[],
): Asset {
    const flagpole = getSceneryFlagpole(kind);

    return {
        id,
        levels: [0, 1, 2],
        model: {
            getModel: (index) => getSceneryModel(kind, variants[index]),
            getAsphaltModel: (index) =>
                getSceneryAsphaltModel(kind, variants[index]),
            getScale: (index) => getSceneryScale(kind, variants[index]),
            ...(flagpole === null
                ? {}
                : { flagpole, flagMount: getSceneryFlagMount(kind) }),
            kind: 'lod',
        },
        name,
        subcategory,
        variantCount: variants.length,
        viewDirection: VIEW_DIRECTIONS[kind],
    };
}

/** Shows all shapes of a plant in summer, then all of them in autumn. */
function createPlantAsset(kind: PlantKind): Asset {
    const [name, subcategory] = SCENERY[kind];
    const seasons = getPlantSeasons(kind);
    const { variantCount } = SCENERY_KINDS[kind];
    const tones = seasons.flatMap((season) =>
        Array.from({ length: variantCount }, (_, shape) =>
            getPlantTone(kind, season, shape),
        ),
    );

    return {
        id: `scenery-${kind}`,
        levels: [0, 1, 2],
        model: {
            getModel: (index) => getSceneryModel(kind, index % variantCount),
            getScale: (index) => getSceneryScale(kind, index % variantCount),
            getTone: (index) => tones[index],
            kind: 'plant',
        },
        name,
        subcategory,
        variantCount: tones.length,
    };
}
