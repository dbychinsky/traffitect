import { CameraControlsImpl } from '@react-three/drei';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { applyTouchCameraTransform } from '#/scene/camera/touchCameraTransform';
import { projectScreenPointToRoad } from '#/scene/input/touchConstructionProjection';
import type { TouchCameraTransform } from '#/scene/camera/touchCameraGesture';

describe('touch camera transform', () => {
    it.each([0.4, -0.4])(
        'keeps the point under the crosshair fixed during rotation (%s)',
        (rotation) => {
            const { camera, canvas, controls, raycaster } = createCamera();
            const before = projectScreenPointToRoad(
                camera,
                canvas,
                195,
                422,
                raycaster,
            );
            const transform: TouchCameraTransform = {
                anchor: { x: 100, y: 200 },
                midpoint: { x: 130, y: 200 },
                previousAnchor: { x: 100, y: 200 },
                previousMidpoint: { x: 130, y: 200 },
                rotation,
                zoomRatio: 1,
            };

            applyTouchCameraTransform(
                controls,
                camera,
                canvas,
                raycaster,
                transform,
            );
            const after = projectScreenPointToRoad(
                camera,
                canvas,
                195,
                422,
                raycaster,
            );

            expect(before).not.toBeNull();
            expect(after?.x).toBeCloseTo(before?.x ?? Infinity, 5);
            expect(after?.z).toBeCloseTo(before?.z ?? Infinity, 5);
            expect(controls.azimuthAngle).not.toBeCloseTo(
                Math.atan2(16, 24),
                3,
            );
        },
    );

    it('preserves two-finger pan and zoom independently of rotation', () => {
        const { camera, canvas, controls, raycaster } = createCamera();
        const before = projectScreenPointToRoad(
            camera,
            canvas,
            195,
            422,
            raycaster,
        );
        const initialDistance: number = controls.distance;

        applyTouchCameraTransform(controls, camera, canvas, raycaster, {
            anchor: { x: 130, y: 220 },
            midpoint: { x: 130, y: 220 },
            previousAnchor: { x: 100, y: 200 },
            previousMidpoint: { x: 100, y: 200 },
            rotation: 0,
            zoomRatio: 0.8,
        });
        const after = projectScreenPointToRoad(
            camera,
            canvas,
            195,
            422,
            raycaster,
        );

        expect(controls.distance).toBeCloseTo(initialDistance * 0.8);
        expect(before).not.toEqual(after);
    });
});

function createCamera(): {
    readonly camera: THREE.PerspectiveCamera;
    readonly canvas: HTMLCanvasElement;
    readonly controls: CameraControlsImpl;
    readonly raycaster: THREE.Raycaster;
} {
    CameraControlsImpl.install({ THREE });
    const camera = new THREE.PerspectiveCamera(45, 390 / 844, 0.1, 1000);
    camera.position.set(16, 40, 24);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const canvas: HTMLCanvasElement = document.createElement('canvas');
    canvas.getBoundingClientRect = () => new DOMRect(0, 0, 390, 844);
    const controls = new CameraControlsImpl(camera);
    void controls.setLookAt(16, 40, 24, 0, 0, 0, false);
    controls.update(0);
    return { camera, canvas, controls, raycaster: new THREE.Raycaster() };
}
