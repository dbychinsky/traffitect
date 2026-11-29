import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import {
    getTouchCameraAzimuthDelta,
    TouchCameraGesture,
} from '#/scene/camera/touchCameraGesture';

describe('TouchCameraGesture', () => {
    it('calculates horizontal two-finger panning from the midpoint', () => {
        const gesture: TouchCameraGesture = createGesture();

        const transform = gesture.updatePointer(1, { x: 10, y: 0 });

        expect(transform?.previousMidpoint).toEqual({ x: 5, y: 0 });
        expect(transform?.midpoint).toEqual({ x: 10, y: 0 });
    });

    it('calculates vertical two-finger panning from the midpoint', () => {
        const gesture: TouchCameraGesture = createGesture();

        const transform = gesture.updatePointer(1, { x: 0, y: 10 });

        expect(transform?.previousMidpoint).toEqual({ x: 5, y: 0 });
        expect(transform?.midpoint).toEqual({ x: 5, y: 5 });
    });

    it('calculates diagonal two-finger panning from the midpoint', () => {
        const gesture: TouchCameraGesture = createGesture();

        const transform = gesture.updatePointer(1, { x: 8, y: 6 });

        expect(transform?.midpoint).toEqual({ x: 9, y: 3 });
    });

    it('calculates pinch zoom in from increasing pointer distance', () => {
        const gesture: TouchCameraGesture = createGesture();

        const transform = gesture.updatePointer(2, { x: 20, y: 0 });

        expect(transform?.zoomRatio).toBeCloseTo(0.5);
    });

    it('calculates pinch zoom out from decreasing pointer distance', () => {
        const gesture: TouchCameraGesture = createGesture();

        const transform = gesture.updatePointer(2, { x: 5, y: 0 });

        expect(transform?.zoomRatio).toBeCloseTo(2);
    });

    it('calculates clockwise and counterclockwise rotation', () => {
        const clockwise: TouchCameraGesture = createGesture();
        const counterclockwise: TouchCameraGesture = createGesture();

        expect(
            clockwise.updatePointer(2, { x: 0, y: 10 })?.rotation,
        ).toBeCloseTo(Math.PI / 2);
        expect(
            counterclockwise.updatePointer(2, { x: 0, y: -10 })?.rotation,
        ).toBeCloseTo(-Math.PI / 2);
    });

    it.each([1, -1])(
        'rotates the map in the direction of a two-finger twist (%s)',
        (direction) => {
            const camera = new PerspectiveCamera(45, 1, 0.1, 100);
            const angle: number = getTouchCameraAzimuthDelta(direction * 0.2);
            camera.position.set(10 * Math.sin(angle), 40, 10 * Math.cos(angle));
            camera.lookAt(0, 0, 0);
            camera.updateMatrixWorld();
            const projected: Vector3 = new Vector3(0, 0, -5).project(camera);

            expect(Math.sign(projected.x)).toBe(direction);
        },
    );

    it('uses the stationary finger as the anchor point', () => {
        const gesture: TouchCameraGesture = createGesture();

        const transform = gesture.updatePointer(2, { x: 0, y: 10 });

        expect(transform?.previousAnchor).toEqual({ x: 0, y: 0 });
        expect(transform?.anchor).toEqual({ x: 0, y: 0 });
    });

    it('normalizes rotation over the angular wraparound boundary', () => {
        const gesture: TouchCameraGesture = new TouchCameraGesture();
        gesture.addPointer(1, { x: 0, y: 0 });
        gesture.addPointer(2, { x: -20, y: 0.1 });

        const transform = gesture.updatePointer(2, { x: -20, y: -0.1 });

        expect(transform?.rotation).toBeCloseTo(0.01, 2);
    });

    it('calculates a combined translation, zoom, and rotation transform', () => {
        const gesture: TouchCameraGesture = createGesture();

        const transform = gesture.updatePointer(2, { x: 20, y: 10 });

        expect(transform?.midpoint).toEqual({ x: 10, y: 5 });
        expect(transform?.zoomRatio).toBeCloseTo(1 / Math.sqrt(5));
        expect(transform?.rotation).toBeCloseTo(Math.atan(0.5));
    });

    it('ignores zoom and rotation while pointers are too close', () => {
        const gesture: TouchCameraGesture = new TouchCameraGesture();
        gesture.addPointer(1, { x: 0, y: 0 });
        gesture.addPointer(2, { x: 2, y: 0 });

        const transform = gesture.updatePointer(2, { x: 0, y: 2 });

        expect(transform?.zoomRatio).toBe(1);
        expect(transform?.rotation).toBe(0);
    });

    it('keeps a stable pair when a third pointer is added', () => {
        const gesture: TouchCameraGesture = createGesture();
        gesture.addPointer(3, { x: 20, y: 0 });

        expect(gesture.updatePointer(3, { x: 30, y: 0 })).toBeNull();
        expect(gesture.updatePointer(1, { x: 4, y: 0 })).not.toBeNull();
    });
});

function createGesture(): TouchCameraGesture {
    const gesture: TouchCameraGesture = new TouchCameraGesture();
    gesture.addPointer(1, { x: 0, y: 0 });
    gesture.addPointer(2, { x: 10, y: 0 });
    return gesture;
}
