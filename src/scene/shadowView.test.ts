import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
    getShadowMapSize,
    getShadowView,
    isInShadowView,
    SUN_DIRECTION,
    type ShadowView,
} from '#/scene/shadowView';

const DOWN: Vector3 = new Vector3(0, -1, 0);
const MAP_SIZE: number = 2048;

describe('getShadowView', () => {
    it('follows the ground point in the middle of the view', () => {
        const direction: Vector3 = new Vector3(0, -1, -1).normalize();
        const { center, halfSize } = getShadowView(
            new Vector3(3, 10, 20),
            direction,
            MAP_SIZE,
        );
        const texel: number = (halfSize * 2) / MAP_SIZE;

        expect(center.distanceTo(new Vector3(3, 0, 10))).toBeLessThan(texel);
    });

    it('covers more ground from a higher camera', () => {
        const near = getShadowView(new Vector3(0, 5, 0), DOWN, MAP_SIZE);
        const far = getShadowView(new Vector3(0, 90, 0), DOWN, MAP_SIZE);

        expect(far.halfSize).toBeGreaterThanOrEqual(85);
        expect(near.halfSize).toBeLessThan(10);
    });

    it('stays still while the camera moves by less than half a texel', () => {
        const first = getShadowView(new Vector3(0, 20, 0), DOWN, MAP_SIZE);
        const second = getShadowView(new Vector3(0.001, 20, 0), DOWN, MAP_SIZE);

        expect(second.center.distanceTo(first.center)).toBeCloseTo(0);
    });
});

describe('getShadowMapSize', () => {
    it('halves the resolution only when the whole map is visible', () => {
        const getSize = (height: number, isReduced: boolean): number =>
            getShadowMapSize(
                getShadowView(new Vector3(0, height, 0), DOWN, MAP_SIZE),
                MAP_SIZE,
                isReduced,
            );

        expect(getSize(20, true)).toBe(MAP_SIZE);
        expect(getSize(90, false)).toBe(MAP_SIZE / 2);
        // Between both, the current resolution stays.
        expect(getSize(65, false)).toBe(MAP_SIZE);
        expect(getSize(65, true)).toBe(MAP_SIZE / 2);
    });
});

describe('isInShadowView', () => {
    const view: ShadowView = { center: new Vector3(4, 0, -2), halfSize: 10 };

    it('includes an object on the way to the sun and one at the border', () => {
        const above: Vector3 = view.center
            .clone()
            .addScaledVector(SUN_DIRECTION, 50);

        expect(isInShadowView(view, view.center, 1)).toBe(true);
        expect(isInShadowView(view, above, 1)).toBe(true);
    });

    it('leaves out an object whose shadow falls outside the area', () => {
        expect(isInShadowView(view, new Vector3(40, 0, -2), 1)).toBe(false);
        expect(isInShadowView(view, new Vector3(4, 0, 30), 1)).toBe(false);
    });
});
