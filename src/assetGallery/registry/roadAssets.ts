import type {
    Asset,
    AssetSubcategoryId,
} from '#/assetGallery/registry/assetTypes';
import {
    createBend,
    createControlledJunction,
    createCrossroads,
    createCrosswalk,
    createDividedHighway,
    createPavementWord,
    createSignalizedJunction,
    createStraightRoad,
    createTJunction,
    createTurningCircle,
} from '#/assetGallery/registry/roadSamples';
import {
    SUPPORTED_PAVEMENT_WORD_TEMPLATE_IDS,
    type SupportedPavementWordTemplateId,
} from '#/roads/markings/pavementMarkingCatalog';
import type { BaseRoadProfile } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';

type RoadSample = readonly [
    id: string,
    name: string,
    subcategory: AssetSubcategoryId,
    createNetwork: () => RoadNetwork,
    focus?: Asset['focus'],
    viewDirection?: Asset['viewDirection'],
];

/**
 * Names every road profile. The mirrored profiles of asymmetric roads have the
 * same model, so they have no name.
 */
const PROFILES: Readonly<Record<BaseRoadProfile, string | null>> = {
    'asymmetric-1-forward-2-backward': 'Three-lane road 1+2',
    'asymmetric-2-forward-1-backward': null,
    'asymmetric-2-forward-3-backward': 'Five-lane road 2+3',
    'asymmetric-3-forward-2-backward': null,
    'four-lane': 'Four-lane road',
    highway: 'Highway carriageway',
    'one-way-four-lane': 'One-way road, four lanes',
    'one-way-one-lane': 'One-way road, one lane',
    'one-way-two-lane': 'One-way road, two lanes',
    'two-lane': 'Two-lane road',
};

const roads: readonly RoadSample[] = (
    Object.keys(PROFILES) as BaseRoadProfile[]
).flatMap((profile): readonly RoadSample[] => {
    const name: string | null = PROFILES[profile];

    return name === null
        ? []
        : [
              [
                  profile,
                  name,
                  profile === 'highway' ? 'roads-highways' : 'roads-urban',
                  () => createStraightRoad(profile),
              ],
          ];
});

const JUNCTION_FOCUS: Asset['focus'] = { radius: 4, x: 0, z: 0 };
const APPROACH_FOCUS: Asset['focus'] = { radius: 0.8, x: 0.1, z: 1.3 };
/** One word, or two words with the gap that the standard requires. */
const WORD_FOCUS: Readonly<
    Record<SupportedPavementWordTemplateId, Asset['focus']>
> = {
    ONLY: { radius: 0.6, x: 0.94, z: 4.62 },
    SLOW: { radius: 0.5, x: 0.31, z: 4.06 },
    STOP: { radius: 0.5, x: 0.31, z: 4.06 },
    STOP_AHEAD: { radius: 1.35, x: 0.31, z: 4.06 },
    YIELD_AHEAD: { radius: 1.35, x: 0.31, z: 4.06 },
};
/** Words are read by drivers who come from the positive z axis. */
const DRIVER_VIEW: Asset['viewDirection'] = [0.15, 1, 1];

const samples: readonly RoadSample[] = [
    ...roads,
    [
        'divided-highway',
        'Divided highway',
        'roads-highways',
        createDividedHighway,
    ],
    ['bend', 'Road bend', 'roads-junctions', createBend],
    [
        't-junction',
        'T-junction',
        'roads-junctions',
        createTJunction,
        JUNCTION_FOCUS,
    ],
    [
        'crossroads',
        'Crossroads',
        'roads-junctions',
        createCrossroads,
        JUNCTION_FOCUS,
    ],
    [
        'signalized-junction',
        'Junction with traffic lights',
        'roads-junctions',
        createSignalizedJunction,
        { radius: 5, x: 0, z: 0 },
    ],
    [
        'turning-circle',
        'Turning circle',
        'roads-junctions',
        createTurningCircle,
        { radius: 3, x: -0.5, z: 0 },
    ],
    [
        'crosswalk',
        'Crosswalk',
        'infrastructure-markings',
        createCrosswalk,
        { radius: 0.9, x: 0, z: 0 },
    ],
    [
        'stop-line',
        'STOP line',
        'infrastructure-markings',
        () => createControlledJunction('stop'),
        APPROACH_FOCUS,
    ],
    [
        'yield-line',
        'YIELD line',
        'infrastructure-markings',
        () => createControlledJunction('yield'),
        APPROACH_FOCUS,
    ],
    [
        'lane-arrows',
        'Lane-use arrows',
        'infrastructure-markings',
        () => createCrossroads('four-lane'),
        { radius: 1.1, x: -2.8, z: 0 },
    ],
    ...SUPPORTED_PAVEMENT_WORD_TEMPLATE_IDS.map((templateId): RoadSample => [
        `word-${templateId.toLowerCase().replace('_', '-')}`,
        `${templateId.replace('_', ' ')} pavement word`,
        'infrastructure-markings',
        () => createPavementWord(templateId),
        WORD_FOCUS[templateId],
        DRIVER_VIEW,
    ]),
];

const roadsides: readonly Asset[] = (
    [
        ['sidewalk', 'Sidewalk', 'infrastructure-sidewalks'],
        ['curb', 'Curb', 'infrastructure-curbs'],
    ] as const
).map(([treatment, name, subcategory]) => ({
    focus: { radius: 1.5, x: 0, z: 0 },
    id: `roadside-${treatment}`,
    levels: [],
    model: {
        createNetwork: () => createStraightRoad('two-lane'),
        kind: 'roadside',
        treatment,
    },
    name,
    subcategory,
}));

export const roadAssets: readonly Asset[] = [
    ...samples.map(
        ([
            id,
            name,
            subcategory,
            createNetwork,
            focus,
            viewDirection,
        ]): Asset => ({
            focus,
            id: `road-${id}`,
            levels: [],
            model: { createNetwork, kind: 'road' },
            name,
            subcategory,
            viewDirection,
        }),
    ),
    ...roadsides,
];
