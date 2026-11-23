import type { RoadNodeId } from '#/roads/model';
import type { LaneConnectionId } from '#/traffic/lanes/laneGraph';
import type {
    IntersectionConflict,
    UnresolvedIntersectionMovement,
} from '#/traffic/intersections/intersectionConflicts';

/**
 * Describes which movement must yield for one geometric conflict.
 */
export type IntersectionPriorityDecision =
    'first-yields' | 'second-yields' | 'unresolved';

/**
 * Explains the rule or ambiguity behind a priority decision.
 */
export type IntersectionPriorityReason =
    | 'ambiguous-approach-directions'
    | 'invalid-approach-tangent'
    | 'left-turn-yields-to-oncoming-right'
    | 'left-turn-yields-to-oncoming-straight'
    | 'merging-without-context'
    | 'missing-connection'
    | 'opposing-direction-conflict'
    | 'priority-to-heavier-road'
    | 'priority-to-right'
    | 'same-direction-conflict'
    | 'traffic-sign-control'
    | 'unresolved-movement';

/**
 * Contains one priority result and its source geometric conflict.
 */
export interface IntersectionPriorityDecisionEntry {
    readonly conflict: IntersectionConflict;
    readonly decision: IntersectionPriorityDecision;
    readonly firstConnectionId: LaneConnectionId;
    readonly nodeId: RoadNodeId;
    readonly reason: IntersectionPriorityReason;
    readonly secondConnectionId: LaneConnectionId;
}

/**
 * Exposes one representative directed cycle for each group of movements whose
 * pairwise yield relationships wait on each other.
 *
 * Each yielding movement is followed by the movement it yields to.
 */
export interface IntersectionPriorityCycle {
    readonly connectionIds: readonly LaneConnectionId[];
    readonly nodeId: RoadNodeId;
}

/**
 * Contains deterministic priority decisions, preserved unresolved movements,
 * and cycles.
 */
export interface IntersectionPriorityGraph {
    readonly cycles: readonly IntersectionPriorityCycle[];
    readonly decisions: readonly IntersectionPriorityDecisionEntry[];
    readonly unresolvedMovements: readonly UnresolvedIntersectionMovement[];
}
