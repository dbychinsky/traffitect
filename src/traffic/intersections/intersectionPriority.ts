import type {
    Lane,
    LaneConnection,
    LaneConnectionId,
    LaneGraph,
} from '#/traffic/lanes/laneGraph';
import {
    getLaneEndTangent,
    type LaneTangent,
} from '#/traffic/lanes/laneTangents';
import type {
    IntersectionConflict,
    IntersectionConflictGraph,
    UnresolvedIntersectionMovement,
} from '#/traffic/intersections/intersectionConflicts';
import { detectPriorityCycles } from '#/traffic/intersections/priorityCycles';
import type {
    IntersectionPriorityDecision,
    IntersectionPriorityDecisionEntry,
    IntersectionPriorityGraph,
    IntersectionPriorityReason,
} from '#/traffic/intersections/priorityModel';
import {
    resolveRightOfWay,
    type ApproachDirections,
    type RightOfWayOutcome,
} from '#/traffic/intersections/rightOfWayRules';
import { getTrafficSignControl, type TrafficSign } from '#/roads/trafficSigns';
import type { ApproachControl } from '#/roads/markings/roadMarkingConfiguration';

export type {
    IntersectionPriorityCycle,
    IntersectionPriorityDecision,
    IntersectionPriorityDecisionEntry,
    IntersectionPriorityGraph,
    IntersectionPriorityReason,
} from '#/traffic/intersections/priorityModel';

/**
 * Resolves deterministic uncontrolled-intersection priorities from valid
 * conflicts.
 *
 * This function validates the movements of each conflict and builds the result.
 * The right-of-way decision itself comes from the ordered rules in
 * `rightOfWayRules.ts`.
 */
export function buildIntersectionPriorities(
    laneGraph: LaneGraph,
    conflictGraph: IntersectionConflictGraph,
    trafficSigns: readonly TrafficSign[] = [],
    approachControls?: readonly ApproachControl[],
): IntersectionPriorityGraph {
    const connectionsById: ReadonlyMap<LaneConnectionId, LaneConnection> =
        new Map(
            laneGraph.connections.map((connection) => [
                connection.id,
                connection,
            ]),
        );
    const lanesById: ReadonlyMap<string, Lane> = new Map(
        laneGraph.lanes.map((lane) => [lane.id, lane]),
    );
    const unresolvedMovementIds: ReadonlySet<LaneConnectionId> = new Set(
        conflictGraph.unresolvedMovements.map(
            (movement) => movement.connectionId,
        ),
    );
    const trafficSignNetwork = {
        nodes: [],
        segments: [],
        trafficSigns,
        markingConfiguration:
            approachControls === undefined ? undefined : { approachControls },
    };
    const decisions: readonly IntersectionPriorityDecisionEntry[] =
        uniqueConflicts(conflictGraph.conflicts).map((conflict) =>
            resolveConflictPriority(
                conflict,
                connectionsById,
                lanesById,
                unresolvedMovementIds,
                trafficSignNetwork,
            ),
        );
    const immutableDecisions: readonly IntersectionPriorityDecisionEntry[] =
        Object.freeze(decisions.map((decision) => Object.freeze(decision)));

    return Object.freeze({
        cycles: detectPriorityCycles(immutableDecisions),
        decisions: immutableDecisions,
        unresolvedMovements: Object.freeze(
            [...conflictGraph.unresolvedMovements]
                .sort(compareUnresolvedMovements)
                .map((movement) => Object.freeze({ ...movement })),
        ),
    });
}

function uniqueConflicts(
    conflicts: readonly IntersectionConflict[],
): readonly IntersectionConflict[] {
    const orderedConflicts: readonly IntersectionConflict[] = conflicts
        .map(normalizeConflict)
        .sort(compareConflicts);
    const seenPairs: Set<string> = new Set();

    return orderedConflicts.filter((conflict) => {
        const pairKey: string = createConflictPairKey(conflict);

        if (seenPairs.has(pairKey)) {
            return false;
        }

        seenPairs.add(pairKey);
        return true;
    });
}

function normalizeConflict(
    conflict: IntersectionConflict,
): IntersectionConflict {
    if (
        conflict.firstConnectionId.localeCompare(conflict.secondConnectionId) <=
        0
    ) {
        return conflict;
    }

    return {
        firstConnectionId: conflict.secondConnectionId,
        firstPathInterval: conflict.secondPathInterval,
        nodeId: conflict.nodeId,
        secondConnectionId: conflict.firstConnectionId,
        secondPathInterval: conflict.firstPathInterval,
        type: conflict.type,
    };
}

function createConflictPairKey(conflict: IntersectionConflict): string {
    return `${conflict.nodeId}|${conflict.firstConnectionId}|${conflict.secondConnectionId}`;
}

