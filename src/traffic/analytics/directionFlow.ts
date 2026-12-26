import type { LaneDirection, LaneId } from '#/traffic/lanes/laneGraph';
import type { RoadDirectionId } from '#/traffic/analytics/trafficMetrics';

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
 * Creates the identifier of one lane from its road direction and its index.
 */
export function createDirectionLaneId(
    directionId: RoadDirectionId,
    laneIndex: number,
): LaneId {
    return `${directionId}:${laneIndex}`;
}
