import type { Asset } from '#/assetGallery/registry/assetTypes';
import {
    createLaneAddition,
    createLeftTurnLane,
    createOneSidedWidening,
    createRightTurnLane,
    type WideningConcept,
} from '#/roads/widening/wideningConcepts';

type WideningSample = readonly [
    id: string,
    name: string,
    createConcept: (() => WideningConcept) | null,
];

const samples: readonly WideningSample[] = [
    ['current', 'Current transition, 2 to 4 lanes', null],
    [
        'both-sides-straight',
        'Both sides, straight taper',
        () => createLaneAddition('straight', true),
    ],
    [
        'both-sides-curve',
        'Both sides, reverse curve',
        () => createLaneAddition('reverse-curve', true),
    ],
    [
        'one-lane-straight',
        'One added lane, straight taper',
        () => createLaneAddition('straight', false),
    ],
    [
        'one-lane-curve',
        'One added lane, reverse curve',
        () => createLaneAddition('reverse-curve', false),
    ],
    [
        'one-side',
        'One side only, 2 to 4 lanes',
        () => createOneSidedWidening('reverse-curve'),
    ],
    [
        'right-turn-straight',
        'Right-turn lane, straight taper',
        () => createRightTurnLane('straight'),
    ],
    [
        'right-turn-curve',
        'Right-turn lane, reverse curve',
        () => createRightTurnLane('reverse-curve'),
    ],
    [
        'left-turn',
        'Left-turn lane with a painted island',
        () => createLeftTurnLane('reverse-curve'),
    ],
];

/**
 * Lists prototypes of road widening. The game does not build them yet.
 * The second variant of a prototype shows the paths of the drivers.
 */
export const wideningAssets: readonly Asset[] = samples.map(
    ([id, name, createConcept]) => ({
        focus: { radius: id === 'left-turn' ? 7 : 5.8, x: 0, z: 0 },
        id: `widening-${id}`,
        levels: [],
        model: { createConcept, kind: 'widening' },
        name,
        subcategory: 'roads-widening',
        ...(createConcept === null
            ? {}
            : { variantCount: 2, variantNames: ['Road', 'Driver paths'] }),
        viewDirection: [0, 1, 0.55],
    }),
);
