import { describe, expect, it } from 'vitest';
import {
    approachValue,
    getCameraMovement,
    getCameraKeyboardRotation,
    getCameraMoveSpeed,
} from '#/scene/camera/cameraMovement';

describe('getCameraMovement', () => {
    it('maps keyboard directions to screen-relative axes', () => {
        expect(getCameraMovement(new Set(['KeyW', 'KeyD']))).toEqual({
            horizontal: 1,
            forward: 1,
        });
        expect(getCameraMovement(new Set(['ArrowDown', 'ArrowLeft']))).toEqual({
            horizontal: -1,
            forward: -1,
        });
    });

    it('cancels opposing keys', () => {
        expect(getCameraMovement(new Set(['KeyA', 'ArrowRight']))).toEqual({
            horizontal: 0,
            forward: 0,
        });
    });
});

describe('getCameraKeyboardRotation', () => {
    it('maps Q and E to opposing rotation directions', () => {
        expect(getCameraKeyboardRotation(new Set(['KeyQ']))).toBe(-1);
        expect(getCameraKeyboardRotation(new Set(['KeyE']))).toBe(1);
        expect(getCameraKeyboardRotation(new Set(['KeyQ', 'KeyE']))).toBe(0);
        expect(getCameraKeyboardRotation(new Set())).toBe(0);
    });
});

describe('getCameraMoveSpeed', () => {
    it('scales movement with camera distance within comfortable bounds', () => {
        expect(getCameraMoveSpeed(2)).toBe(2.5);
        expect(getCameraMoveSpeed(20)).toBe(7);
        expect(getCameraMoveSpeed(100)).toBe(12);
    });
});

describe('approachValue', () => {
    it('approaches a target without overshooting', () => {
        expect(approachValue(0, 10, 3)).toBe(3);
        expect(approachValue(10, 0, 3)).toBe(7);
        expect(approachValue(9, 10, 3)).toBe(10);
    });
});
