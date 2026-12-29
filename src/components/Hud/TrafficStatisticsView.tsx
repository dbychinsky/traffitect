import { useId, type ReactElement, type ReactNode } from 'react';
import { EfficiencyHistoryChart } from '#/components/Hud/EfficiencyHistoryChart';
import {
    formatCount,
    formatEfficiency,
    formatMeasurement,
    MISSING_VALUE_LABEL,
} from '#/components/Hud/trafficStatisticsFormat';
import { toMilesPerHour } from '#/shared/speed';
import type { TrafficEfficiencyPoint } from '#/state/trafficStatisticsStore';
import type { TrafficMetrics } from '#/traffic/analytics/trafficMetrics';
import styles from './TrafficStatisticsView.module.css';

interface TrafficStatisticsViewProps {
    /** Further metrics of the same list. */
    readonly children?: ReactNode;
    readonly currentSeconds: number;
    readonly headline: string;
    readonly history: readonly TrafficEfficiencyPoint[];
    readonly metrics: TrafficMetrics | undefined;
    /** Lets the player choose what the values describe. */
    readonly scope?: ReactNode;
    readonly statusMessage: string;
    readonly throughputUnit: string;
}

/**
 * Shows the traffic metrics and the efficiency history of the network or of
 * one of its elements.
 */
export function TrafficStatisticsView({
    children,
    currentSeconds,
    headline,
    history,
    metrics,
    scope,
    statusMessage,
    throughputUnit,
}: TrafficStatisticsViewProps): ReactElement {
    const headlineId: string = useId();

    return (
        <div className={styles.content}>
            {scope === undefined ? null : (
                <div className={styles.scope}>{scope}</div>
            )}
            <div className={styles.metrics}>
                <p className={styles.status} role="status">
                    {statusMessage}
                </p>
                <div className={styles.headline}>
                    <span id={headlineId}>{headline}</span>
                    <output
                        aria-labelledby={headlineId}
                        className={styles.headlineValue}
                    >
                        {formatEfficiency(metrics?.efficiency ?? null)}
                    </output>
                </div>
                <dl className={styles.values}>
                    <TrafficMetric
                        label="Active vehicles"
                        value={formatCount(metrics?.activeVehicles)}
                    />
                    <TrafficMetric
                        label="Congested vehicles"
                        value={formatCount(metrics?.congestedVehicles)}
                    />
                    <TrafficMetric
                        label="Average speed"
                        value={formatMeasurement(
                            metrics?.averageSpeed == null
                                ? null
                                : toMilesPerHour(metrics.averageSpeed),
                            'mph',
                        )}
                    />
                    <TrafficMetric
                        label="Average delay"
                        value={formatMeasurement(
                            metrics?.averageDelaySeconds ?? null,
                            's',
                        )}
                    />
                    {children}
                    <TrafficMetric
                        label="Throughput"
                        value={
                            metrics === undefined
                                ? MISSING_VALUE_LABEL
                                : `${Math.round(metrics.throughputPerMinute)} ${throughputUnit}`
                        }
                    />
                </dl>
            </div>
            <EfficiencyHistoryChart
                currentSeconds={currentSeconds}
                history={history}
            />
        </div>
    );
}

/**
 * Shows one labelled value of the metric list.
 */
export function TrafficMetric({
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
