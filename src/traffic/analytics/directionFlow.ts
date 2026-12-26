import type { LaneDirection } from '#/traffic/lanes/laneGraph';
import { TRAFFIC_WINDOW_SECONDS } from '#/traffic/analytics/trafficAnalytics';
import {
    divide,
    type TrafficHistorySample,
} from '#/traffic/analytics/trafficMetrics';

const TIME_EPSILON: number = 0.000001;

/** Identifies one travel direction of a road: `<segment id>:<direction>`. */
export type RoadDirectionId = string;

/**
 * Creates the identifier of one travel direction of a road.
 */
export function createRoadDirectionId(
    segmentId: string,
    direction: LaneDirection,
): RoadDirectionId {
    return `${segmentId}:${direction}`;
}

/**
 * Combines lane totals into the recent flow efficiency of each road direction.
 *
 * It covers the finished intervals within the current statistics window. A
 * direction without vehicles in that period is omitted. Totals are summed
 * before the division, so a busy lane weighs more than an almost empty one.
 */
export function calculateDirectionEfficiencies(
    history: readonly TrafficHistorySample[],
): ReadonlyMap<RoadDirectionId, number> {
    const windowStartSeconds: number =
        (history.at(-1)?.endSeconds ?? 0) -
        TRAFFIC_WINDOW_SECONDS -
        TIME_EPSILON;
    const totals: Map<
        RoadDirectionId,
        { freeFlowSeconds: number; vehicleSeconds: number }
    > = new Map();

    for (const sample of history) {
        if (sample.startSeconds < windowStartSeconds) continue;

        for (const [laneId, lane] of sample.lanes) {
            // A lane identifier is its direction identifier and its index.
            const directionId: RoadDirectionId = laneId.slice(
                0,
                laneId.lastIndexOf(':'),
            );
            const total = totals.get(directionId) ?? {
                freeFlowSeconds: 0,
                vehicleSeconds: 0,
            };
            total.freeFlowSeconds += lane.freeFlowSeconds;
            total.vehicleSeconds += lane.vehicleSeconds;
            totals.set(directionId, total);
        }
    }

    const efficiencies: Map<RoadDirectionId, number> = new Map();
    for (const [directionId, total] of totals) {
        const efficiency: number | null = divide(
            total.freeFlowSeconds,
            total.vehicleSeconds,
        );
        if (efficiency !== null) efficiencies.set(directionId, efficiency);
    }
    return efficiencies;
}
