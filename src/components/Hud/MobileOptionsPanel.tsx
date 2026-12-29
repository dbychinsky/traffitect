import type { ReactElement } from 'react';
import { AssetGalleryLink } from '#/components/Hud/AssetGalleryLink';
import { InterfaceModeControl } from '#/components/Hud/InterfaceModeControl';
import {
    getHudLayoutBucket,
    MOBILE_HUD_WINDOW_POSITION,
} from '#/components/Hud/hudWindowLayout';
import { ManagedHudPanel } from '#/components/Hud/ManagedHudPanel';
import { useInterfaceLayout } from '#/components/Hud/useInterfaceLayout';
import { useConstructionInputStore } from '#/state/constructionInputStore';
import { useHudWindowStore } from '#/state/hudWindowStore';
import { clearAppPreferences } from '#/state/appPreferences';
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

    function clearSavedSettings(): void {
        const shouldClear: boolean = window.confirm(
            'Clear Traffitect settings and reload? Unsaved roads will be lost.',
        );
        if (!shouldClear) {
            return;
        }
        if (!clearAppPreferences()) {
            window.alert('Could not clear saved settings in this browser.');
            return;
        }
        window.location.reload();
    }

    return (
        <ManagedHudPanel
            className={styles.root}
            defaultPosition={MOBILE_HUD_WINDOW_POSITION}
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
            <AssetGalleryLink />
            <button
                className={styles.resetLayout}
                type="button"
                onClick={() => resetLayout(layoutBucket)}
            >
                Reset layout
            </button>
            <button
                className={styles.clearSettings}
                type="button"
                onClick={clearSavedSettings}
            >
                Clear saved settings
            </button>
        </ManagedHudPanel>
    );
}
