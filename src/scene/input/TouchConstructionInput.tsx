import { CameraControlsImpl } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import {
    useCallback,
    useEffect,
    useRef,
    type ReactElement,
    type RefObject,
} from 'react';
import { EventDispatcher, Raycaster, Vector3, type Camera } from 'three';
import { type RoadPoint } from '#/roads/model';
import { CAMERA_INITIAL_TARGET } from '#/scene/camera/cameraConstants';
import {
    getTouchConstructionPoint,
    setTouchConstructionPoint,
} from '#/scene/input/fixedCrosshairPosition';
import { editorConstructionController } from '#/scene/input/editorConstructionController';
import {
    projectRoadPointToScreen,
    projectScreenPointToRoad,
} from '#/scene/input/touchConstructionProjection';
import { useMobileTargeting } from '#/scene/input/useMobileTargeting';
import { useConstructionInputStore } from '#/state/constructionInputStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import {
    useTouchPointerPresentationStore,
    type TouchScreenPoint,
} from '#/state/touchPointerPresentationStore';
import { useTouchGestureStore } from '#/state/touchGestureStore';

const PREVIEW_VALIDATION_INTERVAL_MS: number = 80;
const SCREEN_POINT_EPSILON: number = 0.1;

/**
 * Adapts touch coordinates to semantic construction actions.
 *
 * A release never confirms a point. The HUD owns confirmation so a construction
 * gesture cannot also create a road segment accidentally.
 */
export function TouchConstructionInput(): ReactElement | null {
    const camera: Camera = useThree((state) => state.camera);
    const cameraControls: EventDispatcher | null = useThree(
        (state) => state.controls,
    );
    const canvas: HTMLCanvasElement = useThree((state) => state.gl.domElement);
    const constructionMode = useConstructionInputStore((state) => state.mode);
    const offsetDistance: number = useConstructionInputStore(
        (state) => state.offsetDistance,
    );
    const raycaster: RefObject<Raycaster> = useRef<Raycaster>(new Raycaster());
    const activePointerId: RefObject<number | null> = useRef<number | null>(
        null,
    );
    const lastValidatedAt: RefObject<number> = useRef<number>(0);
    const latestCrosshairPoint: RefObject<RoadPoint | null> =
        useRef<RoadPoint | null>(null);
    const isMobileTargetingActive: boolean = useMobileTargeting();
    const updatePreview = useCallback((point: RoadPoint): void => {
        if (useRoadEditorStore.getState().draft === null) {
            return;
        }

        const now: number = performance.now();
        const shouldValidate: boolean =
            now - lastValidatedAt.current >= PREVIEW_VALIDATION_INTERVAL_MS;

        if (shouldValidate) {
            lastValidatedAt.current = now;
        }
        editorConstructionController.preview(point, shouldValidate);
    }, []);
    const initializeOffsetTarget = useCallback(
        (
            activeCameraControls: EventDispatcher | null = cameraControls,
        ): void => {
            if (
                !isMobileTargetingActive ||
                constructionMode !== 'offset-pointer' ||
                getTouchConstructionPoint() !== null
            ) {
                return;
            }

            const bounds: DOMRect = canvas.getBoundingClientRect();
            const point: RoadPoint | null = resolveInitialTargetPoint(
                camera,
                canvas,
                activeCameraControls,
                bounds.left + bounds.width / 2,
                bounds.top + bounds.height / 2,
                raycaster.current,
            );

            if (point === null) {
                return;
            }

            setTouchConstructionPoint(point);
            useTouchPointerPresentationStore.getState().setTargetPoint(point);
            useTouchPointerPresentationStore.getState().setScreenPoint({
                x: bounds.left + bounds.width / 2,
                y: bounds.top + bounds.height / 2 + offsetDistance,
            });
            updatePreview(point);
        },
        [
            camera,
            canvas,
            cameraControls,
            constructionMode,
            isMobileTargetingActive,
            offsetDistance,
            updatePreview,
        ],
    );

    useEffect(() => {
        if (isMobileTargetingActive) {
            return;
        }
        setTouchConstructionPoint(null);
        useTouchPointerPresentationStore.getState().clearScreenPoint();
        useTouchPointerPresentationStore.getState().clearTargetPoint();
    }, [isMobileTargetingActive]);

    useEffect(() => {
        initializeOffsetTarget();
    }, [initializeOffsetTarget]);

    useEffect(() => {
        function updateOffsetPreview(event: PointerEvent): void {
            useTouchPointerPresentationStore.getState().setScreenPoint({
                x: event.clientX,
                y: event.clientY,
            });
            const point: RoadPoint | null = projectScreenPointToRoad(
                camera,
                canvas,
                event.clientX,
                event.clientY - offsetDistance,
                raycaster.current,
            );

            if (point === null) {
                return;
            }

            setTouchConstructionPoint(point);
            useTouchPointerPresentationStore.getState().setTargetPoint(point);
            updatePreview(point);
        }

        function onPointerDown(event: PointerEvent): void {
            if (
                event.pointerType !== 'touch' ||
                constructionMode !== 'offset-pointer' ||
                !isMobileTargetingActive
            ) {
                return;
            }

            const owner = useTouchGestureStore.getState().owner;
            if (owner === 'idle') {
                activePointerId.current = null;
            }

            if (
                owner !== 'editor-targeting' ||
                activePointerId.current !== null
            ) {
                return;
            }

            activePointerId.current = event.pointerId;
            captureEditorPointer(canvas, event.pointerId);
            event.preventDefault();
            event.stopPropagation();
            updateOffsetPreview(event);
        }

        function onPointerMove(event: PointerEvent): void {
            if (
                activePointerId.current !== event.pointerId ||
                useTouchGestureStore.getState().owner !== 'editor-targeting'
            ) {
                return;
            }

            event.preventDefault();
            event.stopPropagation();
            updateOffsetPreview(event);
        }

        function finishPointer(event: PointerEvent): void {
            if (activePointerId.current !== event.pointerId) {
                return;
            }

            if (canvas.hasPointerCapture(event.pointerId)) {
                canvas.releasePointerCapture(event.pointerId);
            }
            activePointerId.current = null;
        }

        canvas.addEventListener('pointerdown', onPointerDown, true);
        canvas.addEventListener('pointermove', onPointerMove, true);
        canvas.addEventListener('pointerup', finishPointer, true);
        canvas.addEventListener('pointercancel', finishPointer, true);
        canvas.addEventListener('lostpointercapture', finishPointer, true);

        return () => {
            canvas.removeEventListener('pointerdown', onPointerDown, true);
            canvas.removeEventListener('pointermove', onPointerMove, true);
            canvas.removeEventListener('pointerup', finishPointer, true);
            canvas.removeEventListener('pointercancel', finishPointer, true);
            canvas.removeEventListener(
                'lostpointercapture',
                finishPointer,
                true,
            );
            activePointerId.current = null;
        };
    }, [
        camera,
        canvas,
        constructionMode,
        isMobileTargetingActive,
        offsetDistance,
        updatePreview,
    ]);

    useEffect(() => {
        function clearGesture(): void {
            activePointerId.current = null;
        }

        window.addEventListener('blur', clearGesture);
        window.addEventListener('orientationchange', clearGesture);
        window.addEventListener('resize', clearGesture);

        return () => {
            window.removeEventListener('blur', clearGesture);
            window.removeEventListener('orientationchange', clearGesture);
            window.removeEventListener('resize', clearGesture);
        };
    }, []);

    useFrame((state) => {
        if (isMobileTargetingActive && constructionMode === 'offset-pointer') {
            const owner = useTouchGestureStore.getState().owner;
            if (owner !== 'multi-camera' && owner !== 'waiting-for-release') {
                initializeOffsetTarget(state.controls);
            }
            updateOffsetPointerForCameraNavigation(
                camera,
                canvas,
                offsetDistance,
            );
            return;
        }

        if (
            !isMobileTargetingActive ||
            constructionMode !== 'fixed-crosshair'
        ) {
            return;
        }

        const bounds: DOMRect = canvas.getBoundingClientRect();
        const point: RoadPoint | null = resolveInitialTargetPoint(
            camera,
            canvas,
            state.controls,
            bounds.left + bounds.width / 2,
            bounds.top + bounds.height / 2,
            raycaster.current,
        );

        if (
            point === null ||
            areSamePoint(point, latestCrosshairPoint.current)
        ) {
            return;
        }

        latestCrosshairPoint.current = point;
        setTouchConstructionPoint(point);
        useTouchPointerPresentationStore.getState().setTargetPoint(point);
        updatePreview(point);
    });

    return null;
}

