import { useState, type ReactElement } from 'react';
import { HudIconButton } from '#/components/Hud/HudIconButton';
import { HudPanel } from '#/components/Hud/HudPanel';
import { InterfaceModeControl } from '#/components/Hud/InterfaceModeControl';
import { getHudLayoutBucket } from '#/components/Hud/hudWindowLayout';
import { useInterfaceLayout } from '#/components/Hud/useInterfaceLayout';
import { useFrameRate } from '#/components/Hud/useFrameRate';
import { LaneOverlayToggle } from '#/components/LaneOverlayToggle';
import { MapFileControls } from '#/components/MapFileControls';
import { useHudStore } from '#/state/hudStore';
import { useHudWindowStore } from '#/state/hudWindowStore';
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
    const [isMapFilesOpen, setMapFilesOpen] = useState(false);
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
    const interfaceLayout = useInterfaceLayout();
    const resetLayout = useHudWindowStore((state) => state.resetLayout);
    const layoutBucket = getHudLayoutBucket(
        interfaceLayout,
        window.innerWidth,
        window.innerHeight,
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
                    <div className={styles.actions}>
                        <button
                            aria-expanded={isMapFilesOpen}
                            aria-label="Import and export"
                            className={styles.mapFilesButton}
                            type="button"
                            title="Import and export"
                            onClick={() => setMapFilesOpen(!isMapFilesOpen)}
                        >
                            Files
                        </button>
                        <HudIconButton
                            ariaLabel={
                                isDiagnosticsAvailable
                                    ? 'Diagnostics'
                                    : 'Interface settings'
                            }
                            icon="settings"
                            isExpanded={!isCollapsed}
                            isSmall
                            onClick={togglePanel}
                        />
                    </div>
                </div>
            </HudPanel>
            {isMapFilesOpen ? (
                <HudPanel className={styles.mapFiles} title="Import and export">
                    <MapFileControls />
                </HudPanel>
            ) : null}
            {!isCollapsed ? (
                <HudPanel
                    className={styles.diagnostics}
                    title="Interface settings"
                >
                    <div className={styles.controls}>
                        <InterfaceModeControl />
                        <button
                            type="button"
                            onClick={() => resetLayout(layoutBucket)}
                        >
                            Reset layout
                        </button>
                        {isDiagnosticsAvailable ? (
                            <LaneOverlayToggle
                                isEnabled={isLaneOverlayVisible}
                                onToggle={onToggleLaneOverlay}
                            />
                        ) : null}
                    </div>
                </HudPanel>
            ) : null}
        </>
    );
}
