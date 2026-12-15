import {
    CameraControls,
    CameraControlsImpl,
    type CameraControls as CameraControlsApi,
} from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { Box3, Raycaster, Vector3, type Camera } from 'three';
import { MORNING_RUSH } from '#/gameplay/morningRush';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import {
    getScenarioCameraLookAt,
    getScenarioCameraMaximumDistance,
} from '#/scene/camera/scenarioCameraFraming';
import {
    useEffect,
    useMemo,
    useRef,
    type ReactElement,
    type RefObject,
} from 'react';
import {
    CAMERA_BOUNDARY_FRICTION,
    CAMERA_BOUNDARY_MARGIN,
    CAMERA_INITIAL_TARGET,
    CAMERA_KEYBOARD_ROTATION_SPEED,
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
    getCameraKeyboardRotation,
    getCameraMoveSpeed,
    type CameraMovementKey,
    type CameraMovementInput,
} from '#/scene/camera/cameraMovement';
import { SCENE_SURFACE_SIZE } from '#/scene/sceneConstants';
import {
    useCameraCommandStore,
    getCameraRotationDelta,
    type CameraCommandType,
} from '#/scene/camera/cameraCommandStore';
import {
    TouchCameraGesture,
    type TouchCameraPoint,
    type TouchCameraTransform,
} from '#/scene/camera/touchCameraGesture';
import {
    applyTouchCameraTransform,
    moveCameraForTouchAnchor,
} from '#/scene/camera/touchCameraTransform';
import type { RoadPoint } from '#/roads/model';
import { editorConstructionController } from '#/scene/input/editorConstructionController';
import {
    clearOffsetPointerTargetSnapshot,
    captureOffsetPointerTarget,
    restoreOffsetPointerTarget,
} from '#/scene/input/offsetPointerGestureProtection';
import { useTouchPointerPresentationStore } from '#/state/touchPointerPresentationStore';
import { useLaneConnectorStore } from '#/state/laneConnectorStore';
import { useApproachPriorityStore } from '#/state/approachPriorityStore';
import {
    TouchGestureOwnership,
    type TouchGestureOwner,
} from '#/scene/input/touchGestureOwnership';
import { useMobileTargeting } from '#/scene/input/useMobileTargeting';
import { useConstructionInputStore } from '#/state/constructionInputStore';
import { useTouchGestureStore } from '#/state/touchGestureStore';
import { useHudStore } from '#/state/hudStore';

const BUTTON_DOLLY_DISTANCE: number = 4;
const BUTTON_ROTATION_RADIANS: number = Math.PI / 12;
const BUTTON_TRUCK_DISTANCE: number = 4;
const SINGLE_TOUCH_PAN_THRESHOLD: number = 8;

const CAMERA_KEYS: ReadonlySet<CameraMovementKey> = new Set([
    'KeyW',
    'KeyS',
    'KeyA',
    'KeyD',
    'KeyQ',
    'KeyE',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
]);

interface CameraVelocity {
    horizontal: number;
    forward: number;
}

interface SingleCameraPointer {
    readonly id: number;
    readonly point: TouchCameraPoint;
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
    const lastCameraCommandId: RefObject<number> = useRef<number>(0);
    const lastScenarioCameraRevision: RefObject<number> = useRef<number>(0);
    const camera = useThree((state) => state.camera);
    const canvas: HTMLCanvasElement = useThree((state) => state.gl.domElement);
    const isMorningRush: boolean = useGameModeStore(
        (state) => state.mode === 'morning-rush',
    );
    const cameraAspectRatio: number = canvas.clientWidth / canvas.clientHeight;
    const maximumCameraDistance: number = isMorningRush
        ? getScenarioCameraMaximumDistance(cameraAspectRatio)
        : CAMERA_MAX_DISTANCE;
    const touchCameraGesture: RefObject<TouchCameraGesture> =
        useRef<TouchCameraGesture>(new TouchCameraGesture());
    const touchGestureOwnership: RefObject<TouchGestureOwnership> =
        useRef<TouchGestureOwnership>(new TouchGestureOwnership());
    const touchRaycaster: RefObject<Raycaster> = useRef<Raycaster>(
        new Raycaster(),
    );
    const singleCameraPointer: RefObject<SingleCameraPointer | null> =
        useRef<SingleCameraPointer | null>(null);
    const editorTargetingPointer: RefObject<SingleCameraPointer | null> =
        useRef<SingleCameraPointer | null>(null);
    const constructionMode = useConstructionInputStore((state) => state.mode);
    const isLaneConnectorActive = useLaneConnectorStore(
        (state) => state.isActive,
    );
    const isApproachPriorityActive = useApproachPriorityStore(
        (state) => state.isActive,
    );
    const isMobileTargetingActive: boolean = useMobileTargeting();
    const isJunctionSelectionActive: boolean = useHudStore(
        (state) => state.activeCategory === 'junctions',
    );
    const isOffsetTargeting: boolean =
        isMobileTargetingActive && constructionMode === 'offset-pointer';
    const canTargetEditor: boolean =
        isOffsetTargeting ||
        isLaneConnectorActive ||
        isApproachPriorityActive ||
        isJunctionSelectionActive;
    const canPanFromEditorTool: boolean =
        isLaneConnectorActive ||
        isApproachPriorityActive ||
        (isJunctionSelectionActive && !isOffsetTargeting);
    const isOffsetTargetingRef: RefObject<boolean> =
        useRef<boolean>(isOffsetTargeting);
    const canTargetEditorRef: RefObject<boolean> =
        useRef<boolean>(canTargetEditor);
    const canPanFromEditorToolRef: RefObject<boolean> =
        useRef<boolean>(canPanFromEditorTool);
    const mouseButtons: { left: 0; middle: 1; right: 4; wheel: 16 } = useMemo(
        () => ({
            left: CameraControlsImpl.ACTION.NONE,
            middle: CameraControlsImpl.ACTION.ROTATE,
            right: CameraControlsImpl.ACTION.SCREEN_PAN,
            wheel: CameraControlsImpl.ACTION.DOLLY,
        }),
        [],
    );

