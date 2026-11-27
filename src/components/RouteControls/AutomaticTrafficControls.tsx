import type { ChangeEvent, ReactElement } from 'react';
import {
    TRAFFIC_INTENSITY_INTERVAL_SECONDS,
    type TrafficIntensity,
} from '#/state/vehicleDemoStore';
import { MAXIMUM_AUTOMATIC_VEHICLE_COUNT } from '#/traffic/vehicles/automaticTrafficGenerator';
import styles from './RouteControls.module.css';

const TRAFFIC_INTENSITY_OPTIONS: readonly TrafficIntensity[] = [
    'low',
    'normal',
    'high',
];

const TRAFFIC_INTENSITY_LABELS: Readonly<Record<TrafficIntensity, string>> = {
    high: 'High',
    low: 'Low',
    normal: 'Normal',
};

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
    const intensityIndex: number =
        TRAFFIC_INTENSITY_OPTIONS.indexOf(trafficIntensity);

    return (
        <div className={styles.automaticControls}>
            <p className={styles.automaticSummary}>
                Active vehicles: {activeVehicleCount} /{' '}
                {MAXIMUM_AUTOMATIC_VEHICLE_COUNT}
            </p>
            <label className={styles.intensity}>
                <span className={styles.selectionLabel}>Intensity</span>
                <input
                    aria-label="Traffic intensity"
                    aria-valuetext={`${TRAFFIC_INTENSITY_LABELS[trafficIntensity]} intensity`}
                    max={TRAFFIC_INTENSITY_OPTIONS.length - 1}
                    min={0}
                    step={1}
                    type="range"
                    value={intensityIndex}
                    onChange={(event: ChangeEvent<HTMLInputElement>) => {
                        const nextIntensity: TrafficIntensity | null =
                            getTrafficIntensity(event.target.value);

                        if (nextIntensity !== null) {
                            onIntensityChange(nextIntensity);
                        }
                    }}
                />
                <output aria-live="polite">
                    {TRAFFIC_INTENSITY_LABELS[trafficIntensity]}
                </output>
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

function getTrafficIntensity(value: string): TrafficIntensity | null {
    const index: number = Number(value);

    return Number.isInteger(index)
        ? (TRAFFIC_INTENSITY_OPTIONS[index] ?? null)
        : null;
}