function resolveConflictPriority(
    conflict: IntersectionConflict,
    connectionsById: ReadonlyMap<LaneConnectionId, LaneConnection>,
    lanesById: ReadonlyMap<string, Lane>,
    unresolvedMovementIds: ReadonlySet<LaneConnectionId>,
    trafficSignNetwork: Parameters<typeof getTrafficSignControl>[0],
): IntersectionPriorityDecisionEntry {
    const firstConnection: LaneConnection | undefined = connectionsById.get(
        conflict.firstConnectionId,
    );
    const secondConnection: LaneConnection | undefined = connectionsById.get(
        conflict.secondConnectionId,
    );

    if (firstConnection === undefined || secondConnection === undefined) {
        return createDecision(conflict, 'unresolved', 'missing-connection');
    }

    if (
        unresolvedMovementIds.has(firstConnection.id) ||
        unresolvedMovementIds.has(secondConnection.id)
    ) {
        return createDecision(conflict, 'unresolved', 'unresolved-movement');
    }

    const firstSourceLane: Lane | undefined = lanesById.get(
        firstConnection.sourceLaneId,
    );
    const secondSourceLane: Lane | undefined = lanesById.get(
        secondConnection.sourceLaneId,
    );
    const approachDirections: ApproachDirections | null =
        resolveApproachDirections(firstSourceLane, secondSourceLane);

    // A merge without usable approach data keeps its merge-specific reason, as
    // it did before merges were ordered by the right-of-way rules.
    if (
        firstSourceLane === undefined ||
        secondSourceLane === undefined ||
        approachDirections === null
    ) {
        return createDecision(
            conflict,
            'unresolved',
            conflict.type === 'merging'
                ? 'merging-without-context'
                : 'invalid-approach-tangent',
        );
    }

    const outcome: RightOfWayOutcome = resolveRightOfWay({
        approachDirections,
        conflict,
        firstConnection,
        firstSourceLane,
        firstApproachControl: getTrafficSignControl(trafficSignNetwork, {
            nodeId: conflict.nodeId,
            segmentId: firstSourceLane.segmentId,
        }),
        secondConnection,
        secondSourceLane,
        secondApproachControl: getTrafficSignControl(trafficSignNetwork, {
            nodeId: conflict.nodeId,
            segmentId: secondSourceLane.segmentId,
        }),
    });

    // Two merging movements that no rule can order keep their own reason.
    if (outcome.decision === 'unresolved' && conflict.type === 'merging') {
        return createDecision(
            conflict,
            'unresolved',
            'merging-without-context',
        );
    }

    return createDecision(conflict, outcome.decision, outcome.reason);
}

function resolveApproachDirections(
    firstLane: Lane | undefined,
    secondLane: Lane | undefined,
): ApproachDirections | null {
    const firstDirection: LaneTangent | null =
        firstLane === undefined ? null : getLaneEndTangent(firstLane);
    const secondDirection: LaneTangent | null =
        secondLane === undefined ? null : getLaneEndTangent(secondLane);

    return firstDirection === null || secondDirection === null
        ? null
        : { first: firstDirection, second: secondDirection };
}

function createDecision(
    conflict: IntersectionConflict,
    decision: IntersectionPriorityDecision,
    reason: IntersectionPriorityReason,
): IntersectionPriorityDecisionEntry {
    const immutableConflict: IntersectionConflict = freezeConflict(conflict);

    return {
        conflict: immutableConflict,
        decision,
        firstConnectionId: immutableConflict.firstConnectionId,
        nodeId: immutableConflict.nodeId,
        reason,
        secondConnectionId: immutableConflict.secondConnectionId,
    };
}

function freezeConflict(conflict: IntersectionConflict): IntersectionConflict {
    return Object.freeze({
        ...conflict,
        firstPathInterval: Object.freeze({ ...conflict.firstPathInterval }),
        secondPathInterval: Object.freeze({ ...conflict.secondPathInterval }),
    });
}

function compareConflicts(
    first: IntersectionConflict,
    second: IntersectionConflict,
): number {
    return (
        first.nodeId.localeCompare(second.nodeId) ||
        first.firstConnectionId.localeCompare(second.firstConnectionId) ||
        first.secondConnectionId.localeCompare(second.secondConnectionId) ||
        first.type.localeCompare(second.type) ||
        first.firstPathInterval.start - second.firstPathInterval.start ||
        first.firstPathInterval.end - second.firstPathInterval.end ||
        first.secondPathInterval.start - second.secondPathInterval.start ||
        first.secondPathInterval.end - second.secondPathInterval.end
    );
}

function compareUnresolvedMovements(
    first: UnresolvedIntersectionMovement,
    second: UnresolvedIntersectionMovement,
): number {
    return (
        first.nodeId.localeCompare(second.nodeId) ||
        first.connectionId.localeCompare(second.connectionId) ||
        first.reason.localeCompare(second.reason)
    );
}
