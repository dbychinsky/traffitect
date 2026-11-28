import {
    CameraControls,
    CameraControlsImpl,
    type CameraControls as CameraControlsApi,
} from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { Box3, Vector3 } from 'three';
import {
    useEffect,
    useMemo,
    useRef,
    type ComponentProps,
    type ReactElement,
    type RefObject,
} from 'react';
import {
    CAMERA_BOUNDARY_FRICTION,
    CAMERA_BOUNDARY_MARGIN,
    CAMERA_MAX_DISTANCE,
    CAMERA_MAX_FRAME_DELTA,
    CAMERA_MAX_POLAR_ANGLE,
    CAMERA_MIN_DISTANCE,
    CAMERA_MIN_POLAR_ANGLE,
    CAMERA_MOVEMENT_RESPONSE_TIME,
    CAMERA_SMOOTH_TIME,
    CAMERA_TRUCK_SPEED,
} from '#/scene/camera/cameraConstants';
import {
    approachValue,
    getCameraMovement,
    getCameraMoveSpeed,
    type CameraMovementKey,
    type CameraMovementInput,
} from '#/scene/camera/cameraMovement';
import { SCENE_SURFACE_SIZE } from '#/scene/sceneConstants';
import {
    useCameraCommandStore,
    type CameraCommand,
} from '#/scene/camera/cameraCommandStore';
import { TwoFingerRotation } from '#/scene/camera/twoFingerRotation';
import { useMobileTargeting } from '#/scene/input/useMobileTargeting';
import { useConstructionInputStore } from '#/state/constructionInputStore';

const BUTTON_DOLLY_DISTANCE: number = 4;
const BUTTON_ROTATION_RADIANS: number = Math.PI / 12;
const BUTTON_TRUCK_DISTANCE: number = 4;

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

/**
 * Provides map camera controls within the bounds of the scene.
 */
