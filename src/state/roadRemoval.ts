import {
    findNearestRoadSegment,
    removeRoadSection,
    type RoadNetwork,
} from '#/roads/network';
import { findRoadProfileSupportIssues } from '#/roads/roadProfileSupport';
import { removeUnusedTurnLanes } from '#/state/turnLaneEditing';
import type { RoadPoint } from '#/roads/model';
import { describeRoadRemovalRejection } from '#/state/roadEditMessages';
import type { RoadUpgradeResult } from '#/state/roadUpgrade';
import { refreshTrafficSignals } from '#/state/trafficSignalRefresh';

/**
 * Removes the road section at a point, or reports why the player cannot.
 * Without a road there, nothing happens and no reason is given.
 */
export function removeRoad(
    network: RoadNetwork,
    point: RoadPoint,
): RoadUpgradeResult {
    const hit = findNearestRoadSegment(network, point);
    if (hit === null) return { network: null, rejection: null };

    const result = removeRoadSection(network, hit.segmentId, hit.point);
    if (!result.success) return { network: null, rejection: null };
    const changed: RoadNetwork = removeUnusedTurnLanes(result.network);

    // A deletion must not leave asymmetric roads that the network cannot
    // represent, for example an unequal profile join.
    const [issue] = findRoadProfileSupportIssues(changed);

    return issue === undefined
        ? { network: refreshTrafficSignals(changed), rejection: null }
        : {
              network: null,
              rejection: describeRoadRemovalRejection(issue.reason),
          };
}
