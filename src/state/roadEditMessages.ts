import type { RoadPreviewValidationReason } from '#/roads/model';
import type { RoadProfileSupportIssueReason } from '#/roads/roadProfileSupport';
import type { TurnLaneRejection } from '#/roads/turnLanes';

/**
 * Returns a concise player-facing reason why a road preview is rejected.
 */
export function describeRoadPreviewRejection(
    reason: RoadPreviewValidationReason | undefined,
): string {
    switch (reason) {
        case 'blocked-by-building':
            return 'A building is in the way. Buildings cannot be moved.';
        case 'blocked-by-site':
            return 'The road would cut off the parking or the entrance of a building.';
        case 'duplicate-segment':
            return 'These points are already joined by a road.';
        case 'invalid-node':
            return 'The road cannot start or end at this point.';
        case 'invalid-route':
            return 'Vehicles could not drive along this road.';
        case 'junction-too-acute':
            return 'Roads must meet at an angle of at least 20 degrees.';
        case 'no-pedestrian-passage':
            return 'There is no room for a sidewalk between the road and a building.';
        case 'same-road-segment':
            return 'A curve cannot start and end on the same road section.';
        case 'transition-too-short':
            return 'There is not enough room here for a smooth change of the road width.';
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
            return 'The road is too short for a turn lane.';
        case 'no-turn':
            return 'No road leads to this side of the intersection.';
        case 'unsupported-road':
            return 'Only two-lane and four-lane two-way roads can have turn lanes.';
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
            return 'This section cannot be removed: the remaining road geometry would be invalid.';
        case 'invalid-junction':
            return 'This section cannot be removed: the remaining junction could not be built.';
    }
}
