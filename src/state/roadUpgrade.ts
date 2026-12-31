import {
    isHighwayProfile,
    isOneWayRoadProfile,
    type RoadPoint,
    type RoadProfile,
} from '#/roads/model';
import {
    changeRoadSectionProfile,
    findNearestRoadSegment,
    type RoadNetwork,
} from '#/roads/network';
import type { RoadServiceDepot } from '#/roadService/depot';
import type { SceneryObject } from '#/scenery/scenery';
import { validateChangedRoads } from '#/state/roadConstructionValidation';
import { describeRoadPreviewRejection } from '#/state/roadEditMessages';
import { refreshTrafficSignals } from '#/state/trafficSignalRefresh';

/**
 * Reports a road section with a new width, or why the player cannot have it.
 */
export type RoadUpgradeResult =
    | { readonly network: RoadNetwork; readonly rejection: null }
    | { readonly network: null; readonly rejection: string | null };

/**
 * Gives the road section at a point another profile.
 *
 * Without a road there, or with a road that already has the profile, nothing
 * happens and no reason is given.
 */
export function upgradeRoadSection(
    network: RoadNetwork,
    point: RoadPoint,
    profile: RoadProfile,
    scenery: readonly SceneryObject[] = [],
    depots: readonly RoadServiceDepot[] = [],
): RoadUpgradeResult {
    const segmentId = findNearestRoadSegment(network, point)?.segmentId;
    const segment = network.segments.find(({ id }) => id === segmentId);
    if (segment === undefined || segment.profile === profile) {
        return { network: null, rejection: null };
    }
    if (!canChangeProfile(segment.profile, profile)) {
        return {
            network: null,
            rejection:
                'A road keeps its directions. Choose a road with the same traffic directions.',
        };
    }

    const change = changeRoadSectionProfile(
        network,
        segment.id,
        point,
        profile,
    );
    if (!change.success) {
        return { network: null, rejection: null };
    }

    const validation = validateChangedRoads(
        network,
        change.network,
        [change.segment],
        scenery,
        depots,
    );
    if (!validation.isValid) {
        return {
            network: null,
            rejection: describeRoadPreviewRejection(validation.reason),
        };
    }

    return { network: refreshTrafficSignals(change.network), rejection: null };
}

/** One-way roads, two-way roads, and highways do not become each other. */
function canChangeProfile(current: RoadProfile, next: RoadProfile): boolean {
    return (
        isOneWayRoadProfile(current) === isOneWayRoadProfile(next) &&
        isHighwayProfile(current) === isHighwayProfile(next)
    );
}
