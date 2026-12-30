import type { Asset } from '#/assetGallery/registry/assetTypes';
import type { SpeedLimitSignSize } from '#/roads/speedLimitSigns';
import type { WorkZoneObjectKind } from '#/scene/roadService/workZone/workZoneObjectGeometry';
import { workZoneConesModel } from '#/scene/roadService/workZone/workZoneLodObjects';

/** Signs and signals are read from the front. */
const FRONT: Asset['viewDirection'] = [0.28, 0.16, 1];

/** Signs have one level fewer than other models. */
const SIGN_LEVELS: Asset['levels'] = [0, 1];

const SPEED_LIMIT_SIGNS: Readonly<
    Record<SpeedLimitSignSize, readonly [name: string, speedLimit: number]>
> = {
    freeway: ['Speed limit sign, highway', 55],
    'multi-lane': ['Speed limit sign, wide street', 35],
    'single-lane': ['Speed limit sign, street', 25],
};

const signAssets: readonly Asset[] = [
    {
        id: 'sign-stop',
        levels: SIGN_LEVELS,
        model: { kind: 'sign', sign: { type: 'stop' } },
        name: 'STOP sign',
        subcategory: 'signs-priority',
        viewDirection: FRONT,
    },
    {
        id: 'sign-yield',
        levels: SIGN_LEVELS,
        model: { kind: 'sign', sign: { type: 'yield' } },
        name: 'YIELD sign',
        subcategory: 'signs-priority',
        viewDirection: FRONT,
    },
    {
        id: 'sign-pedestrian',
        levels: SIGN_LEVELS,
        model: { kind: 'sign', sign: { type: 'pedestrian' } },
        name: 'Pedestrian crossing sign',
        subcategory: 'signs-priority',
        viewDirection: FRONT,
    },
    ...(Object.keys(SPEED_LIMIT_SIGNS) as SpeedLimitSignSize[]).map(
        (size): Asset => {
            const [name, speedLimit] = SPEED_LIMIT_SIGNS[size];

            return {
                id: `sign-speed-${size}`,
                levels: SIGN_LEVELS,
                model: {
                    kind: 'sign',
                    sign: { size, speedLimit, type: 'speed-limit' },
                },
                name,
                subcategory: 'signs-speed',
                viewDirection: FRONT,
            };
        },
    ),
    {
        id: 'sign-left-lane',
        levels: [],
        model: {
            kind: 'sign',
            sign: {
                sign: { lanes: [['left'], ['straight']], type: 'r3-7-left' },
                type: 'lane-use',
            },
        },
        name: 'Left lane must turn left',
        subcategory: 'signs-lanes',
        viewDirection: FRONT,
    },
    {
        id: 'sign-right-lane',
        levels: [],
        model: {
            kind: 'sign',
            sign: {
                sign: { lanes: [['straight'], ['right']], type: 'r3-7-right' },
                type: 'lane-use',
            },
        },
        name: 'Right lane must turn right',
        subcategory: 'signs-lanes',
        viewDirection: FRONT,
    },
    {
        id: 'sign-two-lanes',
        levels: [],
        model: {
            kind: 'sign',
            sign: {
                sign: {
                    lanes: [['left'], ['straight', 'right']],
                    type: 'r3-8',
                },
                type: 'lane-use',
            },
        },
        name: 'Lane control sign, two lanes',
        subcategory: 'signs-lanes',
        viewDirection: FRONT,
    },
    {
        id: 'sign-three-lanes',
        levels: [],
        model: {
            kind: 'sign',
            sign: {
                sign: {
                    lanes: [['left'], ['straight'], ['right']],
                    type: 'r3-8',
                },
                type: 'lane-use',
            },
        },
        name: 'Lane control sign, three lanes',
        subcategory: 'signs-lanes',
        viewDirection: FRONT,
    },
];

const signalAssets: readonly Asset[] = (
    [
        ['circular', 'Traffic light'],
        ['left', 'Traffic light, left arrow'],
        ['right', 'Traffic light, right arrow'],
    ] as const
).map(([indication, name]) => ({
    id: `signal-${indication}`,
    levels: [],
    model: { indication, kind: 'signal' },
    name,
    subcategory: 'signals-heads',
    viewDirection: FRONT,
}));

const WORK_ZONE_OBJECT_NAMES: Readonly<Record<WorkZoneObjectKind, string>> = {
    'road-work-sign': 'Road work sign',
    'striped-barricade': 'Striped barricade',
    'traffic-cone': 'Traffic cone',
    'warning-beacon': 'Warning beacon',
};

const workZoneAssets: readonly Asset[] = [
    ...(Object.keys(WORK_ZONE_OBJECT_NAMES) as WorkZoneObjectKind[]).map(
        (object): Asset => ({
            id: `work-zone-${object}`,
            levels: [],
            model: { kind: 'work-zone', object },
            name: WORK_ZONE_OBJECT_NAMES[object],
            subcategory: 'work-zones-objects',
        }),
    ),
    {
        id: 'work-zone-cones',
        levels: [0, 1, 2],
        model: { getModel: () => workZoneConesModel, kind: 'lod' },
        name: 'Work zone cones',
        subcategory: 'work-zones-objects',
    },
];

export const trafficControlAssets: readonly Asset[] = [
    ...signAssets,
    ...signalAssets,
    ...workZoneAssets,
];
