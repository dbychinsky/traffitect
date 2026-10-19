import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
    clampRoadEditorCameraPanDelta,
    getRoadEditorCameraPanDelta,
    getRoadEditorCameraPanDirection,
    getRoadEditorCameraPanDistance,
    getRoadEditorCameraPanVector,
    getRoadEditorCameraVelocity,
    registerRoadEditorCameraKeyboard,
} from './roadEditorCameraKeyboard';

describe('road editor camera keyboard', () => {
    it.each([
        ['ArrowLeft', 'left'],
        ['KeyA', 'left'],
        ['ArrowRight', 'right'],
        ['KeyD', 'right'],
        ['ArrowUp', 'forward'],
        ['KeyW', 'forward'],
        ['ArrowDown', 'backward'],
        ['KeyS', 'backward'],
    ])('maps %s to %s', (code, expected) => {
        const event = new KeyboardEvent('keydown', { code, key: code });

        expect(getRoadEditorCameraPanDirection(event)).toBe(expected);
    });

    it('normalizes diagonal aliases without double speed', () => {
        const vector = getRoadEditorCameraPanVector(
            new Set(['ArrowUp', 'KeyW', 'ArrowRight']),
        );

        expect(vector.x).toBeCloseTo(Math.SQRT1_2);
        expect(vector.z).toBeCloseTo(Math.SQRT1_2);
    });

    it('rejects editor shortcuts, modifiers, and editable targets', () => {
        expect(
            getRoadEditorCameraPanDirection(
                new KeyboardEvent('keydown', {
                    code: 'KeyW',
                    ctrlKey: true,
                    key: 'w',
                }),
            ),
        ).toBeUndefined();

        const input = document.createElement('input');
        document.body.append(input);
        const event = new KeyboardEvent('keydown', {
            code: 'KeyW',
            key: 'w',
        });
        input.dispatchEvent(event);
        expect(getRoadEditorCameraPanDirection(event)).toBeUndefined();
    });

    it('prevents scene scroll, preserves editable controls, and clears held keys', () => {
        const pressedKeys = new Set<string>();
        const unregister = registerRoadEditorCameraKeyboard(
            window,
            pressedKeys,
        );
        try {
            const arrowDown = new KeyboardEvent('keydown', {
                cancelable: true,
                code: 'ArrowDown',
                key: 'ArrowDown',
            });
            window.dispatchEvent(arrowDown);
            expect(arrowDown.defaultPrevented).toBe(true);
            expect(pressedKeys).toEqual(new Set(['ArrowDown']));

            window.dispatchEvent(
                new KeyboardEvent('keyup', {
                    code: 'ArrowDown',
                    key: 'ArrowDown',
                }),
            );
            expect(pressedKeys).toEqual(new Set());

            const input = document.createElement('input');
            document.body.append(input);
            const editableArrow = new KeyboardEvent('keydown', {
                bubbles: true,
                cancelable: true,
                code: 'ArrowUp',
                key: 'ArrowUp',
            });
            input.dispatchEvent(editableArrow);
            expect(editableArrow.defaultPrevented).toBe(false);
            expect(pressedKeys).toEqual(new Set());

            window.dispatchEvent(
                new KeyboardEvent('keydown', {
                    code: 'KeyW',
                    key: 'w',
                }),
            );
            expect(pressedKeys).toEqual(new Set(['KeyW']));
            window.dispatchEvent(new Event('blur'));
            expect(pressedKeys).toEqual(new Set());
        } finally {
            unregister();
        }
    });

    it('follows the camera-relative ground axes after azimuth rotation', () => {
        const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
        camera.position.set(10, 10, 10);
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld();

        const forward = getRoadEditorCameraPanDelta(camera, { x: 0, z: 1 }, 2);

        expect(forward.x).toBeCloseTo(-Math.SQRT1_2 * 2);
        expect(forward.z).toBeCloseTo(-Math.SQRT1_2 * 2);
    });

    it('keeps held movement equal across frame rates and clamps target bounds', () => {
        const thirtyFpsDistance = Array.from({ length: 30 }, () =>
            getRoadEditorCameraPanDistance(1 / 30),
        ).reduce((total, distance) => total + distance, 0);
        const sixtyFpsDistance = Array.from({ length: 60 }, () =>
            getRoadEditorCameraPanDistance(1 / 60),
        ).reduce((total, distance) => total + distance, 0);

        expect(thirtyFpsDistance).toBeCloseTo(sixtyFpsDistance);
        expect(
            clampRoadEditorCameraPanDelta(
                { x: 14, z: -13 },
                { x: 10, z: -10 },
                { minX: -14, maxX: 14, minZ: -13, maxZ: 13 },
            ),
        ).toEqual({ x: 0, z: 0 });
    });

    it('accelerates toward held speed and damps smoothly after release', () => {
        const firstFrame = getRoadEditorCameraVelocity(
            { x: 0, z: 0 },
            { x: 1, z: 0 },
            1 / 60,
        );
        let heldVelocity = firstFrame;
        for (let frame = 0; frame < 120; frame += 1) {
            heldVelocity = getRoadEditorCameraVelocity(
                heldVelocity,
                { x: 1, z: 0 },
                1 / 60,
            );
        }
        const releasedVelocity = getRoadEditorCameraVelocity(
            heldVelocity,
            { x: 0, z: 0 },
            1 / 60,
        );

        expect(firstFrame.x).toBeGreaterThan(0);
        expect(firstFrame.x).toBeLessThan(8);
        expect(heldVelocity.x).toBeCloseTo(8, 1);
        expect(releasedVelocity.x).toBeGreaterThan(0);
        expect(releasedVelocity.x).toBeLessThan(heldVelocity.x);
    });

    it('keeps smoothed travel close across 30 and 60 FPS', () => {
        const simulate = (deltaSeconds: number, frameCount: number): number => {
            let velocity = { x: 0, z: 0 };
            let distance = 0;
            for (let frame = 0; frame < frameCount; frame += 1) {
                velocity = getRoadEditorCameraVelocity(
                    velocity,
                    { x: 1, z: 0 },
                    deltaSeconds,
                );
                distance += velocity.x * deltaSeconds;
            }
            return distance;
        };

        expect(
            Math.abs(simulate(1 / 30, 30) - simulate(1 / 60, 60)),
        ).toBeLessThan(0.1);
    });
});
