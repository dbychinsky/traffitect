import type { ReactElement } from 'react';
import { useConstructionInputStore } from '#/state/constructionInputStore';
import { useMobileTargeting } from '#/scene/input/useMobileTargeting';
import styles from './FixedConstructionCrosshair.module.css';

/**
 * Renders the non-interactive visual anchor for fixed-crosshair construction.
 */
export function FixedConstructionCrosshair(): ReactElement | null {
    const isMobileTargetingActive: boolean = useMobileTargeting();
    const mode = useConstructionInputStore((state) => state.mode);
    const isPointerVisible: boolean = useConstructionInputStore(
        (state) => state.isPointerVisible,
    );

    return isPointerVisible &&
        isMobileTargetingActive &&
        mode === 'fixed-crosshair' ? (
        <div
            aria-hidden="true"
            className={styles.crosshair}
            data-testid="fixed-construction-crosshair"
        />
    ) : null;
}
