import type { ReactElement } from 'react';
import { GameModeMenu } from '#/components/Hud/GameModeMenu';
import { ScenarioButtons } from '#/components/Hud/ScenarioButtons';
import { formatEfficiency } from '#/components/Hud/trafficStatisticsFormat';
import { useFrameRate } from '#/components/Hud/useFrameRate';
import { TrafficFlowToggle } from '#/components/Hud/TrafficFlowToggle';
import { useSimulationControl } from '#/components/Hud/useSimulationControl';
import { RoadIcon } from '#/components/RoadToolbar/RoadIcon';
import { useTrafficStatisticsStore } from '#/state/trafficStatisticsStore';
import { useVehicleDemoStore } from '#/state/vehicleDemoStore';
import styles from './MobileStatusBar.module.css';

/**
 * Identifies the one overlay that a small screen shows at a time.
 */
export type MobileOverlay =
    | 'game-mode'
    | 'goals'
    | 'options'
    | 'traffic'
    | 'traffic-demand'
    | 'traffic-statistics';

interface MobileStatusBarProps {
    readonly overlay: MobileOverlay | null;
    readonly onToggleOverlay: (overlay: MobileOverlay) => void;
}

/**
 * Combines the map menu, the simulation command, and the key traffic figures
 * without obscuring the map.
 */
export function MobileStatusBar({
    overlay,
    onToggleOverlay,
}: MobileStatusBarProps): ReactElement {
    const frameRate: number | null = useFrameRate();
    const activeVehicleCount: number = useVehicleDemoStore(
        (state) => state.activeVehicleCount,
    );
    const efficiency: number | null = useTrafficStatisticsStore(
        (state) => state.snapshot?.network.efficiency ?? null,
    );
    const control = useSimulationControl();
    const isTrafficOpen: boolean = overlay === 'traffic';
    const isStatisticsOpen: boolean = overlay === 'traffic-statistics';

    return (
        <header
            aria-label="Map status"
            className={styles.root}
            data-hud-window-obstacle
        >
            <GameModeMenu
                isOpen={overlay === 'game-mode'}
                onOpenChange={() => onToggleOverlay('game-mode')}
            />
            <div className={styles.scenarios}>
                <ScenarioButtons />
            </div>
            <span className={styles.frameRate} role="status">
                {frameRate === null ? '-- FPS' : `${frameRate} FPS`}
            </span>
            <button
                aria-expanded={isStatisticsOpen}
                aria-label={
                    isStatisticsOpen
                        ? 'Close traffic statistics'
                        : 'Open traffic statistics'
                }
                className={styles.figure}
                type="button"
                onClick={() => onToggleOverlay('traffic-statistics')}
            >
                <RoadIcon kind="chart" />
                {formatEfficiency(efficiency)}
            </button>
            <TrafficFlowToggle className={styles.figure} />
            <button
                aria-expanded={isTrafficOpen}
                aria-label={
                    isTrafficOpen
                        ? 'Close traffic controls'
                        : 'Open traffic controls'
                }
                className={styles.figure}
                type="button"
                onClick={() => onToggleOverlay('traffic')}
            >
                <RoadIcon kind="vehicle" />
                {activeVehicleCount}
            </button>
            <button
                aria-label={control.label}
                className={styles.command}
                disabled={!control.isAvailable}
                type="button"
                onClick={control.run}
            >
                <RoadIcon kind={control.icon} />
            </button>
        </header>
    );
}
