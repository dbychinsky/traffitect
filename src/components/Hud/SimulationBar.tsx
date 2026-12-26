import type { ReactElement } from 'react';
import { HudPanel } from '#/components/Hud/HudPanel';
import { TrafficFlowToggle } from '#/components/Hud/TrafficFlowToggle';
import {
    formatDuration,
    formatEfficiency,
} from '#/components/Hud/trafficStatisticsFormat';
import { useHudWindowCollapse } from '#/components/Hud/useHudWindowCollapse';
import { useSimulationControl } from '#/components/Hud/useSimulationControl';
import { RoadIcon } from '#/components/RoadToolbar/RoadIcon';
import { useTrafficStatisticsStore } from '#/state/trafficStatisticsStore';
import { useVehicleDemoStore } from '#/state/vehicleDemoStore';
import styles from './SimulationBar.module.css';

/**
 * Keeps the simulation command and the key traffic figures always visible.
 *
 * The figures open the windows that explain them.
 */
export function SimulationBar(): ReactElement {
    const control = useSimulationControl();
    const activeVehicleCount: number = useVehicleDemoStore(
        (state) => state.activeVehicleCount,
    );
    const simulationSeconds: number = useTrafficStatisticsStore(
        (state) => state.snapshot?.simulationSeconds ?? 0,
    );
    const efficiency: number | null = useTrafficStatisticsStore(
        (state) => state.snapshot?.network.efficiency ?? null,
    );
    const trafficWindow = useHudWindowCollapse('traffic', true);
    const statisticsWindow = useHudWindowCollapse('traffic-statistics', true);

    return (
        <HudPanel className={styles.root} isHeaderHidden title="Simulation">
            <button
                aria-keyshortcuts="P"
                aria-label={control.label}
                className={styles.command}
                disabled={!control.isAvailable}
                title={
                    control.isAvailable
                        ? `${control.label} (P)`
                        : 'Start manual routes from the Traffic window'
                }
                type="button"
                onClick={control.run}
            >
                <RoadIcon kind={control.icon} />
            </button>
            <div className={styles.state}>
                <span className={styles.clock}>
                    {formatDuration(simulationSeconds)}
                </span>
                <span className={styles.caption}>{control.statusLabel}</span>
            </div>
            <button
                aria-expanded={!trafficWindow.isCollapsed}
                aria-label={
                    trafficWindow.isCollapsed
                        ? 'Open traffic controls'
                        : 'Close traffic controls'
                }
                className={styles.figure}
                title="Traffic controls"
                type="button"
                onClick={() =>
                    trafficWindow.setCollapsed(!trafficWindow.isCollapsed)
                }
            >
                <RoadIcon kind="vehicle" />
                <span className={styles.value}>{activeVehicleCount}</span>
                <span className={styles.caption}>Vehicles</span>
            </button>
            <button
                aria-expanded={!statisticsWindow.isCollapsed}
                aria-label={
                    statisticsWindow.isCollapsed
                        ? 'Open traffic statistics'
                        : 'Close traffic statistics'
                }
                className={styles.figure}
                title="Traffic statistics"
                type="button"
                onClick={() =>
                    statisticsWindow.setCollapsed(!statisticsWindow.isCollapsed)
                }
            >
                <RoadIcon kind="chart" />
                <span className={styles.value}>
                    {formatEfficiency(efficiency)}
                </span>
                <span className={styles.caption}>Flow</span>
            </button>
            <TrafficFlowToggle className={styles.overlayToggle} />
        </HudPanel>
    );
}
