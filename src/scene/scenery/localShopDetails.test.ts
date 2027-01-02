import { Box3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { buildAtDetail } from '#/scene/models/modelParts';
import {
    createMetalAwning,
    createSiding,
} from '#/scene/scenery/localShopDetails';

/** Returns the common bounds of several parts. */
function getBounds(parts: readonly BufferGeometry[]): Box3 {
    const bounds = new Box3();
    for (const part of parts) {
        part.computeBoundingBox();
        if (part.boundingBox) bounds.union(part.boundingBox);
    }

    return bounds;
}

describe('details of local shops', () => {
    it('keeps the seams of a metal awning on the awning', () => {
        const { max, min } = getBounds(
            createMetalAwning('#4a6b52', [0, 0.58], 0.9),
        );

        expect(max.x - min.x).toBeLessThanOrEqual(0.901);
        // The awning stays in front of its wall.
        expect(max.z).toBeLessThan(0.02);
        expect(min.z).toBeGreaterThan(-0.3);
    });

    it('leaves out small details at a distance', () => {
        const near: number = createMetalAwning(
            '#4a6b52',
            [0, 0.58],
            0.9,
        ).length;

        buildAtDetail(1, () => {
            expect(
                createMetalAwning('#4a6b52', [0, 0.58], 0.9).length,
            ).toBeLessThan(near);
            expect(createSiding('#4a6b52', 0.9, [0.1, 0.6])).toHaveLength(0);
        });
    });
});
