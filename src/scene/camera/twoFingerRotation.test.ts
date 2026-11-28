import { describe, expect, it } from 'vitest';
import { TwoFingerRotation } from '#/scene/camera/twoFingerRotation';

describe('TwoFingerRotation', () => {
    it('calculates incremental rotation for two touch pointers', () => {
        const rotation: TwoFingerRotation = new TwoFingerRotation();

        rotation.addPointer(1, { x: 0, y: 0 });
        rotation.addPointer(2, { x: 10, y: 0 });

        expect(rotation.updatePointer(1, { x: 0, y: 0 })).toBe(0);
        expect(rotation.updatePointer(2, { x: 0, y: 10 })).toBeCloseTo(
            Math.PI / 2,
        );
    });

    it('resets its reference when a pointer leaves the gesture', () => {
        const rotation: TwoFingerRotation = new TwoFingerRotation();

        rotation.addPointer(1, { x: 0, y: 0 });
        rotation.addPointer(2, { x: 10, y: 0 });
        rotation.updatePointer(1, { x: 0, y: 0 });
        rotation.removePointer(2);
        rotation.addPointer(2, { x: 0, y: 10 });

        expect(rotation.updatePointer(1, { x: 0, y: 0 })).toBe(0);
    });
});
