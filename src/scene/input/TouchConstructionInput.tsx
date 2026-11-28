import { useFrame, useThree } from '@react-three/fiber';
import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    type ReactElement,
    type RefObject,
} from 'react';
import { Raycaster, type Camera } from 'three';
import { type RoadPoint } from '#/roads/model';
import { setTouchConstructionPoint } from '#/scene/input/fixedCrosshairPosition';
import { editorConstructionController } from '#/scene/input/editorConstructionController';
import { projectScreenPointToRoad } from '#/scene/input/touchConstructionProjection';
import { TouchGestureOwnership } from '#/scene/input/touchGestureOwnership';
import { useConstructionInputStore } from '#/state/constructionInputStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { useTouchPointerPresentationStore } from '#/state/touchPointerPresentationStore';

const PREVIEW_VALIDATION_INTERVAL_MS: number = 80;

/**
 * Adapts touch coordinates to semantic construction actions.
 *
 * A release never confirms a point. The HUD owns confirmation so a construction
 * gesture cannot also create a road segment accidentally.
 */
export function TouchConstructionInput(): ReactElement | null {
    const camera: Camera = useThree((state) => state.camera);
    const canvas: HTMLCanvasElement = useThree((state) => state.gl.domElement);
    const constructionMode = useConstructionInputStore((state) => state.mode);
    const offsetDistance: number = useConstructionInputStore(
        (state) => state.offsetDistance,
    );
    const isRoadToolActive: boolean = useRoadEditorStore(
        (state) => state.isRoadToolActive,
    );
    const raycaster: RefObject<Raycaster> = useRef<Raycaster>(new Raycaster());
    const ownership: TouchGestureOwnership = useMemo(
        () => new TouchGestureOwnership(),
        [],
    );
    const lastValidatedAt: RefObject<number> = useRef<number>(0);
    const latestCrosshairPoint: RefObject<RoadPoint | null> =
        useRef<RoadPoint | null>(null);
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
            updatePreview(point);
        }

        function onPointerDown(event: PointerEvent): void {
            if (
                event.pointerType !== 'touch' ||
                constructionMode !== 'offset-pointer' ||
                !isRoadToolActive
            ) {
                return;
            }

            const interruptedPointerId: number | null = ownership.interrupt(
                event.pointerId,
            );

            if (interruptedPointerId !== null) {
                if (canvas.hasPointerCapture(interruptedPointerId)) {
                    canvas.releasePointerCapture(interruptedPointerId);
                }
                useTouchPointerPresentationStore.getState().clearScreenPoint();
                return;
            }
            if (!ownership.claim(event.pointerId)) {
                return;
            }

            canvas.setPointerCapture(event.pointerId);
            event.preventDefault();
            event.stopPropagation();
            updateOffsetPreview(event);
        }

        function onPointerMove(event: PointerEvent): void {
            if (!ownership.isOwner(event.pointerId)) {
                return;
            }

            event.preventDefault();
            event.stopPropagation();
            updateOffsetPreview(event);
        }

        function finishPointer(event: PointerEvent): void {
            if (!ownership.isOwner(event.pointerId)) {
                return;
            }

            if (canvas.hasPointerCapture(event.pointerId)) {
                canvas.releasePointerCapture(event.pointerId);
            }
            ownership.release(event.pointerId);
            useTouchPointerPresentationStore.getState().clearScreenPoint();
        }

        canvas.addEventListener('pointerdown', onPointerDown, true);
        canvas.addEventListener('pointermove', onPointerMove, true);
        canvas.addEventListener('pointerup', finishPointer, true);
        canvas.addEventListener('pointercancel', finishPointer, true);

        return () => {
            canvas.removeEventListener('pointerdown', onPointerDown, true);
            canvas.removeEventListener('pointermove', onPointerMove, true);
            canvas.removeEventListener('pointerup', finishPointer, true);
            canvas.removeEventListener('pointercancel', finishPointer, true);
            ownership.reset();
            useTouchPointerPresentationStore.getState().clearScreenPoint();
        };
    }, [
        camera,
        canvas,
        constructionMode,
        isRoadToolActive,
        offsetDistance,
        ownership,
        updatePreview,
    ]);

    useEffect(() => {
        function clearGesture(): void {
            ownership.reset();
            useTouchPointerPresentationStore.getState().clearScreenPoint();
        }

        window.addEventListener('blur', clearGesture);
        window.addEventListener('orientationchange', clearGesture);
        window.addEventListener('resize', clearGesture);

        return () => {
            window.removeEventListener('blur', clearGesture);
            window.removeEventListener('orientationchange', clearGesture);
            window.removeEventListener('resize', clearGesture);
        };
    }, [ownership]);

    useFrame(() => {
        if (!isRoadToolActive || constructionMode !== 'fixed-crosshair') {
            return;
        }

        const bounds: DOMRect = canvas.getBoundingClientRect();
        const point: RoadPoint | null = projectScreenPointToRoad(
            camera,
            canvas,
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
        updatePreview(point);
    });

    return null;
}

function areSamePoint(first: RoadPoint, second: RoadPoint | null): boolean {
    return (
        second !== null &&
        Math.abs(first.x - second.x) < 0.01 &&
        Math.abs(first.z - second.z) < 0.01
    );
}
