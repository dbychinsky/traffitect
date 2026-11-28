import type { ReactElement } from 'react';
import { useConstructionInputStore } from '#/state/constructionInputStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import styles from './FixedConstructionCrosshair.module.css';

/**
 * Renders the non-interactive visual anchor for fixed-crosshair construction.
 */
export function FixedConstructionCrosshair(): ReactElement | null {
    const isRoadToolActive: boolean = useRoadEditorStore(
        (state) => state.isRoadToolActive,
    );
    const mode = useConstructionInputStore((state) => state.mode);
    const isPointerVisible: boolean = useConstructionInputStore(
        (state) => state.isPointerVisible,
    );

    return isPointerVisible &&
        isRoadToolActive &&
        mode === 'fixed-crosshair' ? (
        <div
            aria-hidden="true"
            className={styles.crosshair}
            data-testid="fixed-construction-crosshair"
        />
    ) : null;
}
