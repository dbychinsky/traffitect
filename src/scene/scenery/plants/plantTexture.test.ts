import { describe, expect, it } from 'vitest';
import {
    createPlantTexture,
    LEAF_ALPHA_TEST,
} from '#/scene/scenery/plants/plantTexture';

describe('plant texture', () => {
    const mipmaps = createPlantTexture().mipmaps.filter(
        (level) => 'data' in level,
    );

    it('has every smaller version down to one pixel', () => {
        const sizes = mipmaps.map(({ height, width }) => [width, height]);

        expect(sizes[0]).toEqual([1024, 512]);
        expect(sizes.at(-1)).toEqual([1, 1]);
        expect(sizes).toHaveLength(11);
    });

    it('keeps the density of the leaves in the distance', () => {
        const [full, ...smaller] = mipmaps
            .slice(0, 6)
            .map(({ data }) => getLeafCoverage(data));

        expect(full).toBeGreaterThan(0.2);
        for (const coverage of smaller) {
            expect(Math.abs(coverage - full)).toBeLessThan(0.08);
        }
    });
});

/** The first half of the texture contains the pictures that are cut out. */
function getLeafCoverage(data: ArrayLike<number>): number {
    let count: number = 0;
    for (let index: number = 3; index < data.length / 2; index += 4) {
        if (data[index] >= LEAF_ALPHA_TEST * 255) count += 1;
    }

    return count / (data.length / 8);
}
