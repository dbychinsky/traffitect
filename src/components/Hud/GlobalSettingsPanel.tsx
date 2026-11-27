import type { ReactElement } from 'react';
import { HudIconButton } from '#/components/Hud/HudIconButton';
import { HudPanel } from '#/components/Hud/HudPanel';
import { useFrameRate } from '#/components/Hud/useFrameRate';
import { LaneOverlayToggle } from '#/components/LaneOverlayToggle';
import { NetworkExportButton } from '#/components/NetworkExportButton';
import { NetworkImportButton } from '#/components/NetworkImportButton';
import { useHudStore } from '#/state/hudStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import styles from './GlobalSettingsPanel.module.css';

interface GlobalSettingsPanelProps {
    readonly isLaneOverlayVisible: boolean;
    readonly isDiagnosticsAvailable: boolean;
    readonly onToggleLaneOverlay: () => void;
}

/**
 * Shows the compact status strip with frame rate and region.
 *
 * Development diagnostics stay hidden until the settings button opens them.
 */
export function GlobalSettingsPanel({
    isDiagnosticsAvailable,
    isLaneOverlayVisible,
    onToggleLaneOverlay,
}: GlobalSettingsPanelProps): ReactElement {
    const frameRate: number | null = useFrameRate();
    const regionId: string = useRoadEditorStore(
        (state) => state.mapSettings.regionId,
    );
    const isCollapsed: boolean = useHudStore(
        (state) => state.isGlobalPanelCollapsed,
    );
    const togglePanel: () => void = useHudStore(
        (state) => state.toggleGlobalPanel,
    );

    return (
        <>
            <HudPanel className={styles.strip} isHeaderHidden title="Status">
                <div className={styles.statusRow}>
                    <span className={styles.frameRate} role="status">
                        {frameRate === null ? '-- FPS' : `${frameRate} FPS`}
                    </span>
                    <span className={styles.region} title="Region">
                        {regionId}
                    </span>
                    {isDiagnosticsAvailable ? (
                        <HudIconButton
                            ariaLabel="Diagnostics"
                            icon="settings"
                            isExpanded={!isCollapsed}
                            isSmall
                            onClick={togglePanel}
                        />
                    ) : null}
                </div>
            </HudPanel>
            {isDiagnosticsAvailable && !isCollapsed ? (
                <HudPanel className={styles.diagnostics} title="Diagnostics">
                    <div className={styles.controls}>
                        <LaneOverlayToggle
                            isEnabled={isLaneOverlayVisible}
                            onToggle={onToggleLaneOverlay}
                        />
                        <NetworkExportButton />
                        <NetworkImportButton />
                    </div>
                </HudPanel>
            ) : null}
        </>
    );
}
