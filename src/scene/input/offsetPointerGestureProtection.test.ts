import { beforeEach, describe, expect, it } from 'vitest';
import {
    getTouchConstructionPoint,
    setTouchConstructionPoint,
} from '#/scene/input/fixedCrosshairPosition';
import {
    captureOffsetPointerTarget,
    clearOffsetPointerTargetSnapshot,
    restoreOffsetPointerTarget,
} from '#/scene/input/offsetPointerGestureProtection';

describe('offset pointer gesture protection', () => {
    beforeEach(() => {
        clearOffsetPointerTargetSnapshot();
        setTouchConstructionPoint(null);
    });

    it('restores the target that existed before the first touch moved it', () => {
        setTouchConstructionPoint({ x: 2, z: -3 });
        captureOffsetPointerTarget();
        setTouchConstructionPoint({ x: 8, z: 5 });

        expect(restoreOffsetPointerTarget()).toEqual({ x: 2, z: -3 });
        expect(getTouchConstructionPoint()).toEqual({ x: 2, z: -3 });
    });

    it('restores an empty target when none existed before the gesture', () => {
        captureOffsetPointerTarget();
        setTouchConstructionPoint({ x: 8, z: 5 });

        expect(restoreOffsetPointerTarget()).toBeNull();
        expect(getTouchConstructionPoint()).toBeNull();
    });
});
