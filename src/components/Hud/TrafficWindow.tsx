import type { ReactElement } from 'react';
import { MOBILE_HUD_WINDOW_POSITION } from '#/components/Hud/hudWindowLayout';
import { ManagedHudPanel } from '#/components/Hud/ManagedHudPanel';
import { RouteControls } from '#/components/RouteControls/RouteControls';
import { useInterfaceLayout } from '#/components/Hud/useInterfaceLayout';
import styles from './TrafficWindow.module.css';

/**
 * Provides a movable window for manual and automatic traffic controls.
 */
export function TrafficWindow(): ReactElement {
    const isMobile: boolean = useInterfaceLayout() === 'mobile';

    return (
        <ManagedHudPanel
            className={styles.root}
            defaultCollapsed={!isMobile}
            defaultPosition={isMobile ? MOBILE_HUD_WINDOW_POSITION : undefined}
            title="Traffic"
            windowId="traffic"
        >
            <RouteControls isEmbedded />
        </ManagedHudPanel>
    );
}