    useEffect(() => {
        isOffsetTargetingRef.current = isOffsetTargeting;
        canTargetEditorRef.current = canTargetEditor;
        canPanFromEditorToolRef.current = canPanFromEditorTool;
    }, [canPanFromEditorTool, canTargetEditor, isOffsetTargeting]);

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
        camera.lookAt(...CAMERA_INITIAL_TARGET);
        camera.updateMatrixWorld();
        controlsRef.current?.setLookAt(
            camera.position.x,
            camera.position.y,
            camera.position.z,
            ...CAMERA_INITIAL_TARGET,
            false,
        );
    }, [camera]);

    useEffect(() => {
        function onPointerDown(event: PointerEvent): void {
            useTouchGestureStore.getState().clearEditorClickSuppression();
            if (event.pointerType !== 'touch') {
                return;
            }

            const previousOwner: TouchGestureOwner =
                touchGestureOwnership.current.getOwner();
            if (previousOwner === 'idle' && isOffsetTargetingRef.current) {
                captureOffsetPointerTarget();
            }

            const point: TouchCameraPoint = getTouchPoint(event);
            touchCameraGesture.current.addPointer(event.pointerId, point);
            const owner: TouchGestureOwner =
                touchGestureOwnership.current.begin(
                    event.pointerId,
                    canTargetEditorRef.current,
                );
            synchronizeTouchGestureOwner(owner);

            if (
                owner === 'editor-targeting' &&
                canPanFromEditorToolRef.current
            ) {
                editorTargetingPointer.current = {
                    id: event.pointerId,
                    point,
                };
            } else {
                editorTargetingPointer.current = null;
            }

            if (
                previousOwner === 'editor-targeting' &&
                owner === 'multi-camera'
            ) {
                restoreOffsetPointerTargetAndPreview();
            }

            if (owner === 'editor-targeting') {
                return;
            }

            captureTouchPointer(canvas, event.pointerId);
            if (owner === 'single-camera') {
                singleCameraPointer.current = {
                    id: event.pointerId,
                    point,
                };
            }
            blockEditorTouchEvent(event);
        }

        function onPointerMove(event: PointerEvent): void {
            if (
                event.pointerType !== 'touch' ||
                !touchGestureOwnership.current.hasPointer(event.pointerId)
            ) {
                return;
            }

            const point: TouchCameraPoint = getTouchPoint(event);
            const transform: TouchCameraTransform | null =
                touchCameraGesture.current.updatePointer(
                    event.pointerId,
                    point,
                );
            let owner: TouchGestureOwner =
                touchGestureOwnership.current.getOwner();

            if (
                owner === 'editor-targeting' &&
                editorTargetingPointer.current?.id === event.pointerId &&
                hasExceededSingleTouchPanThreshold(
                    editorTargetingPointer.current.point,
                    point,
                )
            ) {
                owner =
                    touchGestureOwnership.current.promoteEditorTargetingToCamera(
                        event.pointerId,
                    );
                if (owner === 'single-camera') {
                    singleCameraPointer.current =
                        editorTargetingPointer.current;
                    editorTargetingPointer.current = null;
                    synchronizeTouchGestureOwner(owner);
                    captureTouchPointer(canvas, event.pointerId);
                    useTouchGestureStore.getState().markEditorClickSuppressed();
                }
            }

            if (owner === 'single-camera') {
                updateSinglePointerCamera(
                    controlsRef.current,
                    camera,
                    canvas,
                    touchRaycaster.current,
                    singleCameraPointer,
                    event.pointerId,
                    point,
                );
                blockEditorTouchEvent(event);
                return;
            }

            if (owner === 'multi-camera' && transform !== null) {
                applyTouchCameraTransform(
                    controlsRef.current,
                    camera,
                    canvas,
                    touchRaycaster.current,
                    transform,
                );
            }
            if (owner !== 'editor-targeting') {
                blockEditorTouchEvent(event);
            }
        }

        function finishPointer(event: PointerEvent): void {
            if (
                event.pointerType !== 'touch' ||
                !touchGestureOwnership.current.hasPointer(event.pointerId)
            ) {
                return;
            }

            const previousOwner: TouchGestureOwner =
                touchGestureOwnership.current.getOwner();
            if (editorTargetingPointer.current?.id === event.pointerId) {
                editorTargetingPointer.current = null;
            }
            touchCameraGesture.current.removePointer(event.pointerId);
            const owner: TouchGestureOwner = touchGestureOwnership.current.end(
                event.pointerId,
            );
            synchronizeTouchGestureOwner(owner);
            if (singleCameraPointer.current?.id === event.pointerId) {
                singleCameraPointer.current = null;
            }

            if (owner === 'idle') {
                clearOffsetPointerTargetSnapshot();
            }

            if (previousOwner !== 'editor-targeting') {
                blockEditorTouchEvent(event);
            }
        }

        function resetTouchCameraGesture(): void {
            const previousOwner: TouchGestureOwner =
                touchGestureOwnership.current.getOwner();
            if (
                previousOwner === 'multi-camera' ||
                previousOwner === 'waiting-for-release'
            ) {
                restoreOffsetPointerTargetAndPreview();
            }
            touchCameraGesture.current.reset();
            touchGestureOwnership.current.reset();
            singleCameraPointer.current = null;
            editorTargetingPointer.current = null;
            clearOffsetPointerTargetSnapshot();
            synchronizeTouchGestureOwner('idle');
        }

        function onLostPointerCapture(event: PointerEvent): void {
            if (
                event.pointerType === 'touch' &&
                touchGestureOwnership.current.hasPointer(event.pointerId)
            ) {
                resetTouchCameraGesture();
            }
        }

        canvas.addEventListener('pointerdown', onPointerDown, true);
        canvas.addEventListener('pointermove', onPointerMove, true);
        canvas.addEventListener('pointerup', finishPointer, true);
        canvas.addEventListener('pointercancel', finishPointer, true);
        canvas.addEventListener(
            'lostpointercapture',
            onLostPointerCapture,
            true,
        );
        window.addEventListener('blur', resetTouchCameraGesture);
        window.addEventListener('orientationchange', resetTouchCameraGesture);
        window.addEventListener('resize', resetTouchCameraGesture);

        return () => {
            resetTouchCameraGesture();
            canvas.removeEventListener('pointerdown', onPointerDown, true);
            canvas.removeEventListener('pointermove', onPointerMove, true);
            canvas.removeEventListener('pointerup', finishPointer, true);
            canvas.removeEventListener('pointercancel', finishPointer, true);
            canvas.removeEventListener(
                'lostpointercapture',
                onLostPointerCapture,
                true,
            );
            window.removeEventListener('blur', resetTouchCameraGesture);
            window.removeEventListener(
                'orientationchange',
                resetTouchCameraGesture,
            );
            window.removeEventListener('resize', resetTouchCameraGesture);
        };
    }, [camera, canvas]);

    useFrame((_, delta) => {
        const controls: CameraControlsImpl | null = controlsRef.current;

        if (controls === null) {
            return;
        }
        const cameraRevision: number =
            useGameModeStore.getState().cameraRevision;
        if (cameraRevision !== lastScenarioCameraRevision.current) {
            lastScenarioCameraRevision.current = cameraRevision;
            const { position, target } = MORNING_RUSH.initialCamera;
            const lookAt = getScenarioCameraLookAt(
                canvas.clientWidth / canvas.clientHeight,
                position,
                target,
            );
            void controls.setLookAt(
                ...lookAt.position,
                ...lookAt.target,
                false,
            );
        }
        applyPendingCameraCommand(controls, lastCameraCommandId);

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

        const rotation: number = getCameraKeyboardRotation(pressedKeys.current);
        if (rotation !== 0) {
            void controls.rotate(
                rotation * CAMERA_KEYBOARD_ROTATION_SPEED * frameDelta,
                0,
                false,
            );
        }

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
            maxDistance={maximumCameraDistance}
            maxPolarAngle={CAMERA_MAX_POLAR_ANGLE}
            boundaryFriction={CAMERA_BOUNDARY_FRICTION}
            minDistance={CAMERA_MIN_DISTANCE}
            minPolarAngle={CAMERA_MIN_POLAR_ANGLE}
            mouseButtons={mouseButtons}
            smoothTime={CAMERA_SMOOTH_TIME}
            touches={{
                one: CameraControlsImpl.ACTION.NONE,
                two: CameraControlsImpl.ACTION.NONE,
                three: CameraControlsImpl.ACTION.NONE,
            }}
            truckSpeed={CAMERA_TRUCK_SPEED}
        />
    );
}

