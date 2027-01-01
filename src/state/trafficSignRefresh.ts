import type { RoadNetwork, RoadSegment } from '#/roads/network';
import { getTrafficSigns, type TrafficSign } from '#/roads/trafficSigns';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { createTrafficSignPlacements } from '#/traffic/signs/trafficSignPlacement';

/**
 * Puts the signs at both ends of a road beside its pavement again. A sign would
 * otherwise stand on the asphalt after the road becomes wider.
 */
export function refreshTrafficSigns(
    network: RoadNetwork,
    { endNodeId, startNodeId }: RoadSegment,
): RoadNetwork {
    const signs: readonly TrafficSign[] = getTrafficSigns(network);
    const isMoved = ({ nodeId }: TrafficSign): boolean =>
        nodeId === startNodeId || nodeId === endNodeId;
    if (!signs.some(isMoved)) return network;

    const placements = createTrafficSignPlacements(
        network,
        buildLaneGraph(network),
    );

    return {
        ...network,
        trafficSigns: signs.map((sign) => {
            const placement = isMoved(sign)
                ? placements.find(
                      ({ nodeId, segmentId }) =>
                          nodeId === sign.nodeId &&
                          segmentId === sign.segmentId,
                  )
                : undefined;

            return placement === undefined
                ? sign
                : {
                      ...sign,
                      headingRadians: placement.headingRadians,
                      position: placement.position,
                  };
        }),
    };
}
