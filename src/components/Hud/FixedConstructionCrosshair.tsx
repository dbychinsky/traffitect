import type { ReactElement } from 'react';
import { useConstructionInputStore } from '#/state/constructionInputStore';
import { useMobileTargeting } from '#/scene/input/useMobileTargeting';
import { useLaneConnectorStore } from '#/state/laneConnectorStore';
import { useApproachPriorityStore } from '#/state/approachPriorityStore';
import styles from './FixedConstructionCrosshair.module.css';

/**
 * Renders the non-interactive visual anchor for fixed-crosshair construction.
 */
export function FixedConstructionCrosshair(): ReactElement | null {
    const isMobileTargetingActive: boolean = useMobileTargeting();
    const isLaneConnectorActive = useLaneConnectorStore(
        (state) => state.isActive,
    );
    const isApproachPriorityActive = useApproachPriorityStore(
        (state) => state.isActive,
    );
    const mode = useConstructionInputStore((state) => state.mode);
    const isPointerVisible: boolean = useConstructionInputStore(
        (state) => state.isPointerVisible,
    );

    return isPointerVisible &&
        isMobileTargetingActive &&
        !isLaneConnectorActive &&
        !isApproachPriorityActive &&
        mode === 'fixed-crosshair' ? (
        <div
            aria-hidden="true"
            className={styles.crosshair}
            data-testid="fixed-construction-crosshair"
        />
    ) : null;
}
