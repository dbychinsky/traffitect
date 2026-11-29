import type { ReactElement } from 'react';
import { BrandHeader } from '#/components/BrandHeader';
import { useFrameRate } from '#/components/Hud/useFrameRate';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { useVehicleDemoStore } from '#/state/vehicleDemoStore';
import styles from './MobileStatusBar.module.css';

/**
 * Combines minimum map and simulation status without obscuring the map.
 */
export function MobileStatusBar({
    isTrafficVisible,
    onOpenTraffic,
}: {
    readonly isTrafficVisible: boolean;
    readonly onOpenTraffic: () => void;
}): ReactElement {
    const frameRate: number | null = useFrameRate();
    const regionId: string = useRoadEditorStore(
        (state) => state.mapSettings.regionId,
    );
    const activeVehicleCount: number = useVehicleDemoStore(
        (state) => state.activeVehicleCount,
    );

    return (
        <header className={styles.root} data-hud-window-obstacle>
            <BrandHeader isCompact />
            <div className={styles.metrics} aria-label="Map status">
                <span role="status">
                    {frameRate === null ? '-- FPS' : `${frameRate} FPS`}
                </span>
                <span>{regionId}</span>
                <button
                    aria-expanded={isTrafficVisible}
                    aria-label={
                        isTrafficVisible
                            ? 'Close traffic controls'
                            : 'Open traffic controls'
                    }
                    type="button"
                    onClick={onOpenTraffic}
                >
                    {activeVehicleCount} vehicles
                </button>
            </div>
        </header>
    );
}