function isCameraKey(code: string): code is CameraMovementKey {
    return CAMERA_KEYS.has(code as CameraMovementKey);
}

function applyCameraCommand(
    controls: CameraControlsImpl,
    commandType: CameraCommandType,
): void {
    if (commandType === 'zoom-in') {
        void controls.dolly(BUTTON_DOLLY_DISTANCE, true);
        return;
    }
    if (commandType === 'zoom-out') {
        void controls.dolly(-BUTTON_DOLLY_DISTANCE, true);
        return;
    }
    if (commandType === 'rotate-left' || commandType === 'rotate-right') {
        const rotation: number = getCameraRotationDelta(
            commandType,
            BUTTON_ROTATION_RADIANS,
        );
        void controls.rotate(rotation, 0, true);
        return;
    }
    if (commandType === 'pan-left' || commandType === 'pan-right') {
        const distance: number =
            commandType === 'pan-left'
                ? -BUTTON_TRUCK_DISTANCE
                : BUTTON_TRUCK_DISTANCE;
        void controls.truck(distance, 0, true);
        return;
    }

    const distance: number =
        commandType === 'pan-up'
            ? BUTTON_TRUCK_DISTANCE
            : -BUTTON_TRUCK_DISTANCE;
    void controls.forward(distance, true);
}

