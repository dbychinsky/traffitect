import type { ReactElement } from 'react';
import { useFrameRate } from '#/components/Hud/useFrameRate';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import {
    useVehicleDemoStore,
    type VehicleDemoCommand,
    type VehicleDemoStatus,
} from '#/state/vehicleDemoStore';
import { RoadIcon } from '#/components/RoadToolbar/RoadIcon';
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
    const vehicleStatus: VehicleDemoStatus = useVehicleDemoStore(
        (state) => state.status,
    );
    const requestCommand: (
        command: Exclude<VehicleDemoCommand, 'none'>,
    ) => void = useVehicleDemoStore((state) => state.requestCommand);
    const canPause: boolean =
        vehicleStatus === 'running' || vehicleStatus === 'spawn-blocked';
    const canResume: boolean = vehicleStatus === 'paused';

    return (
        <header className={styles.root} data-hud-window-obstacle>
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
                    {activeVehicleCount} cars
                </button>
                {canPause || canResume ? (
                    <button
                        aria-label={
                            canPause ? 'Pause simulation' : 'Resume simulation'
                        }
                        className={styles.simulationControl}
                        type="button"
                        onClick={() =>
                            requestCommand(canPause ? 'pause' : 'resume')
                        }
                    >
                        <RoadIcon kind={canPause ? 'pause' : 'play'} />
                    </button>
                ) : null}
            </div>
        </header>
    );
}
