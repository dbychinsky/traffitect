import { describe, expect, it } from 'vitest';
import { estimateTravelSeconds } from '#/traffic/vehicles/junctionTiming';

describe('estimateTravelSeconds', () => {
    it('returns zero for no distance', () => {
        expect(estimateTravelSeconds(0, 0, 2, 1.2)).toBe(0);
        expect(estimateTravelSeconds(-1, 2, 2, 1.2)).toBe(0);
    });

    it('divides distance by speed at desired speed', () => {
        expect(estimateTravelSeconds(6, 2, 2, 1.2)).toBeCloseTo(3);
    });

    it('accelerates from standstill over a short distance', () => {
        // s = a t^2 / 2, so 1.2 m at 1.2 m/s^2 takes sqrt(2) seconds.
        expect(estimateTravelSeconds(1.2, 0, 2, 1.2)).toBeCloseTo(Math.SQRT2);
    });

    it('accelerates and then cruises over a long distance', () => {
        // 2 / 1.2 s to reach 2 m/s over 1.667 m, then 4.333 m at 2 m/s.
        expect(estimateTravelSeconds(6, 0, 2, 1.2)).toBeCloseTo(
            2 / 1.2 + (6 - 4 / (2 * 1.2)) / 2,
        );
    });

    it('is longer for a slower vehicle over the same distance', () => {
        expect(estimateTravelSeconds(5, 0, 2, 1.2)).toBeGreaterThan(
            estimateTravelSeconds(5, 1, 2, 1.2),
        );
    });

    it('cannot reach any distance without speed or acceleration', () => {
        expect(estimateTravelSeconds(1, 0, 0, 1.2)).toBe(
            Number.POSITIVE_INFINITY,
        );
        expect(estimateTravelSeconds(1, 0, 2, 0)).toBe(
            Number.POSITIVE_INFINITY,
        );
    });
});
