import { fireEvent, render } from '@testing-library/react';
import { PerspectiveCamera } from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useThree } from '@react-three/fiber';
import { MapCameraControls } from '#/scene/camera/MapCameraControls';
import { useHudStore } from '#/state/hudStore';
import { useTouchGestureStore } from '#/state/touchGestureStore';

vi.mock('@react-three/fiber', () => ({
    useFrame: vi.fn(),
    useThree: vi.fn(),
}));

vi.mock('@react-three/drei', async (importOriginal) => {
    const original = await importOriginal<typeof import('@react-three/drei')>();
    return { ...original, CameraControls: () => null };
});

vi.mock('#/scene/input/useMobileTargeting', () => ({
    useMobileTargeting: () => false,
}));

describe('MapCameraControls junction touch ownership', () => {
    let canvas: HTMLCanvasElement;

    beforeEach(() => {
        canvas = document.createElement('canvas');
        canvas.setPointerCapture = vi.fn();
        const camera: PerspectiveCamera = new PerspectiveCamera();
        vi.mocked(useThree).mockReset();
        vi.mocked(useThree)
            .mockReturnValueOnce(camera)
            .mockReturnValueOnce(canvas);
        useHudStore.setState({ activeCategory: 'junctions' });
        useTouchGestureStore.setState({
            isActive: false,
            isEditorClickSuppressed: false,
            owner: 'idle',
        });
    });

    it('passes a junction tap to the scene and promotes a drag to the camera', () => {
        render(<MapCameraControls />);
        const scenePointerDown = vi.fn();
        const scenePointerUp = vi.fn();
        canvas.addEventListener('pointerdown', scenePointerDown);
        canvas.addEventListener('pointerup', scenePointerUp);

        fireTouch(canvas, 'pointerdown', 1, 100, 100);
        expect(useTouchGestureStore.getState().owner).toBe('editor-targeting');
        fireTouch(canvas, 'pointerup', 1, 100, 100);
        expect(scenePointerDown).toHaveBeenCalledTimes(1);
        expect(scenePointerUp).toHaveBeenCalledTimes(1);

        fireTouch(canvas, 'pointerdown', 2, 100, 100);
        fireTouch(canvas, 'pointermove', 2, 120, 100);
        expect(useTouchGestureStore.getState().owner).toBe('single-camera');
        expect(useTouchGestureStore.getState().isEditorClickSuppressed).toBe(
            true,
        );
        fireTouch(canvas, 'pointerup', 2, 120, 100);
        expect(scenePointerUp).toHaveBeenCalledTimes(1);
    });

    it('does not pass the end of a multi-touch gesture to the scene', () => {
        render(<MapCameraControls />);
        const scenePointerUp = vi.fn();
        canvas.addEventListener('pointerup', scenePointerUp);

        fireTouch(canvas, 'pointerdown', 1, 100, 100);
        fireTouch(canvas, 'pointerdown', 2, 120, 100);
        fireTouch(canvas, 'pointerup', 2, 120, 100);
        fireTouch(canvas, 'pointerup', 1, 100, 100);

        expect(scenePointerUp).not.toHaveBeenCalled();
        expect(useTouchGestureStore.getState().owner).toBe('idle');
    });

    it('handles rotation keys without intercepting text input', () => {
        render(<MapCameraControls />);
        expect(fireEvent.keyDown(window, { code: 'KeyQ' })).toBe(false);
        expect(fireEvent.keyDown(window, { code: 'KeyE' })).toBe(false);

        const input = document.createElement('input');
        document.body.append(input);
        expect(fireEvent.keyDown(input, { code: 'KeyQ' })).toBe(true);
        input.remove();
    });
});

function fireTouch(
    canvas: HTMLCanvasElement,
    type: string,
    pointerId: number,
    clientX: number,
    clientY: number,
): void {
    const event: Event = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(event, { pointerType: 'touch', pointerId, clientX, clientY });
    fireEvent(canvas, event);
}
