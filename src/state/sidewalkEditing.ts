import type { RoadPoint, RoadSegmentId } from '#/roads/model';
import {
    findNearestRoadSegment,
    type RoadNetwork,
    type RoadSegment,
} from '#/roads/network';
import {
    setRoadSidewalkType,
    supportsSidewalk,
    type SidewalkType,
} from '#/roads/sidewalkTypes';
import { findTurningCircles } from '#/roads/turningCircles';
import type { RoadServiceDepot } from '#/roadService/depot';
import type { SceneryObject } from '#/scenery/scenery';
import { findTerritoryConflict } from '#/scenery/territory';
import type { RoadUpgradeResult } from '#/state/roadUpgrade';

/**
 * Gives the complete road at a point another sidewalk on both sides.
 *
 * A road is never divided for a sidewalk, so its lanes and the routes over them
 * stay the same. All parts of a turning circle change together. Without a road
 * there, or with a road that already has the sidewalk, nothing happens.
 */
export function editRoadSidewalk(
    network: RoadNetwork,
    point: RoadPoint,
    type: SidewalkType,
    scenery: readonly SceneryObject[] = [],
    depots: readonly RoadServiceDepot[] = [],
): RoadUpgradeResult {
    const segmentId = findNearestRoadSegment(network, point)?.segmentId;
    const segment = network.segments.find(({ id }) => id === segmentId);
    if (segment === undefined) return { network: null, rejection: null };
    if (!supportsSidewalk(segment.profile)) {
        return {
            network: null,
            rejection: 'A highway cannot have a sidewalk. Point at a street.',
        };
    }

    const circle = findTurningCircles(network).find(({ segmentIds }) =>
        segmentIds.has(segment.id),
    );
    const changedIds: ReadonlySet<RoadSegmentId> =
        circle?.segmentIds ?? new Set([segment.id]);
    const changed: RoadNetwork = [...changedIds].reduce(
        (result, id) => setRoadSidewalkType(result, id, type),
        network,
    );
    if (changed === network) return { network: null, rejection: null };

    const changedSegments: readonly RoadSegment[] = changed.segments.filter(
        ({ id }) => changedIds.has(id),
    );

    return findTerritoryConflict(
        network,
        changed,
        changedSegments,
        scenery,
        depots,
    ) === null
        ? { network: changed, rejection: null }
        : {
              network: null,
              rejection:
                  'There is no room for this sidewalk between the road and a building or its yard. Choose a narrower sidewalk.',
          };
}
