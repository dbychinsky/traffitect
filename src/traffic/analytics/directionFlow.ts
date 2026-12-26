import type { LaneDirection, LaneId } from '#/traffic/lanes/laneGraph';
import {
    divide,
    type RoadDirectionId,
    type TrafficTotals,
} from '#/traffic/analytics/trafficMetrics';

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
 * Combines the lane totals of several periods into the flow efficiency of each
 * road direction.
 *
 * A direction without vehicles in these periods is omitted. Totals are summed
 * before the division, so a busy lane weighs more than an almost empty one.
 */
export function calculateDirectionEfficiencies(
    periods: readonly ReadonlyMap<LaneId, TrafficTotals>[],
): ReadonlyMap<RoadDirectionId, number> {
    const totals: Map<
        RoadDirectionId,
        { freeFlowSeconds: number; vehicleSeconds: number }
    > = new Map();

    for (const lanes of periods) {
        for (const [laneId, lane] of lanes) {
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
