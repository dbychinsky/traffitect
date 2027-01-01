import {
    getBaseRoadProfile,
    type BaseRoadProfile,
    type RoadProfileDefinition,
} from '#/roads/model';

/**
 * Right-of-way weight of each road profile at an uncontrolled junction.
 *
 * The weight belongs to the whole road, not to one of its lanes.
 * A movement that approaches on a road with a higher weight goes first.
 * The smallest road weighs 1, a two-lane road 2, and a four-lane road 4.
 * Every profile weighs its total number of lanes, so asymmetric profiles
 * weigh 3 (1 + 2 and 2 + 1 lanes) or 5 (2 + 3 and 3 + 2 lanes).
 * Turn lanes do not change the weight of a road.
 */
export const ROAD_PRIORITY_WEIGHTS: Readonly<Record<BaseRoadProfile, number>> =
    Object.freeze({
        'asymmetric-1-forward-2-backward': 3,
        'asymmetric-2-forward-1-backward': 3,
        'asymmetric-2-forward-3-backward': 5,
        'asymmetric-3-forward-2-backward': 5,
        'four-lane': 4,
        highway: 2,
        'one-way-four-lane': 4,
        'one-way-one-lane': 1,
        'one-way-two-lane': 2,
        'two-lane': 2,
    });

/**
 * Returns the junction right-of-way weight of a road profile.
 */
export function getRoadPriorityWeight(profile: RoadProfileDefinition): number {
    return ROAD_PRIORITY_WEIGHTS[getBaseRoadProfile(profile)];
}
