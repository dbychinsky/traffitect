import type { TrafficEfficiencyPoint } from '#/state/trafficStatisticsStore';
import {
    TRAFFIC_HISTORY_INTERVAL_SECONDS,
    TRAFFIC_HISTORY_MAXIMUM_SAMPLES,
} from '#/traffic/analytics/trafficAnalytics';

/** Period on the horizontal axis: the complete stored history. */
export const EFFICIENCY_CHART_SECONDS: number =
    TRAFFIC_HISTORY_INTERVAL_SECONDS * TRAFFIC_HISTORY_MAXIMUM_SAMPLES;

/**
 * Defines the plot area in chart units.
 */
export const EFFICIENCY_PLOT = Object.freeze({
    bottom: 86,
    height: 104,
    left: 30,
    right: 266,
    top: 8,
    width: 272,
});

/**
 * Holds one drawable efficiency value.
 */
export interface EfficiencyPlotPoint {
    readonly efficiency: number;
    readonly endSeconds: number;
    readonly x: number;
    readonly y: number;
}

/**
 * Converts simulated time to a horizontal position. The right edge is now.
 */
export function getEfficiencyPlotX(
    seconds: number,
    currentSeconds: number,
): number {
    const { left, right } = EFFICIENCY_PLOT;

    return (
        right -
        ((currentSeconds - seconds) / EFFICIENCY_CHART_SECONDS) * (right - left)
    );
}

/**
 * Converts an efficiency from 0 to 1 to a vertical position.
 */
export function getEfficiencyPlotY(efficiency: number): number {
    const { bottom, top } = EFFICIENCY_PLOT;

    return bottom - efficiency * (bottom - top);
}

/**
 * Splits the visible history into lines. An interval without vehicles has no
 * efficiency and leaves a gap instead of a misleading zero.
 */
export function createEfficiencyLines(
    history: readonly TrafficEfficiencyPoint[],
    currentSeconds: number,
): readonly (readonly EfficiencyPlotPoint[])[] {
    const lines: EfficiencyPlotPoint[][] = [];
    let line: EfficiencyPlotPoint[] = [];

    for (const { efficiency, endSeconds } of history) {
        if (endSeconds < currentSeconds - EFFICIENCY_CHART_SECONDS) {
            continue;
        }
        if (efficiency === null) {
            line = [];
            continue;
        }
        if (line.length === 0) {
            lines.push(line);
        }
        line.push({
            efficiency,
            endSeconds,
            x: getEfficiencyPlotX(endSeconds, currentSeconds),
            y: getEfficiencyPlotY(efficiency),
        });
    }

    return lines;
}
