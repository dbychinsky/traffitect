import { describe, expect, it } from 'vitest';
import { resolveTrafficSignPresentation } from '#/config/regions/trafficSignPresentation';
import { selectDetailLevel } from '#/scene/lod/detailLevels';
import {
    getPedestrianSignModels,
    getSpeedLimitSignModels,
    getTrafficSignModels,
    SIGN_DETAIL_LIMITS,
    type SignModels,
} from '#/scene/roads/trafficSignModels';

const MODELS: readonly (readonly [name: string, models: SignModels])[] = [
    [
        'STOP',
        getTrafficSignModels(resolveTrafficSignPresentation('US', 'stop')),
    ],
    [
        'YIELD',
        getTrafficSignModels(resolveTrafficSignPresentation('US', 'yield')),
    ],
    ['pedestrian', getPedestrianSignModels()],
    ['speed limit', getSpeedLimitSignModels('single-lane')],
];

describe('traffic sign models', () => {
    it('uses the complete sign until it is small, and never a third level', () => {
        const levels = [200, 100, 31, 29, 5, 0].map((pixelsPerUnit) =>
            selectDetailLevel(pixelsPerUnit, SIGN_DETAIL_LIMITS, null),
        );

        expect(levels).toEqual([0, 0, 0, 1, 1, 1]);
    });

    it.each(MODELS)('replaces the text of a distant %s sign', (_, { face }) => {
        const { levels } = face;

        // The bars lie in front of the same face.
        expect(levels[1].getAttribute('position').count).toBeGreaterThan(
            levels[0].getAttribute('position').count,
        );
        expect(levels[2]).toBe(levels[1]);
    });
});
