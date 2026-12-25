import type { ReactElement } from 'react';
import { EfficiencyHistoryChart } from '#/components/Hud/EfficiencyHistoryChart';
import { MOBILE_HUD_WINDOW_POSITION } from '#/components/Hud/hudWindowLayout';
import { ManagedHudPanel } from '#/components/Hud/ManagedHudPanel';
import {
    formatDuration,
    formatEfficiency,
    formatMeasurement,
    MISSING_VALUE_LABEL,
} from '#/components/Hud/trafficStatisticsFormat';
import { useInterfaceLayout } from '#/components/Hud/useInterfaceLayout';
import {
    useTrafficStatisticsStore,
    type TrafficStatisticsSnapshot,
} from '#/state/trafficStatisticsStore';
import { useVehicleDemoStore } from '#/state/vehicleDemoStore';
import styles from './TrafficStatisticsPanel.module.css';

/**
 * Shows current network statistics and the recent flow efficiency.
 */
export function TrafficStatisticsPanel(): ReactElement {
    const isMobile: boolean = useInterfaceLayout() === 'mobile';

    return (
        <ManagedHudPanel
            className={styles.root}
            defaultCollapsed={!isMobile}
            defaultPosition={isMobile ? MOBILE_HUD_WINDOW_POSITION : undefined}
            title="Traffic statistics"
            windowId="traffic-statistics"
        >
            <TrafficStatisticsContent />
        </ManagedHudPanel>
    );
}

/**
 * Subscribes to statistics only while the window is open.
 */
function TrafficStatisticsContent(): ReactElement {
    const snapshot: TrafficStatisticsSnapshot | null =
        useTrafficStatisticsStore((state) => state.snapshot);
    const isPaused: boolean = useVehicleDemoStore(
        (state) => state.status === 'paused',
    );
    const network = snapshot?.network;
    const efficiency: number | null = network?.efficiency ?? null;

    return (
        <div className={styles.content}>
            <div className={styles.metrics}>
                <p className={styles.status} role="status">
                    {getStatusMessage(snapshot, isPaused)}
                </p>
                <div className={styles.headline}>
                    <span id="traffic-flow-efficiency">
                        Traffic flow efficiency
                    </span>
                    <output
                        aria-labelledby="traffic-flow-efficiency"
                        className={styles.headlineValue}
                    >
                        {formatEfficiency(efficiency)}
                    </output>
                </div>
                <dl className={styles.values}>
                    <Metric
                        label="Active vehicles"
                        value={formatCount(network?.activeVehicles)}
                    />
                    <Metric
                        label="Congested vehicles"
                        value={formatCount(network?.congestedVehicles)}
                    />
                    <Metric
                        label="Average speed"
                        value={formatMeasurement(
                            network?.averageSpeed ?? null,
                            'units/s',
                        )}
                    />
                    <Metric
                        label="Average delay"
                        value={formatMeasurement(
                            network?.averageDelaySeconds ?? null,
                            's',
                        )}
                    />
                    <Metric
                        label="Completed trips"
                        value={formatCount(network?.completedTrips)}
                    />
                    <Metric
                        label="Average trip time"
                        value={formatDuration(
                            network?.averageTripSeconds ?? null,
                        )}
                    />
                    <Metric
                        label="Throughput"
                        value={
                            network === undefined
                                ? MISSING_VALUE_LABEL
                                : `${Math.round(network.throughputPerMinute)} trips/min`
                        }
                    />
                </dl>
            </div>
            <EfficiencyHistoryChart
                currentSeconds={snapshot?.simulationSeconds ?? 0}
                history={snapshot?.efficiencyHistory ?? []}
            />
        </div>
    );
}

function Metric({
    label,
    value,
}: {
    readonly label: string;
    readonly value: string;
}): ReactElement {
    return (
        <div className={styles.metric}>
            <dt>{label}</dt>
            <dd>{value}</dd>
        </div>
    );
}

function formatCount(count: number | undefined): string {
    return count === undefined ? MISSING_VALUE_LABEL : String(count);
}

function getStatusMessage(
    snapshot: TrafficStatisticsSnapshot | null,
    isPaused: boolean,
): string {
    if (
        snapshot === null ||
        (snapshot.network.activeVehicles === 0 &&
            snapshot.network.completedTrips === 0 &&
            snapshot.network.efficiency === null)
    ) {
        return 'Start traffic to collect statistics.';
    }
    if (isPaused) {
        return 'Simulation paused. Values are frozen.';
    }

    return `Averages of the last ${Math.max(1, Math.round(snapshot.windowSeconds))} s. Trips since the last reset.`;
}
