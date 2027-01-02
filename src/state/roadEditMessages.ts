import {
    isHighwayProfile,
    isOneWayRoadProfile,
    type RoadPreviewValidationReason,
    type RoadProfile,
} from '#/roads/model';
import type { SidewalkType } from '#/roads/sidewalkTypes';
import type { RoadProfileSupportIssueReason } from '#/roads/roadProfileSupport';
import type { TurnLaneEdit, TurnLaneRejection } from '#/roads/turnLanes';

/**
 * Returns a concise player-facing reason why a road preview is rejected.
 */
export function describeRoadPreviewRejection(
    reason: RoadPreviewValidationReason | undefined,
): string {
    switch (reason) {
        case 'blocked-by-building':
            return 'A building is in the way, and buildings cannot be moved. Choose another place or a narrower road.';
        case 'blocked-by-site':
            return 'The road would cut off the parking or the entrance of a building. Choose another place or a narrower road.';
        case 'duplicate-segment':
            return 'These points are already joined by a road.';
        case 'invalid-node':
            return 'The road cannot start or end at this point.';
        case 'invalid-route':
            return 'Vehicles could not drive along this road.';
        case 'junction-too-acute':
            return 'Roads must meet at an angle of at least 20 degrees.';
        case 'no-pedestrian-passage':
            return 'There is no room for a sidewalk between the road and a building. Choose another place or a narrower road.';
        case 'same-road-segment':
            return 'A curve cannot start and end on the same road section.';
        case 'transition-too-short':
            return 'There is not enough room here for a smooth change of the road width. Use a longer road section.';
        case 'unsupported-profile-geometry':
            return 'Unsupported geometry: the curve is too tight for this road.';
        case 'zero-length-segment':
            return 'The road is too short.';
        case undefined:
            return 'Invalid placement';
    }
}

/** Returns a player-facing reason why a road cannot have a turn lane. */
export function describeTurnLaneRejection(reason: TurnLaneRejection): string {
    switch (reason) {
        case 'no-junction':
            return 'Turn lanes need an intersection. Point at the road in front of one.';
        case 'no-room':
            return 'The road is too short for a turn lane. Point at a longer road.';
        case 'no-turn':
            return 'No road leads to this side of the intersection. Choose the other turn lane.';
        case 'unsupported-road':
            return 'Only two-way roads with two or four lanes can have turn lanes. Change the road type first.';
    }
}

/**
 * Returns a concise player-facing reason why a road removal is rejected.
 */
export function describeRoadRemovalRejection(
    reason: RoadProfileSupportIssueReason,
): string {
    switch (reason) {
        case 'invalid-road-strip':
            return 'This section cannot be removed: the remaining road would be invalid. Give the neighbouring roads the same type first.';
        case 'invalid-junction':
            return 'This section cannot be removed: the remaining junction could not be built. Give the neighbouring roads the same type first.';
    }
}

/** Returns why a road cannot become a road with other directions. */
export function describeProfileChangeRejection(
    current: RoadProfile,
    next: RoadProfile,
): string {
    if (isHighwayProfile(current)) {
        return 'A highway cannot become a street. Remove it and build a street instead.';
    }
    if (isHighwayProfile(next)) {
        return 'A street cannot become a highway. Remove it and build a highway instead.';
    }

    return isOneWayRoadProfile(current)
        ? 'This road is one-way. Select the One-way road button to change it.'
        : 'This road is two-way. Select the Two-way road button to change it.';
}

/** Returns why a click of an upgrade tool would leave a road as it is. */
export function describeUnchangedRoad({
    sidewalkEdit,
    turnLaneEdit,
}: {
    readonly sidewalkEdit: SidewalkType | null;
    readonly turnLaneEdit: TurnLaneEdit | null;
}): string {
    if (turnLaneEdit === 'remove')
        return 'There is no turn lane to remove here.';
    if (turnLaneEdit !== null)
        return 'This approach already has this turn lane.';

    return sidewalkEdit === null
        ? 'This road already has this type. Choose another road type.'
        : 'This road already has this sidewalk. Choose another sidewalk.';
}
