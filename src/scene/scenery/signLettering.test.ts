import { Box3 } from 'three';
import { expect, it } from 'vitest';
import { createLettering } from '#/scene/scenery/signLettering';
import { sceneColors } from '#/shared/theme/colors';

it('fits a long text into its width and leaves it in the surface', () => {
    const bounds = createLettering(
        'STATION 1',
        [0, 0, 0],
        0.3,
        sceneColors.sceneryTrim,
    ).reduce((total, part) => {
        part.computeBoundingBox();

        return part.boundingBox ? total.union(part.boundingBox) : total;
    }, new Box3());

    expect(bounds.max.x - bounds.min.x).toBeLessThan(0.32);
    expect(bounds.min.z).toBeCloseTo(-0.004);
});
