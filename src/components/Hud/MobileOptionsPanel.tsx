import type { ReactElement } from 'react';
import { InterfaceModeControl } from '#/components/Hud/InterfaceModeControl';
import { getHudLayoutBucket } from '#/components/Hud/hudWindowLayout';
import { ManagedHudPanel } from '#/components/Hud/ManagedHudPanel';
import { useInterfaceLayout } from '#/components/Hud/useInterfaceLayout';
import { useConstructionInputStore } from '#/state/constructionInputStore';
import { useHudWindowStore } from '#/state/hudWindowStore';
import styles from './MobileOptionsPanel.module.css';

/**
 * Provides mobile access to interface and touch construction preferences.
 */
export function MobileOptionsPanel(): ReactElement {
    const isPointerVisible: boolean = useConstructionInputStore(
        (state) => state.isPointerVisible,
    );
    const setPointerVisible = useConstructionInputStore(
        (state) => state.setPointerVisible,
    );
    const interfaceLayout = useInterfaceLayout();
    const resetLayout = useHudWindowStore((state) => state.resetLayout);
    const layoutBucket: string = getHudLayoutBucket(
        interfaceLayout,
        window.innerWidth,
        window.innerHeight,
    );

    return (
        <ManagedHudPanel
            className={styles.root}
            defaultPosition={{ x: 8, y: 72 }}
            title="Options"
            windowId="touch-settings"
        >
            <button
                aria-pressed={isPointerVisible}
                className={styles.pointerVisibility}
                type="button"
                onClick={() => setPointerVisible(!isPointerVisible)}
            >
                {isPointerVisible ? 'Hide pointer' : 'Show pointer'}
            </button>
            <InterfaceModeControl />
            <button
                className={styles.resetLayout}
                type="button"
                onClick={() => resetLayout(layoutBucket)}
            >
                Reset layout
            </button>
        </ManagedHudPanel>
    );
}
