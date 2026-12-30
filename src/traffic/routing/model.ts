import type { RoadSegmentId } from '#/roads/model';
import type { LaneConnectionId, LaneId } from '#/traffic/lanes/laneGraph';

/**
 * Identifies the directed lane position used as a route endpoint.
 */
export interface RoutingLanePosition {
    readonly distance: number;
    readonly laneId: LaneId;
}

/**
 * Identifies one directed path element in a calculated route.
 */
export interface RoutingStep {
    readonly id: LaneConnectionId | LaneId;
    readonly kind: 'connection' | 'lane';
}

/**
 * Represents a legal route between two directed positions in a lane graph.
 */
export interface CalculatedRoute {
    /**
     * Travel time that the search minimized, in seconds.
     *
     * It includes the delays and preferences of the search options.
     */
    readonly costSeconds: number;
    readonly destination: RoutingLanePosition;
    /** Physical length in world units. */
    readonly distance: number;
    /**
     * Roads of a plan with a lane change. Without one, the steps contain them.
     */
    readonly plannedSegmentIds?: readonly RoadSegmentId[];
    readonly start: RoutingLanePosition;
    readonly steps: readonly RoutingStep[];
}

/**
 * Describes why a requested route cannot be calculated.
 */
export type RoutingFailureReason =
    'invalid-destination' | 'invalid-start' | 'unreachable';

/**
 * Contains either a calculated route or an explicit routing failure.
 */
export type RoutingResult =
    | { readonly route: CalculatedRoute; readonly success: true }
    | { readonly reason: RoutingFailureReason; readonly success: false };
