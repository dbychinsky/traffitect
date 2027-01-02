import { Box3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { buildAtDetail } from '#/scene/models/modelParts';
import { createEmblem, type EmblemKind } from '#/scene/scenery/shopEmblems';
import { getGoods, type GoodsKind } from '#/scene/scenery/shopGoods';
import { createShopWindow } from '#/scene/scenery/shopWindows';

const GOODS: readonly GoodsKind[] = [
    'barber',
    'books',
    'bread',
    'clothes',
    'deli',
    'dining',
    'flowers',
    'gifts',
    'globes',
    'laundry',
    'medicine',
    'music',
    'salon',
    'tools',
    'toys',
];
const EMBLEMS: readonly EmblemKind[] = [
    'block',
    'book',
    'bread',
    'burger',
    'cheese',
    'cross',
    'cup',
    'flame',
    'flower',
    'gift',
    'jacket',
    'mirror',
    'mortar',
    'note',
    'scissors',
    'tools',
    'washer',
    'wheat',
];
const WIDTH: number = 0.6;
const BOTTOM: number = 0.2;
const HEIGHT: number = 0.33;

/** Returns the common bounds of several parts. */
function getBounds(parts: readonly BufferGeometry[]): Box3 {
    const bounds = new Box3();
    for (const part of parts) {
        part.computeBoundingBox();
        if (part.boundingBox) bounds.union(part.boundingBox);
    }

    return bounds;
}

describe('shop windows', () => {
    it.each(GOODS)('shows %s behind the bars of the glass', (kind) => {
        const goods: BufferGeometry[] = [];
        createShopWindow({
            bottom: BOTTOM,
            goods: (stage) => {
                const parts = getGoods(kind)(stage);
                goods.push(...parts);
                return parts;
            },
            height: HEIGHT,
            width: WIDTH,
            x: 0.2,
        });
        const { max, min } = getBounds(goods);

        expect(min.x).toBeGreaterThanOrEqual(0.2 - WIDTH / 2);
        expect(max.x).toBeLessThanOrEqual(0.2 + WIDTH / 2);
        expect(min.y).toBeGreaterThanOrEqual(BOTTOM - 0.001);
        expect(max.y).toBeLessThanOrEqual(BOTTOM + HEIGHT);
        // In front of the glass, and behind the bars.
        expect(max.z).toBeLessThan(-0.03);
        expect(min.z).toBeGreaterThan(-0.044);
    });

    it('leaves the goods out at a distance', () => {
        buildAtDetail(1, () => {
            let hasGoods: boolean = false;
            createShopWindow({
                goods: () => {
                    hasGoods = true;
                    return [];
                },
                width: WIDTH,
                x: 0,
            });
            expect(hasGoods).toBe(false);
        });
    });
});

describe('sign pictures', () => {
    it.each(EMBLEMS)('keeps %s inside its square', (kind) => {
        const { max, min } = getBounds(createEmblem(kind, [1, 2, -0.05], 0.2));

        expect(min.x).toBeGreaterThanOrEqual(1 - 0.115);
        expect(max.x).toBeLessThanOrEqual(1 + 0.115);
        expect(min.y).toBeGreaterThanOrEqual(2 - 0.115);
        expect(max.y).toBeLessThanOrEqual(2 + 0.115);
        expect(max.z).toBeLessThan(-0.05);
    });
});
