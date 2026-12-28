import type { Lane, LaneGraph, LaneId } from '#/traffic/lanes/laneGraph';

const MINIMUM_LANE_LENGTH: number = 0.000001;

/**
 * Identifies a lane that starts or ends at the boundary of the road network.
 */
export interface LaneEndpoint {
    readonly laneId: LaneId;
    readonly length: number;
}

/**
 * Returns lanes that begin at an external node, sorted by lane ID.
 */
export function findEntryLaneEndpoints(
    graph: LaneGraph,
): readonly LaneEndpoint[] {
    const externalNodeIds: ReadonlySet<string> = createExternalNodeIds(
        graph.lanes,
    );

    return createLaneEndpoints(
        graph.lanes.filter((lane) => externalNodeIds.has(lane.startNodeId)),
    );
}

/**
 * Returns lanes that end at an external node, sorted by lane ID.
 */
export function findExitLaneEndpoints(
    graph: LaneGraph,
): readonly LaneEndpoint[] {
    const externalNodeIds: ReadonlySet<string> = createExternalNodeIds(
        graph.lanes,
    );

    return createLaneEndpoints(
        graph.lanes.filter((lane) => externalNodeIds.has(lane.endNodeId)),
    );
}

function createExternalNodeIds(lanes: readonly Lane[]): ReadonlySet<string> {
    const segmentIdsByNodeId: Map<string, Set<string>> = new Map();

    for (const lane of lanes) {
        for (const nodeId of [lane.startNodeId, lane.endNodeId]) {
            const segmentIds: Set<string> =
                segmentIdsByNodeId.get(nodeId) ?? new Set<string>();

            segmentIds.add(lane.segmentId);
            segmentIdsByNodeId.set(nodeId, segmentIds);
        }
    }

    return new Set(
        [...segmentIdsByNodeId.entries()]
            .filter(([, segmentIds]) => segmentIds.size === 1)
            .map(([nodeId]) => nodeId),
    );
}

function createLaneEndpoints(lanes: readonly Lane[]): readonly LaneEndpoint[] {
    return Object.freeze(
        lanes
            .map((lane) => createLaneEndpoint(lane))
            .filter((endpoint): endpoint is LaneEndpoint => endpoint !== null)
            .sort(compareLaneEndpoints),
    );
}

function createLaneEndpoint(lane: Lane): LaneEndpoint | null {
    const distance: number = calculateLaneLength(lane);

    return distance > MINIMUM_LANE_LENGTH
        ? Object.freeze({ laneId: lane.id, length: distance })
        : null;
}

/**
 * Returns the length of a lane centerline.
 */
export function calculateLaneLength(lane: Lane): number {
    let length: number = 0;

    for (let index: number = 1; index < lane.centerline.length; index += 1) {
        length += Math.hypot(
            lane.centerline[index].x - lane.centerline[index - 1].x,
            lane.centerline[index].z - lane.centerline[index - 1].z,
        );
    }

    return length;
}

function compareLaneEndpoints(
    first: LaneEndpoint,
    second: LaneEndpoint,
): number {
    return first.laneId.localeCompare(second.laneId);
}
