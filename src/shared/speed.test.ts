import { describe, expect, it } from 'vitest';
import { fromMilesPerHour, toMilesPerHour } from '#/shared/speed';

describe('speed units', () => {
    it('converts miles per hour to world units per second and back', () => {
        // 25 mph are 11.176 m/s, and one unit is 5.85 m long.
        expect(fromMilesPerHour(25)).toBeCloseTo(1.9104, 4);
        expect(toMilesPerHour(fromMilesPerHour(65))).toBeCloseTo(65);
    });
});
