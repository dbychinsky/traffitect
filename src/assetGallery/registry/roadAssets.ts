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
    createProfileChange,
    createSidewalkChange,
    createSidewalkJunction,
    createSignalizedJunction,
    createStraightRoad,
    createTJunction,
    createTurningCircle,
    withSidewalks,
} from '#/assetGallery/registry/roadSamples';
import {
    SUPPORTED_PAVEMENT_WORD_TEMPLATE_IDS,
    type SupportedPavementWordTemplateId,
} from '#/roads/markings/pavementMarkingCatalog';
import type { BaseRoadProfile } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import { SIDEWALK_TYPES, type SidewalkType } from '#/roads/sidewalkTypes';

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

const TRANSITION_FOCUS: Asset['focus'] = { radius: 7, x: 0, z: 0 };
const TRANSITION_VIEW: Asset['viewDirection'] = [0, 1, 0.55];

/** Shows that roads of the same width keep their edges. */
const transitions: readonly RoadSample[] = (
    [
        [
            '2-3-to-3-2',
            'Lanes 2+3 to 3+2, same width',
            'asymmetric-2-forward-3-backward',
            'asymmetric-3-forward-2-backward',
        ],
        [
            '3-2-to-2-3',
            'Lanes 3+2 to 2+3, same width',
            'asymmetric-3-forward-2-backward',
            'asymmetric-2-forward-3-backward',
        ],
        [
            '1-2-to-2-1',
            'Lanes 1+2 to 2+1, same width',
            'asymmetric-1-forward-2-backward',
            'asymmetric-2-forward-1-backward',
        ],
        [
            '2-3-to-3-2-curve',
            'Lanes 2+3 to 3+2 on a curve',
            'asymmetric-2-forward-3-backward',
            'asymmetric-3-forward-2-backward',
            true,
        ],
        [
            '2-2-to-3-2',
            'Lanes 2+2 to 3+2, wider road',
            'four-lane',
            'asymmetric-3-forward-2-backward',
        ],
    ] as const
).map(([id, name, first, second, isCurved = false]) => [
    `lanes-${id}`,
    name,
    'roads-transitions',
    () => createProfileChange(first, second, isCurved),
    TRANSITION_FOCUS,
    TRANSITION_VIEW,
]);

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

const SIDEWALK_NAMES: Readonly<Record<SidewalkType, string>> = {
    none: 'No sidewalk',
    residential: 'Residential sidewalk',
    urban: 'Urban sidewalk',
};

const SIDEWALK_CHANGE_FOCUS: Asset['focus'] = { radius: 2.6, x: 0.6, z: 0 };

/** Shows every sidewalk type on the same roads, and where two types meet. */
const sidewalks: readonly RoadSample[] = [
    ...SIDEWALK_TYPES.flatMap((type): readonly RoadSample[] => {
        const name: string = SIDEWALK_NAMES[type];

        return [
            [
                `${type}-straight`,
                `${name}, straight road`,
                'roads-sidewalks',
                () => withSidewalks(createStraightRoad('two-lane'), type),
                { radius: 2.4, x: 0, z: 0 },
            ],
            [
                `${type}-curve`,
                `${name}, curved road`,
                'roads-sidewalks',
                () => withSidewalks(createBend(), type),
            ],
            [
                `${type}-crossroads`,
                `${name}, intersection`,
                'roads-sidewalks',
                () => withSidewalks(createCrossroads(), type),
                JUNCTION_FOCUS,
            ],
        ];
    }),
    ...(
        [
            ['urban', 'residential'],
            ['urban', 'none'],
            ['residential', 'none'],
        ] as const
    ).map(([first, second]): RoadSample => [
        `${first}-to-${second}`,
        `${SIDEWALK_NAMES[first]} to ${SIDEWALK_NAMES[second].toLowerCase()}`,
        'roads-sidewalks',
        () => createSidewalkChange(first, second),
        SIDEWALK_CHANGE_FOCUS,
    ]),
    ...(['residential', 'none'] as const).map((type): RoadSample => [
        `urban-${type}-junction`,
        `Urban street and side street, ${SIDEWALK_NAMES[type].toLowerCase()}`,
        'roads-sidewalks',
        () => createSidewalkJunction(type),
        JUNCTION_FOCUS,
    ]),
].map(([id, ...sample]): RoadSample => [`sidewalk-${id}`, ...sample]);

const samples: readonly RoadSample[] = [
    ...roads,
    ...transitions,
    ...sidewalks,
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
