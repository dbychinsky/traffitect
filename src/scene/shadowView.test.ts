import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { getShadowView } from '#/scene/shadowView';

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
