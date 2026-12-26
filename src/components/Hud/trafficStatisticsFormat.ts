import type { TrafficStatisticsSnapshot } from '#/state/trafficStatisticsStore';

/** Shown instead of a value that is undefined without vehicles. */
export const MISSING_VALUE_LABEL: string = '—';

const SECONDS_PER_MINUTE: number = 60;

/**
 * Formats an efficiency from 0 to 1 as a whole percentage.
 */
export function formatEfficiency(efficiency: number | null): string {
    return efficiency === null
        ? MISSING_VALUE_LABEL
        : `${Math.round(efficiency * 100)}%`;
}

/**
 * Formats seconds as minutes and seconds.
 */
export function formatDuration(seconds: number | null): string {
    if (seconds === null) {
        return MISSING_VALUE_LABEL;
    }
    const wholeSeconds: number = Math.round(seconds);

    return `${Math.floor(wholeSeconds / SECONDS_PER_MINUTE)}:${String(
        wholeSeconds % SECONDS_PER_MINUTE,
    ).padStart(2, '0')}`;
}

/**
 * Formats a measurement with one decimal and its unit.
 */
export function formatMeasurement(value: number | null, unit: string): string {
    return value === null ? MISSING_VALUE_LABEL : `${value.toFixed(1)} ${unit}`;
}

/**
 * Explains what the shown values cover, or why there are none.
 */
export function getStatisticsStatus(
    snapshot: TrafficStatisticsSnapshot | null,
    isPaused: boolean,
    detail: string = '',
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

    return `Averages of the last ${Math.max(1, Math.round(snapshot.windowSeconds))} s. ${detail}`.trim();
}

/**
 * Formats a count, or a dash before statistics exist.
 */
export function formatCount(count: number | undefined): string {
    return count === undefined ? MISSING_VALUE_LABEL : String(count);
}
