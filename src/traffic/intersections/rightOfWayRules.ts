import type { Lane, LaneConnection } from '#/traffic/lanes/laneGraph';
import type { LaneTangent } from '#/traffic/lanes/laneTangents';
import type { IntersectionConflict } from '#/traffic/intersections/intersectionConflicts';
import type { TrafficSignType } from '#/roads/trafficSigns';
import type {
    IntersectionPriorityDecision,
    IntersectionPriorityReason,
} from '#/traffic/intersections/priorityModel';
import { getRoadPriorityWeight } from '#/traffic/intersections/roadPriorityWeight';

/**
 * Describes the approach directions of the two movements of one conflict.
 */
export interface ApproachDirections {
    readonly first: LaneTangent;
    readonly second: LaneTangent;
}

/**
 * Contains everything a right-of-way rule may read about one conflict pair.
 */
export interface RightOfWayContext {
    readonly firstApproachControl?: TrafficSignType | null;
    readonly approachDirections: ApproachDirections;
    readonly conflict: IntersectionConflict;
    readonly firstConnection: LaneConnection;
    readonly firstSourceLane: Lane;
    readonly secondApproachControl?: TrafficSignType | null;
    readonly secondConnection: LaneConnection;
    readonly secondSourceLane: Lane;
}

/**
 * Describes the outcome of the right-of-way rule that applied to a conflict.
 */
export interface RightOfWayOutcome {
    readonly decision: IntersectionPriorityDecision;
    readonly reason: IntersectionPriorityReason;
}

/**
 * One step of the junction right-of-way procedure.
 *
 * A rule returns an outcome when it decides the conflict, or null to pass the
 * conflict to the next rule.
 */
export interface RightOfWayRule {
    readonly evaluate: (context: RightOfWayContext) => RightOfWayOutcome | null;
    readonly id: string;
}

const SIDE_ANGLE_TOLERANCE: number = Math.PI / 6;
const SAME_DIRECTION_ANGLE_TOLERANCE: number = Math.PI / 9;
const SAME_DIRECTION_DOT_THRESHOLD: number = Math.cos(
    SAME_DIRECTION_ANGLE_TOLERANCE,
);
const SIDE_CROSS_THRESHOLD: number = Math.sin(SIDE_ANGLE_TOLERANCE);

/**
 * The road with the higher weight goes first.
 */
export const roadWeightRule: RightOfWayRule = {
    evaluate: (context) => {
        const firstWeight: number = getRoadPriorityWeight(
            context.firstSourceLane.roadProfile,
        );
        const secondWeight: number = getRoadPriorityWeight(
            context.secondSourceLane.roadProfile,
        );

        if (firstWeight === secondWeight) {
            return null;
        }

        return {
            decision:
                firstWeight < secondWeight ? 'first-yields' : 'second-yields',
            reason: 'priority-to-heavier-road',
        };
    },
    id: 'road-weight',
};

/**
 * Applies STOP and YIELD controls before the default road-priority rules.
 *
 * Either controlled approach yields to an uncontrolled approach. When both
 * approaches have signs, the default road-priority rules decide the conflict.
 */
export const trafficSignRule: RightOfWayRule = {
    evaluate: (context) => {
        const firstControl: TrafficSignType | null =
            context.firstApproachControl ?? null;
        const secondControl: TrafficSignType | null =
            context.secondApproachControl ?? null;

        if (firstControl === 'stop' && secondControl === null) {
            return {
                decision: 'first-yields',
                reason: 'traffic-sign-control',
            };
        }

        if (secondControl === 'stop' && firstControl === null) {
            return {
                decision: 'second-yields',
                reason: 'traffic-sign-control',
            };
        }

        if (firstControl === 'yield' && secondControl === null) {
            return {
                decision: 'first-yields',
                reason: 'traffic-sign-control',
            };
        }

        if (secondControl === 'yield' && firstControl === null) {
            return {
                decision: 'second-yields',
                reason: 'traffic-sign-control',
            };
        }

        return null;
    },
    id: 'traffic-sign-control',
};

