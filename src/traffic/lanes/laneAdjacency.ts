import type { Lane, LaneGraph, LaneId } from '#/traffic/lanes/laneGraph';

/**
 * Identifies an adjacent lane relative to the driver's direction of travel.
 */
export type LaneChangeDirection = 'left' | 'right';

/**
 * Resolves a physical neighbor without implying that crossing is permitted.
 *
 * Marking restrictions, usable distance, and route continuation must be
 * validated separately before a maneuver can be requested or executed.
 */
export function findAdjacentLane(
    graph: LaneGraph,
    sourceLaneId: LaneId,
    direction: LaneChangeDirection,
): Lane | null {
    const source: Lane | undefined = graph.lanes.find(
        (lane) => lane.id === sourceLaneId,
    );
    if (source === undefined) {
        return null;
    }

    const targetIndex: number = source.index + (direction === 'left' ? 1 : -1);
    return (
        graph.lanes.find(
            (lane) =>
                lane.segmentId === source.segmentId &&
                lane.direction === source.direction &&
                lane.index === targetIndex,
        ) ?? null
    );
}
