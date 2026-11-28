import { useEffect, useRef, type ReactElement, type RefObject } from 'react';
import { useConstructionInputStore } from '#/state/constructionInputStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import {
    useTouchPointerPresentationStore,
    type TouchScreenPoint,
} from '#/state/touchPointerPresentationStore';
import styles from './OffsetConstructionPointer.module.css';

/**
 * Shows the effective point above the finger during offset-pointer adjustment.
 */
export function OffsetConstructionPointer(): ReactElement | null {
    const isRoadToolActive: boolean = useRoadEditorStore(
        (state) => state.isRoadToolActive,
    );
    const mode = useConstructionInputStore((state) => state.mode);
    const offsetDistance: number = useConstructionInputStore(
        (state) => state.offsetDistance,
    );
    const isPointerVisible: boolean = useConstructionInputStore(
        (state) => state.isPointerVisible,
    );
    const screenPoint: TouchScreenPoint | null =
        useTouchPointerPresentationStore((state) => state.screenPoint);
    const markerRef: RefObject<HTMLDivElement | null> =
        useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (markerRef.current === null || screenPoint === null) {
            return;
        }

        markerRef.current.style.setProperty(
            '--pointer-x',
            `${screenPoint.x}px`,
        );
        markerRef.current.style.setProperty(
            '--pointer-y',
            `${screenPoint.y - offsetDistance}px`,
        );
    }, [offsetDistance, screenPoint]);

    return isPointerVisible &&
        isRoadToolActive &&
        mode === 'offset-pointer' &&
        screenPoint !== null ? (
        <div
            aria-hidden="true"
            className={styles.pointer}
            ref={markerRef}
            data-testid="offset-construction-pointer"
        />
    ) : null;
}
