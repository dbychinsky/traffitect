import type { ReactElement } from 'react';
import { sceneColors } from '#/shared/theme/colors';
import { TRAFFIC_FLOW_BANDS } from '#/shared/theme/trafficFlowColors';
import { useHudStore } from '#/state/hudStore';
import styles from './TrafficFlowLegend.module.css';

/**
 * Explains the road colours while the traffic flow overlay is shown.
 */
export function TrafficFlowLegend({
    className = '',
}: {
    readonly className?: string;
}): ReactElement | null {
    const isVisible: boolean = useHudStore(
        (state) => state.isTrafficFlowVisible,
    );

    return isVisible ? (
        <figure
            aria-label="Traffic flow legend"
            className={`${styles.root} ${className}`}
        >
            <figcaption className={styles.title}>Flow efficiency</figcaption>
            <ul className={styles.bands}>
                {TRAFFIC_FLOW_BANDS.map((band, index) => (
                    <LegendBand
                        key={band.color}
                        color={band.color}
                        label={`${toPercent(band.minimumEfficiency)}–${toPercent(
                            TRAFFIC_FLOW_BANDS[index + 1]?.minimumEfficiency ??
                                1,
                        )}%`}
                    />
                ))}
                <LegendBand
                    color={sceneColors.trafficFlowUnknown}
                    label="No data"
                />
            </ul>
        </figure>
    ) : null;
}

function LegendBand({
    color,
    label,
}: {
    readonly color: string;
    readonly label: string;
}): ReactElement {
    return (
        <li className={styles.band}>
            <span
                aria-hidden="true"
                className={styles.swatch}
                style={{ backgroundColor: color }}
            />
            {label}
        </li>
    );
}

function toPercent(efficiency: number): number {
    return Math.round(efficiency * 100);
}