function updateOffsetPointerForCameraNavigation(
    camera: Camera,
    canvas: HTMLCanvasElement,
    offsetDistance: number,
): void {
    const point: RoadPoint | null = getTouchConstructionPoint();

    if (point === null) {
        return;
    }

    const screenPoint: TouchScreenPoint | null = projectRoadPointToScreen(
        camera,
        canvas,
        point,
    );

    const pointerScreenPoint: TouchScreenPoint | null =
        screenPoint === null
            ? null
            : {
                  x: screenPoint.x,
                  y: screenPoint.y + offsetDistance,
              };
    if (
        pointerScreenPoint === null ||
        isSameScreenPoint(
            useTouchPointerPresentationStore.getState().screenPoint,
            pointerScreenPoint,
        )
    ) {
        return;
    }

    useTouchPointerPresentationStore
        .getState()
        .setScreenPoint(pointerScreenPoint);
}

function captureEditorPointer(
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

function areSamePoint(first: RoadPoint, second: RoadPoint | null): boolean {
    return (
        second !== null &&
        Math.abs(first.x - second.x) < 0.01 &&
        Math.abs(first.z - second.z) < 0.01
    );
}

function isSameScreenPoint(
    first: TouchScreenPoint | null,
    second: TouchScreenPoint,
): boolean {
    return (
        first !== null &&
        Math.abs(first.x - second.x) < SCREEN_POINT_EPSILON &&
        Math.abs(first.y - second.y) < SCREEN_POINT_EPSILON
    );
}

function resolveInitialTargetPoint(
    camera: Camera,
    canvas: HTMLCanvasElement,
    cameraControls: EventDispatcher | null,
    clientX: number,
    clientY: number,
    raycaster: Raycaster,
): RoadPoint | null {
    return (
        projectScreenPointToRoad(camera, canvas, clientX, clientY, raycaster) ??
        getCameraTargetPoint(cameraControls)
    );
}

function getCameraTargetPoint(
    cameraControls: EventDispatcher | null,
): RoadPoint {
    if (!(cameraControls instanceof CameraControlsImpl)) {
        return getInitialMapTarget();
    }

    const target: Vector3 = cameraControls.getTarget(new Vector3(), true);

    return { x: target.x, z: target.z };
}

function getInitialMapTarget(): RoadPoint {
    return {
        x: CAMERA_INITIAL_TARGET[0],
        z: CAMERA_INITIAL_TARGET[2],
    };
}
