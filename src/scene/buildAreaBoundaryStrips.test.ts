import { describe, expect, it } from 'vitest';
import {
    getBuildAreaBoundaryStrips,
    type BoundaryStrip,
} from '#/scene/buildAreaBoundaryStrips';

describe('getBuildAreaBoundaryStrips', () => {
    it('outlines the square area with four strips on its edges', () => {
        const strips: readonly BoundaryStrip[] = getBuildAreaBoundaryStrips(
            100,
            0.2,
        );

        expect(strips).toHaveLength(4);
        expect(
            strips.map((strip) => `${strip.centerX},${strip.centerZ}`).sort(),
        ).toEqual(['-50,0', '0,-50', '0,50', '50,0']);
    });

    it('closes the corners by extending each strip by one line width', () => {
        for (const strip of getBuildAreaBoundaryStrips(100, 0.2)) {
            expect(Math.max(strip.sizeX, strip.sizeZ)).toBeCloseTo(100.2);
            expect(Math.min(strip.sizeX, strip.sizeZ)).toBeCloseTo(0.2);
        }
    });
});
