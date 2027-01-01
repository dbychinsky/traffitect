import { describe, expect, it } from 'vitest';
import {
    getReverseCurvePosition,
    getTaperProgressAt,
} from '#/roads/widening/taperGeometry';

const TAPER = { endDistance: 12, startDistance: 2 };

describe('taper shape', () => {
    it('leaves both ends of a taper in parallel', () => {
        const step: number = 0.01;

        expect(getTaperProgressAt(TAPER, 1)).toBe(0);
        expect(getTaperProgressAt(TAPER, 2)).toBe(0);
        expect(getTaperProgressAt(TAPER, 7)).toBeCloseTo(0.5);
        expect(getTaperProgressAt(TAPER, 12)).toBe(1);
        expect(getTaperProgressAt(TAPER, 13)).toBe(1);
        expect(getTaperProgressAt(TAPER, 2 + step) / step).toBeLessThan(0.002);
        expect((1 - getTaperProgressAt(TAPER, 12 - step)) / step).toBeLessThan(
            0.002,
        );
    });

    it('never moves a taper back and finds the place of each shift', () => {
        let previous: number = 0;
        for (let index = 1; index < 100; index += 1) {
            const progress: number = getTaperProgressAt(TAPER, 2 + index / 10);
            expect(progress).toBeGreaterThan(previous);
            expect(getReverseCurvePosition(progress)).toBeCloseTo(index / 100);
            previous = progress;
        }
    });

    it('treats a taper without a length as a step', () => {
        const step = { endDistance: 2, startDistance: 2 };

        expect(getTaperProgressAt(step, 1.9)).toBe(0);
        expect(getTaperProgressAt(step, 2)).toBe(1);
    });
});
