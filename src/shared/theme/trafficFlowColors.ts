import { sceneColors } from '#/shared/theme/colors';

/**
 * Describes one step of the traffic flow colour scale.
 */
export interface TrafficFlowBand {
    readonly color: string;
    /** Lowest efficiency of the band, from 0 to 1. */
    readonly minimumEfficiency: number;
}

/**
 * Lists the colour scale from the worst to the best efficiency.
 *
 * The map overlay and its legend share it.
 */
export const TRAFFIC_FLOW_BANDS: readonly TrafficFlowBand[] = Object.freeze([
    { color: sceneColors.trafficFlowCongested, minimumEfficiency: 0 },
    { color: sceneColors.trafficFlowSlow, minimumEfficiency: 0.2 },
    { color: sceneColors.trafficFlowModerate, minimumEfficiency: 0.4 },
    { color: sceneColors.trafficFlowGood, minimumEfficiency: 0.6 },
    { color: sceneColors.trafficFlowFree, minimumEfficiency: 0.8 },
]);

/**
 * Returns the colour of an efficiency, or the neutral colour without data.
 */
export function getTrafficFlowColor(efficiency: number | undefined): string {
    if (efficiency === undefined) return sceneColors.trafficFlowUnknown;

    return TRAFFIC_FLOW_BANDS.reduce(
        (color, band) =>
            efficiency >= band.minimumEfficiency ? band.color : color,
        sceneColors.trafficFlowUnknown as string,
    );
}
