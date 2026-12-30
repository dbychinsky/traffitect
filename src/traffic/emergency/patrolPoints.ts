import { isHighwayProfile } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import { calculateDistance } from '#/roads/roadNetworkPrimitives';
import type { SceneryObject } from '#/scenery/scenery';
import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import { calculateLaneLength } from '#/traffic/routing/laneEndpoints';
import type { RoutingLanePosition } from '#/traffic/routing/model';

/** Room between a turn point and the end of its street. */
const DEAD_END_ROOM: number = 2;
/** A shorter street has no room for the turn away from its junction. */
const MINIMUM_LANE_LENGTH: number = 6;
/** A car that turns this close to a parking entrance would block it. */
const ENTRANCE_CLEARANCE: number = 4;

/**
 * Finds the places near the dead ends of the streets at which a patrol car can
 * turn around. It drives from one of them to the next; highways have none.
 */
export function resolvePatrolPoints(
    network: RoadNetwork,
    graph: LaneGraph,
    scenery: readonly SceneryObject[],
): readonly RoutingLanePosition[] {
    const entrances = scenery.filter(({ kind }) => kind === 'parking-entrance');
    const roadCounts: Map<string, number> = new Map();
    for (const { startNodeId, endNodeId } of network.segments) {
        for (const nodeId of [startNodeId, endNodeId]) {
            roadCounts.set(nodeId, (roadCounts.get(nodeId) ?? 0) + 1);
        }
    }

    return graph.lanes.flatMap((lane) => {
        const segment = network.segments.find(
            ({ id }) => id === lane.segmentId,
        );
        const length: number = calculateLaneLength(lane);
        const end = lane.centerline[lane.centerline.length - 1];

        return segment === undefined ||
            isHighwayProfile(segment.profile) ||
            lane.index !== 0 ||
            roadCounts.get(lane.endNodeId) !== 1 ||
            length < MINIMUM_LANE_LENGTH ||
            entrances.some(
                ({ position }) =>
                    calculateDistance(position, end) < ENTRANCE_CLEARANCE,
            )
            ? []
            : [{ distance: length - DEAD_END_ROOM, laneId: lane.id }];
    });
}