export function MapCameraControls(): ReactElement {
    const controlsRef: RefObject<CameraControlsImpl | null> =
        useRef<CameraControlsApi>(null);
    const cameraBoundary: Box3 = useMemo(() => {
        const boundaryHalfSize: number =
            SCENE_SURFACE_SIZE / 2 - CAMERA_BOUNDARY_MARGIN;

        return new Box3(
            new Vector3(-boundaryHalfSize, -1, -boundaryHalfSize),
            new Vector3(boundaryHalfSize, 1, boundaryHalfSize),
        );
    }, []);
    const pressedKeys: RefObject<Set<CameraMovementKey>> = useRef<
        Set<CameraMovementKey>
    >(new Set());
    const velocity: RefObject<CameraVelocity> = useRef<CameraVelocity>({
        horizontal: 0,
        forward: 0,
    });
    const command: CameraCommand | null = useCameraCommandStore(
        (state) => state.command,
    );
    const canvas: HTMLCanvasElement = useThree((state) => state.gl.domElement);
    const touchRotation: RefObject<TwoFingerRotation> =
        useRef<TwoFingerRotation>(new TwoFingerRotation());
    const constructionMode = useConstructionInputStore((state) => state.mode);
    const isMobileTargetingActive: boolean = useMobileTargeting();
    const mouseButtons: { left: 0; middle: 1; right: 4; wheel: 16 } = useMemo(
        () => ({
            left: CameraControlsImpl.ACTION.NONE,
            middle: CameraControlsImpl.ACTION.ROTATE,
            right: CameraControlsImpl.ACTION.SCREEN_PAN,
            wheel: CameraControlsImpl.ACTION.DOLLY,
        }),
        [],
    );
    const touches = useMemo<
        NonNullable<ComponentProps<typeof CameraControls>['touches']>
    >(
        () => ({
            one:
                isMobileTargetingActive && constructionMode === 'offset-pointer'
                    ? CameraControlsImpl.ACTION.NONE
                    : CameraControlsImpl.ACTION.TOUCH_TRUCK,
            two: CameraControlsImpl.ACTION.TOUCH_DOLLY_TRUCK,
            three: CameraControlsImpl.ACTION.TOUCH_DOLLY_TRUCK,
        }),
        [constructionMode, isMobileTargetingActive],
    );

    useEffect(() => {
        const onKeyDown: (event: KeyboardEvent) => void = (
            event: KeyboardEvent,
        ): void => {
            if (!isCameraKey(event.code) || isEditableTarget(event.target)) {
                return;
            }

            event.preventDefault();
            pressedKeys.current.add(event.code);
        };
        const onKeyUp: (event: KeyboardEvent) => void = (
            event: KeyboardEvent,
        ): void => {
            if (isCameraKey(event.code)) {
                pressedKeys.current.delete(event.code);
            }
        };
        const onWindowBlur: () => void = (): void => {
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

    useEffect(() => {
        function addTouchPointer(event: PointerEvent): void {
            if (event.pointerType === 'touch') {
                touchRotation.current.addPointer(event.pointerId, {
                    x: event.clientX,
                    y: event.clientY,
                });
            }
        }

        function rotateForTouchMove(event: PointerEvent): void {
            if (event.pointerType !== 'touch') {
                return;
            }

            const rotation: number = touchRotation.current.updatePointer(
                event.pointerId,
                { x: event.clientX, y: event.clientY },
            );
            if (rotation !== 0) {
                controlsRef.current?.rotate(-rotation, 0, false);
            }
        }

        function removeTouchPointer(event: PointerEvent): void {
            if (event.pointerType === 'touch') {
                touchRotation.current.removePointer(event.pointerId);
            }
        }

        function resetTouchRotation(): void {
            touchRotation.current.reset();
        }

        canvas.addEventListener('pointerdown', addTouchPointer);
        canvas.addEventListener('pointermove', rotateForTouchMove);
        canvas.addEventListener('pointerup', removeTouchPointer);
        canvas.addEventListener('pointercancel', removeTouchPointer);
        window.addEventListener('blur', resetTouchRotation);
        window.addEventListener('orientationchange', resetTouchRotation);

        return () => {
            canvas.removeEventListener('pointerdown', addTouchPointer);
            canvas.removeEventListener('pointermove', rotateForTouchMove);
            canvas.removeEventListener('pointerup', removeTouchPointer);
            canvas.removeEventListener('pointercancel', removeTouchPointer);
            window.removeEventListener('blur', resetTouchRotation);
            window.removeEventListener('orientationchange', resetTouchRotation);
        };
    }, [canvas, touchRotation]);

    useEffect(() => {
        const controls: CameraControlsImpl | null = controlsRef.current;

        if (command === null || controls === null) {
            return;
        }

        if (command.type === 'zoom-in') {
            controls.dolly(BUTTON_DOLLY_DISTANCE, true);
            return;
        }
        if (command.type === 'zoom-out') {
            controls.dolly(-BUTTON_DOLLY_DISTANCE, true);
            return;
        }
        if (command.type === 'rotate-left') {
            controls.rotate(BUTTON_ROTATION_RADIANS, 0, true);
            return;
        }
        if (command.type === 'rotate-right') {
            controls.rotate(-BUTTON_ROTATION_RADIANS, 0, true);
            return;
        }
        if (command.type === 'pan-left') {
            controls.truck(-BUTTON_TRUCK_DISTANCE, 0, true);
            return;
        }
        if (command.type === 'pan-right') {
            controls.truck(BUTTON_TRUCK_DISTANCE, 0, true);
            return;
        }
        if (command.type === 'pan-up') {
            controls.forward(BUTTON_TRUCK_DISTANCE, true);
            return;
        }

        controls.forward(-BUTTON_TRUCK_DISTANCE, true);
    }, [command]);

    useFrame((_, delta) => {
        const controls: CameraControlsImpl | null = controlsRef.current;

        if (controls === null) {
            return;
        }

        const movement: CameraMovementInput = getCameraMovement(
            pressedKeys.current,
        );
        const speed: number = getCameraMoveSpeed(controls.distance);
        const response: number =
            1 -
            Math.exp(
                -Math.min(delta, CAMERA_MAX_FRAME_DELTA) /
                    CAMERA_MOVEMENT_RESPONSE_TIME,
            );
        const targetHorizontal: number = movement.horizontal * speed;
        const targetForward: number = movement.forward * speed;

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

        const frameDelta: number = Math.min(delta, CAMERA_MAX_FRAME_DELTA);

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
            maxDistance={CAMERA_MAX_DISTANCE}
            maxPolarAngle={CAMERA_MAX_POLAR_ANGLE}
            boundaryFriction={CAMERA_BOUNDARY_FRICTION}
            minDistance={CAMERA_MIN_DISTANCE}
            minPolarAngle={CAMERA_MIN_POLAR_ANGLE}
            mouseButtons={mouseButtons}
            smoothTime={CAMERA_SMOOTH_TIME}
            touches={touches}
            truckSpeed={CAMERA_TRUCK_SPEED}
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
