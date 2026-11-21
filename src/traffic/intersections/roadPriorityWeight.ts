import type { RoadProfile } from '#/roads/model';

/**
 * Right-of-way weight of each road profile at an uncontrolled junction.
 *
 * The weight belongs to the whole road, not to one of its lanes.
 * A movement that approaches on a road with a higher weight goes first.
 * The smallest road weighs 1, a two-lane road 2, and a four-lane road 4.
 */
export const ROAD_PRIORITY_WEIGHTS: Readonly<Record<RoadProfile, number>> =
    Object.freeze({
        'four-lane': 4,
        'one-way-four-lane': 4,
        'one-way-one-lane': 1,
        'one-way-two-lane': 2,
        'two-lane': 2,
    });

/**
 * Returns the junction right-of-way weight of a road profile.
 */
export function getRoadPriorityWeight(profile: RoadProfile): number {
    return ROAD_PRIORITY_WEIGHTS[profile];
}
