import {
    useEffect,
    useRef,
    type KeyboardEvent,
    type MouseEvent,
    type PointerEvent,
} from 'react';
import { useThumbnailStore } from '#/assetGallery/stage/thumbnailStore';

/** Movement in pixels that turns a click into a rotation. */
const DRAG_THRESHOLD: number = 5;
const RADIANS_PER_PIXEL: number = 0.012;
const KEY_STEP: number = Math.PI / 12;

interface Drag {
    isRotating: boolean;
    readonly pointerId: number;
    readonly startAngle: number;
    readonly startX: number;
}

/** Contains the handlers of a card and of the picture inside it. */
export interface CardRotation {
    readonly cardHandlers: {
        readonly onBlur: () => void;
        readonly onClick: (event: MouseEvent) => void;
        readonly onKeyDown: (event: KeyboardEvent) => void;
        readonly onKeyUp: () => void;
    };
    readonly pictureHandlers: {
        readonly onPointerCancel: () => void;
        readonly onPointerDown: (event: PointerEvent) => void;
        readonly onPointerMove: (event: PointerEvent) => void;
        readonly onPointerUp: () => void;
    };
}

/**
 * Rotates the model of a card with a horizontal drag or the arrow keys.
 *
 * A press without a drag remains a click, which calls `onOpen`.
 */
export function useCardRotation(
    assetId: string,
    onOpen: () => void,
): CardRotation {
    const drag = useRef<Drag | null>(null);
    const hasRotated = useRef<boolean>(false);
    const release = (): void => useThumbnailStore.getState().release(assetId);
    const endDrag = (): void => {
        drag.current = null;
        release();
    };
    useEffect(
        () => () => useThumbnailStore.getState().release(assetId),
        [assetId],
    );

    return {
        cardHandlers: {
            onBlur: release,
            onClick: ({ detail }) => {
                // The browser reports a click after a drag too. The keyboard
                // has no click count.
                if (hasRotated.current && detail > 0) return;

                onOpen();
            },
            onKeyDown: (event) => {
                const direction: number =
                    event.key === 'ArrowRight'
                        ? 1
                        : event.key === 'ArrowLeft'
                          ? -1
                          : 0;
                if (direction === 0) return;

                event.preventDefault();
                const { rotate } = useThumbnailStore.getState();
                rotate(assetId, getAngle(assetId) + direction * KEY_STEP);
            },
            onKeyUp: release,
        },
        pictureHandlers: {
            onPointerCancel: endDrag,
            onPointerDown: ({ button, clientX, isPrimary, pointerId }) => {
                if (!isPrimary || button !== 0) return;

                hasRotated.current = false;
                drag.current = {
                    isRotating: false,
                    pointerId,
                    startAngle: getAngle(assetId),
                    startX: clientX,
                };
            },
            onPointerMove: ({ clientX, currentTarget, pointerId }) => {
                const { current } = drag;
                if (current === null || current.pointerId !== pointerId) return;

                const distance: number = clientX - current.startX;
                if (!current.isRotating) {
                    if (Math.abs(distance) < DRAG_THRESHOLD) return;

                    current.isRotating = true;
                    hasRotated.current = true;
                    currentTarget.setPointerCapture(pointerId);
                }
                useThumbnailStore
                    .getState()
                    .rotate(
                        assetId,
                        current.startAngle + distance * RADIANS_PER_PIXEL,
                    );
            },
            onPointerUp: endDrag,
        },
    };
}

function getAngle(assetId: string): number {
    return useThumbnailStore.getState().angles.get(assetId) ?? 0;
}
