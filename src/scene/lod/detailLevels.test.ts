import { describe, expect, it } from 'vitest';
import {
    DETAIL_HYSTERESIS,
    isBelowLimit,
    selectDetailLevel,
    type DetailLevel,
    type DetailLimits,
} from '#/scene/lod/detailLevels';

const LIMITS: DetailLimits = [40, 10];

describe('selectDetailLevel', () => {
    it.each([
        [100, 0],
        [40, 0],
        [39, 1],
        [10, 1],
        [9, 2],
    ])('gives a new object at %d pixels per unit level %d', (scale, level) => {
        expect(selectDetailLevel(scale, LIMITS, null)).toBe(level);
    });

    it('keeps the level while the scale stays near a limit', () => {
        for (const limit of LIMITS) {
            const levels: readonly DetailLevel[] =
                limit === LIMITS[0] ? [0, 1] : [1, 2];
            for (const level of levels) {
                for (const share of [-0.9, 0, 0.9]) {
                    const scale: number =
                        limit * (1 + share * DETAIL_HYSTERESIS);
                    expect(selectDetailLevel(scale, LIMITS, level)).toBe(level);
                }
            }
        }
    });

    it('can skip a level when the camera jumps', () => {
        expect(selectDetailLevel(5, LIMITS, 0)).toBe(2);
        expect(selectDetailLevel(200, LIMITS, 2)).toBe(0);
    });
});

describe('isBelowLimit', () => {
    it('changes its answer only beyond the margin', () => {
        expect(isBelowLimit(9.5, 10, false)).toBe(false);
        expect(isBelowLimit(8.9, 10, false)).toBe(true);
        expect(isBelowLimit(10.5, 10, true)).toBe(true);
        expect(isBelowLimit(11.1, 10, true)).toBe(false);
    });
});
