import { Box3, Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { getSceneryModel } from '#/scene/scenery/sceneryGeometry';
import {
    SHOPPING_CENTER_BUILDING,
    SHOPPING_CENTER_DEPTH,
    SHOPPING_CENTER_SPACE_DEPTH,
    SHOPPING_CENTER_SPACES,
} from '#/scenery/shoppingCenterLayout';

const { back, front, left, right } = SHOPPING_CENTER_BUILDING;
/** Only the building is higher than the trees. */
const TREE_HEIGHT: number = 1.12;
/** Covers, rows of bricks, and rain pipes stand out from the walls. */
const RELIEF: number = 0.08;

describe('shopping center', () => {
    it('is one long rectangular building at every detail level', () => {
        const { levels } = getSceneryModel('department-store', 0);

        for (const level of [0, 1, 2] as const) {
            const bounds: Box3 = getBoundsAbove(levels[level], TREE_HEIGHT);

            expect(Math.abs(bounds.min.x - left)).toBeLessThan(RELIEF);
            expect(Math.abs(bounds.max.x - right)).toBeLessThan(RELIEF);
            expect(Math.abs(bounds.min.z - front)).toBeLessThan(RELIEF);
            expect(Math.abs(bounds.max.z - back)).toBeLessThan(RELIEF);
        }
        expect(right - left).toBeGreaterThan((back - front) * 2.5);
    });

    it('stands at the street with the parking behind it', () => {
        const plazaDepth: number = front + SHOPPING_CENTER_DEPTH / 2;

        for (const { z } of SHOPPING_CENTER_SPACES) {
            expect(z - SHOPPING_CENTER_SPACE_DEPTH / 2).toBeGreaterThan(back);
        }
        expect(plazaDepth).toBeGreaterThan(1);
        expect(plazaDepth).toBeLessThan(1.5);
    });
});

function getBoundsAbove(geometry: BufferGeometry, height: number): Box3 {
    const positions = geometry.getAttribute('position');
    const bounds: Box3 = new Box3();
    for (let index: number = 0; index < positions.count; index += 1) {
        const point: Vector3 = new Vector3().fromBufferAttribute(
            positions,
            index,
        );
        if (point.y > height) bounds.expandByPoint(point);
    }

    return bounds;
}
