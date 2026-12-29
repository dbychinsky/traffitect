import { useEffect, useRef, type PointerEvent } from 'react';
import type { Asset } from '#/assetGallery/registry/assetTypes';
import { moveLook, type AssetLook } from '#/assetGallery/stage/assetLook';
import {
    getLook,
    useThumbnailStore,
} from '#/assetGallery/stage/thumbnailStore';

/** Movement in pixels that starts a rotation. */
const DRAG_THRESHOLD: number = 4;
const RADIANS_PER_PIXEL: number = 0.01;

interface Drag {
    isRotating: boolean;
    readonly look: AssetLook;
    readonly pointerId: number;
    readonly startX: number;
    readonly startY: number;
}

/** Contains the handlers of the picture on a card. */
export interface CardRotation {
    readonly onPointerCancel: () => void;
    readonly onPointerDown: (event: PointerEvent) => void;
    readonly onPointerMove: (event: PointerEvent) => void;
    readonly onPointerUp: () => void;
}

/** Rotates and tilts the model of a card with a drag. */
export function useCardRotation(asset: Asset): CardRotation {
    const { id } = asset;
    const drag = useRef<Drag | null>(null);
    const endDrag = (): void => {
        drag.current = null;
        useThumbnailStore.getState().release(id);
    };
    useEffect(() => () => useThumbnailStore.getState().release(id), [id]);

    return {
        onPointerCancel: endDrag,
        onPointerDown: ({ button, clientX, clientY, isPrimary, pointerId }) => {
            if (!isPrimary || button !== 0) return;

            drag.current = {
                isRotating: false,
                look: getLook(useThumbnailStore.getState(), asset),
                pointerId,
                startX: clientX,
                startY: clientY,
            };
        },
        onPointerMove: ({
            clientX,
            clientY,
            currentTarget,
            pointerId,
            pointerType,
        }) => {
            const { current } = drag;
            if (current === null || current.pointerId !== pointerId) return;

            const x: number = clientX - current.startX;
            const y: number = clientY - current.startY;
            if (!current.isRotating) {
                // A vertical swipe with a finger scrolls the page.
                const distance: number =
                    pointerType === 'touch' ? Math.abs(x) : Math.hypot(x, y);
                if (distance < DRAG_THRESHOLD) return;

                current.isRotating = true;
                currentTarget.setPointerCapture(pointerId);
            }
            const { angle, elevation } = current.look;
            useThumbnailStore.getState().change(
                id,
                moveLook(current.look, {
                    angle: angle + x * RADIANS_PER_PIXEL,
                    elevation: elevation + y * RADIANS_PER_PIXEL,
                }),
                true,
            );
        },
        onPointerUp: endDrag,
    };
}
