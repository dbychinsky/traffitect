import type { ReactElement } from 'react';
import {
    TRAFFIC_INTENSITY_INTERVAL_SECONDS,
    type TrafficIntensity,
} from '#/state/vehicleDemoStore';
import { MAXIMUM_AUTOMATIC_VEHICLE_COUNT } from '#/traffic/vehicles/automaticTrafficGenerator';
import styles from './RouteControls.module.css';

interface AutomaticTrafficControlsProps {
    readonly activeVehicleCount: number;
    readonly canPause: boolean;
    readonly canResume: boolean;
    readonly isGenerating: boolean;
    readonly trafficIntensity: TrafficIntensity;
    readonly onIntensityChange: (intensity: TrafficIntensity) => void;
    readonly onPauseResume: () => void;
    readonly onReset: () => void;
    readonly onStart: () => void;
    readonly onStop: () => void;
}

/** Renders controls for seeded automatic traffic generation. */
export function AutomaticTrafficControls({
    activeVehicleCount,
    canPause,
    canResume,
    isGenerating,
    trafficIntensity,
    onIntensityChange,
    onPauseResume,
    onReset,
    onStart,
    onStop,
}: AutomaticTrafficControlsProps): ReactElement {
    const intervalSeconds: number =
        TRAFFIC_INTENSITY_INTERVAL_SECONDS[trafficIntensity];

    return (
        <div className={styles.automaticControls}>
            <p className={styles.automaticSummary}>
                Active vehicles: {activeVehicleCount} /{' '}
                {MAXIMUM_AUTOMATIC_VEHICLE_COUNT}
            </p>
            <label className={styles.intensity}>
                <span className={styles.selectionLabel}>Intensity</span>
                <select
                    aria-label="Traffic intensity"
                    value={trafficIntensity}
                    onChange={(event) => {
                        const nextIntensity: string = event.target.value;

                        if (isTrafficIntensity(nextIntensity)) {
                            onIntensityChange(nextIntensity);
                        }
                    }}
                >
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                </select>
            </label>
            <p className={styles.automaticSummary}>
                Spawn interval: {intervalSeconds} seconds
            </p>
            <div className={styles.actions}>
                <button
                    className={styles.primary}
                    disabled={isGenerating}
                    type="button"
                    onClick={onStart}
                >
                    Start traffic
                </button>
                <button disabled={!isGenerating} type="button" onClick={onStop}>
                    Stop spawning
                </button>
                {canPause || canResume ? (
                    <button type="button" onClick={onPauseResume}>
                        {canPause ? 'Pause' : 'Resume'}
                    </button>
                ) : null}
                <button type="button" onClick={onReset}>
                    Reset vehicles
                </button>
            </div>
        </div>
    );
}

function isTrafficIntensity(value: string): value is TrafficIntensity {
    return value === 'low' || value === 'normal' || value === 'high';
}
