import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import type { DetailLevel } from '#/scene/lod/detailLevels';
import { assembleModel, buildAtDetail } from '#/scene/models/modelParts';
import {
    createMarketSign,
    createMarketWindow,
    createStripedAwning,
} from '#/scene/scenery/groceryStoreFacade';
import { sceneColors } from '#/shared/theme/colors';

describe('grocery store facade', () => {
    const count = (
        level: DetailLevel,
        create: () => readonly BufferGeometry[],
    ): number => {
        let length: number = 0;
        buildAtDetail(level, () => {
            const parts: readonly BufferGeometry[] = create();
            length = parts.length;

            return assembleModel(parts);
        }).dispose();

        return length;
    };

    it('draws an awning in one colour from far away', () => {
        const createAwning = (): readonly BufferGeometry[] =>
            createStripedAwning(sceneColors.sceneryCanvasGreen, [0, 0.6], 0.7);

        expect(count(2, createAwning)).toBe(1);
        expect(count(1, createAwning)).toBeGreaterThan(1);
        expect(count(0, createAwning)).toBeGreaterThan(count(1, createAwning));
    });

    it('shows goods behind a shop window only near the camera', () => {
        const createWindow = (): readonly BufferGeometry[] =>
            createMarketWindow(0, 0.62);

        expect(count(0, createWindow)).toBeGreaterThan(
            count(1, createWindow) * 2,
        );
    });

    it.each([
        ['GROCERY', 0.84],
        ['MARKET', 0.84],
    ])('keeps the letters of %s inside the border', (name, width) => {
        buildAtDetail(0, () => {
            const [border, , ...letters] = createMarketSign(
                name,
                [0, 0],
                width,
                0.18,
            );
            for (const letter of letters) {
                letter.computeBoundingBox();
                const box = letter.boundingBox;
                expect(box?.max.x).toBeLessThan(width / 2 - 0.02);
                expect(box?.min.x).toBeGreaterThan(0.02 - width / 2);
                expect(box?.max.y).toBeLessThan(0.07);
                expect(box?.min.y).toBeGreaterThan(-0.07);
            }
            expect(letters.length).toBeGreaterThan(0);

            return border;
        });
    });
});
