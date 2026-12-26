import type { ReactElement } from 'react';
import { MOBILE_HUD_WINDOW_POSITION } from '#/components/Hud/hudWindowLayout';
import { ManagedHudPanel } from '#/components/Hud/ManagedHudPanel';
import {
    formatCount,
    formatDuration,
    getStatisticsStatus,
} from '#/components/Hud/trafficStatisticsFormat';
import {
    TrafficMetric,
    TrafficStatisticsView,
} from '#/components/Hud/TrafficStatisticsView';
import { useInterfaceLayout } from '#/components/Hud/useInterfaceLayout';
import {
    useTrafficStatisticsStore,
    type TrafficStatisticsSnapshot,
} from '#/state/trafficStatisticsStore';
import { useVehicleDemoStore } from '#/state/vehicleDemoStore';
import styles from './TrafficStatisticsView.module.css';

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

    return (
        <TrafficStatisticsView
            currentSeconds={snapshot?.simulationSeconds ?? 0}
            headline="Traffic flow efficiency"
            history={snapshot?.efficiencyHistory ?? []}
            metrics={network}
            statusMessage={getStatisticsStatus(
                snapshot,
                isPaused,
                'Trips since the last reset.',
            )}
            throughputUnit="trips/min"
        >
            <TrafficMetric
                label="Completed trips"
                value={formatCount(network?.completedTrips)}
            />
            <TrafficMetric
                label="Average trip time"
                value={formatDuration(network?.averageTripSeconds ?? null)}
            />
        </TrafficStatisticsView>
    );
}
