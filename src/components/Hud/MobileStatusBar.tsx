import type { ReactElement } from 'react';
import { BrandHeader } from '#/components/BrandHeader';
import { TrafficWindow } from '#/components/Hud/TrafficWindow';
import { useFrameRate } from '#/components/Hud/useFrameRate';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { useVehicleDemoStore } from '#/state/vehicleDemoStore';
import styles from './MobileStatusBar.module.css';

/**
 * Combines the minimum status information and collapsed traffic controls.
 */
export function MobileStatusBar(): ReactElement {
    const frameRate: number | null = useFrameRate();
    const regionId: string = useRoadEditorStore(
        (state) => state.mapSettings.regionId,
    );
    const activeVehicleCount: number = useVehicleDemoStore(
        (state) => state.activeVehicleCount,
    );

    return (
        <header className={styles.root}>
            <BrandHeader isCompact />
            <div className={styles.metrics} aria-label="Map status">
                <span role="status">
                    {frameRate === null ? '-- FPS' : `${frameRate} FPS`}
                </span>
                <span>{regionId}</span>
                <span>{activeVehicleCount} vehicles</span>
            </div>
            <TrafficWindow className={styles.traffic} isCompact />
        </header>
    );
}