function applyPendingCameraCommand(
    controls: CameraControlsImpl,
    lastCommandId: RefObject<number>,
): void {
    const command = useCameraCommandStore.getState().command;

    if (command === null || command.id <= lastCommandId.current) {
        return;
    }

    lastCommandId.current = command.id;
    applyCameraCommand(controls, command.type);
}

function synchronizeTouchGestureOwner(owner: TouchGestureOwner): void {
    useTouchGestureStore.getState().setOwner(owner);
}

function restoreOffsetPointerTargetAndPreview(): void {
    const target: RoadPoint | null = restoreOffsetPointerTarget();

    if (target === null) {
        useTouchPointerPresentationStore.getState().clearTargetPoint();
        return;
    }

    useTouchPointerPresentationStore.getState().setTargetPoint(target);
    editorConstructionController.preview(target, true);
}

function getTouchPoint(event: PointerEvent): TouchCameraPoint {
    return { x: event.clientX, y: event.clientY };
}

function blockEditorTouchEvent(event: PointerEvent): void {
    event.preventDefault();
    event.stopImmediatePropagation();
}

function hasExceededSingleTouchPanThreshold(
    startPoint: TouchCameraPoint,
    currentPoint: TouchCameraPoint,
): boolean {
    const movementX: number = currentPoint.x - startPoint.x;
    const movementY: number = currentPoint.y - startPoint.y;

    return (
        movementX * movementX + movementY * movementY >
        SINGLE_TOUCH_PAN_THRESHOLD ** 2
    );
}

function captureTouchPointer(
    canvas: HTMLCanvasElement,
    pointerId: number,
): void {
    try {
        canvas.setPointerCapture(pointerId);
    } catch (error) {
        if (
            !(error instanceof DOMException) ||
            error.name !== 'NotFoundError'
        ) {
            throw error;
        }
    }
}

function updateSinglePointerCamera(
    controls: CameraControlsImpl | null,
    camera: Camera,
    canvas: HTMLCanvasElement,
    raycaster: Raycaster,
    activePointer: RefObject<SingleCameraPointer | null>,
    pointerId: number,
    point: TouchCameraPoint,
): void {
    if (controls === null || activePointer.current?.id !== pointerId) {
        return;
    }

    moveCameraForTouchAnchor(
        controls,
        camera,
        canvas,
        raycaster,
        activePointer.current.point,
        point,
    );
    activePointer.current = { id: pointerId, point };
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