/**
 * On roads of equal weight, a left turn yields to oncoming straight and right
 * movements.
 */
export const leftTurnYieldsRule: RightOfWayRule = {
    evaluate: (context) => {
        if (!isOpposingDirection(context.approachDirections)) {
            return null;
        }

        const first: LaneConnection = context.firstConnection;
        const second: LaneConnection = context.secondConnection;

        if (first.movement === 'left' && second.movement !== 'left') {
            return {
                decision: 'first-yields',
                reason: getLeftTurnReason(second),
            };
        }

        if (second.movement === 'left' && first.movement !== 'left') {
            return {
                decision: 'second-yields',
                reason: getLeftTurnReason(first),
            };
        }

        return null;
    },
    id: 'left-turn-yields',
};

/**
 * On roads of equal weight, the movement with conflicting traffic on its right
 * yields.
 *
 * This is the last rule, so it always returns an outcome.
 */
export const priorityToRightRule: RightOfWayRule = {
    evaluate: (context) => {
        const directionDot: number = dotProduct(
            context.approachDirections.first,
            context.approachDirections.second,
        );

        if (directionDot >= SAME_DIRECTION_DOT_THRESHOLD) {
            return {
                decision: 'unresolved',
                reason: 'same-direction-conflict',
            };
        }

        if (directionDot <= -SAME_DIRECTION_DOT_THRESHOLD) {
            return {
                decision: 'unresolved',
                reason: 'opposing-direction-conflict',
            };
        }

        // The right side of a vehicle is the positive XZ normal (-z, x), as in
        // the lane offsets of laneGraph.ts.
        // Traffic approaching from the right of the first vehicle travels
        // toward its left, which gives a negative cross product.
        const directionCross: number = crossProduct(
            context.approachDirections.first,
            context.approachDirections.second,
        );

        if (directionCross < -SIDE_CROSS_THRESHOLD) {
            return { decision: 'first-yields', reason: 'priority-to-right' };
        }

        if (directionCross > SIDE_CROSS_THRESHOLD) {
            return { decision: 'second-yields', reason: 'priority-to-right' };
        }

        return {
            decision: 'unresolved',
            reason: 'ambiguous-approach-directions',
        };
    },
    id: 'priority-to-right',
};

/**
 * Lists the junction right-of-way rules in the order in which they apply.
 *
 * There are no signs or traffic lights yet.
 * A future sign or light rule goes in front of the road weight rule.
 */
export const RIGHT_OF_WAY_RULES: readonly RightOfWayRule[] = Object.freeze([
    trafficSignRule,
    roadWeightRule,
    leftTurnYieldsRule,
    priorityToRightRule,
]);

/**
 * Applies the right-of-way rules in order and returns the first outcome.
 */
export function resolveRightOfWay(
    context: RightOfWayContext,
    rules: readonly RightOfWayRule[] = RIGHT_OF_WAY_RULES,
): RightOfWayOutcome {
    for (const rule of rules) {
        const outcome: RightOfWayOutcome | null = rule.evaluate(context);

        if (outcome !== null) {
            return outcome;
        }
    }

    return { decision: 'unresolved', reason: 'ambiguous-approach-directions' };
}

function isOpposingDirection(directions: ApproachDirections): boolean {
    return (
        dotProduct(directions.first, directions.second) <=
        -SAME_DIRECTION_DOT_THRESHOLD
    );
}

function getLeftTurnReason(
    oncomingConnection: LaneConnection,
): IntersectionPriorityReason {
    return oncomingConnection.movement === 'right'
        ? 'left-turn-yields-to-oncoming-right'
        : 'left-turn-yields-to-oncoming-straight';
}

function dotProduct(first: LaneTangent, second: LaneTangent): number {
    return first.x * second.x + first.z * second.z;
}

function crossProduct(first: LaneTangent, second: LaneTangent): number {
    return first.x * second.z - first.z * second.x;
}
