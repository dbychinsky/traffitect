import {
    CameraControls,
    CameraControlsImpl,
    type CameraControls as CameraControlsApi,
} from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Box3, Vector3 } from 'three';
import { useEffect, useMemo, useRef, type ReactElement } from 'react';
import {
    approachValue,
    getCameraMovement,
    getCameraMoveSpeed,
    type CameraMovementKey,
} from './cameraMovement';
import {
    SCENE_CAMERA_BOUNDARY_MARGIN,
    SCENE_SURFACE_SIZE,
} from '#/scene/sceneConstants';

const MAX_FRAME_DELTA: number = 0.05;
const MOVEMENT_RESPONSE_TIME: number = 0.12;

const CAMERA_KEYS: ReadonlySet<CameraMovementKey> = new Set([
    'KeyW',
    'KeyS',
    'KeyA',
    'KeyD',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
]);

interface CameraVelocity {
    horizontal: number;
    forward: number;
}

export function MapCameraControls(): ReactElement {
    const controlsRef = useRef<CameraControlsApi>(null);
    const cameraBoundary = useMemo(() => {
        const boundaryHalfSize: number =
            SCENE_SURFACE_SIZE / 2 - SCENE_CAMERA_BOUNDARY_MARGIN;

        return new Box3(
            new Vector3(-boundaryHalfSize, -1, -boundaryHalfSize),
            new Vector3(boundaryHalfSize, 1, boundaryHalfSize),
        );
    }, []);
    const pressedKeys = useRef<Set<CameraMovementKey>>(new Set());
    const velocity = useRef<CameraVelocity>({ horizontal: 0, forward: 0 });
    const mouseButtons = useMemo(
        () => ({
            left: CameraControlsImpl.ACTION.NONE,
            middle: CameraControlsImpl.ACTION.ROTATE,
            right: CameraControlsImpl.ACTION.SCREEN_PAN,
            wheel: CameraControlsImpl.ACTION.DOLLY,
        }),
        [],
    );

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent): void => {
            if (!isCameraKey(event.code) || isEditableTarget(event.target)) {
                return;
            }

            event.preventDefault();
            pressedKeys.current.add(event.code);
        };
        const onKeyUp = (event: KeyboardEvent): void => {
            if (isCameraKey(event.code)) {
                pressedKeys.current.delete(event.code);
            }
        };
        const onWindowBlur = (): void => {
            pressedKeys.current.clear();
        };

        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);
        window.addEventListener('blur', onWindowBlur);

        return () => {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('keyup', onKeyUp);
            window.removeEventListener('blur', onWindowBlur);
        };
    }, []);

    useEffect(() => {
        controlsRef.current?.setBoundary(cameraBoundary);
    }, [cameraBoundary]);

    useFrame((_, delta) => {
        const controls = controlsRef.current;

        if (controls === null) {
            return;
        }

        const movement = getCameraMovement(pressedKeys.current);
        const speed = getCameraMoveSpeed(controls.distance);
        const response =
            1 -
            Math.exp(
                -Math.min(delta, MAX_FRAME_DELTA) / MOVEMENT_RESPONSE_TIME,
            );
        const targetHorizontal = movement.horizontal * speed;
        const targetForward = movement.forward * speed;

        velocity.current.horizontal = approachValue(
            velocity.current.horizontal,
            targetHorizontal,
            Math.abs(targetHorizontal - velocity.current.horizontal) * response,
        );
        velocity.current.forward = approachValue(
            velocity.current.forward,
            targetForward,
            Math.abs(targetForward - velocity.current.forward) * response,
        );

        const frameDelta: number = Math.min(delta, MAX_FRAME_DELTA);

        if (Math.abs(velocity.current.horizontal) > 0.001) {
            controls.truck(velocity.current.horizontal * frameDelta, 0, false);
        }

        if (Math.abs(velocity.current.forward) > 0.001) {
            controls.forward(velocity.current.forward * frameDelta, false);
        }
    });

    return (
        <CameraControls
            ref={controlsRef}
            makeDefault
            maxDistance={90}
            maxPolarAngle={0.95}
            boundaryFriction={0.15}
            minDistance={4}
            minPolarAngle={0.35}
            mouseButtons={mouseButtons}
            smoothTime={0.16}
            truckSpeed={1}
        />
    );
}

function isCameraKey(code: string): code is CameraMovementKey {
    return CAMERA_KEYS.has(code as CameraMovementKey);
}

function isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) {
        return false;
    }

    return (
        target.isContentEditable ||
        target.tagName === 'INPUT' ||
        target.tagName === 'SELECT' ||
        target.tagName === 'TEXTAREA'
    );
}
