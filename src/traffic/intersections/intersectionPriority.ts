import type { RoadNodeId } from '#/roads/model';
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
} from './intersectionConflicts';

/** Describes which movement must yield for one geometric conflict. */
export type IntersectionPriorityDecision =
    'first-yields' | 'second-yields' | 'unresolved';

/** Explains the rule or ambiguity behind a priority decision. */
export type IntersectionPriorityReason =
    | 'ambiguous-approach-directions'
    | 'left-turn-yields-to-oncoming-right'
    | 'left-turn-yields-to-oncoming-straight'
    | 'merging-without-context'
    | 'missing-connection'
    | 'opposing-direction-conflict'
    | 'priority-to-right'
    | 'same-direction-conflict'
    | 'unresolved-movement'
    | 'invalid-approach-tangent';

/** Contains one priority result and its source geometric conflict. */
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

/** Contains deterministic priority decisions, preserved unresolved movements, and cycles. */
export interface IntersectionPriorityGraph {
    readonly cycles: readonly IntersectionPriorityCycle[];
    readonly decisions: readonly IntersectionPriorityDecisionEntry[];
    readonly unresolvedMovements: readonly UnresolvedIntersectionMovement[];
}

interface ApproachDirections {
    readonly first: LaneTangent;
    readonly second: LaneTangent;
}

type YieldAdjacency = ReadonlyMap<
    LaneConnectionId,
    ReadonlySet<LaneConnectionId>
>;

interface ComponentSearchState {
    readonly index: number;
    lowLink: number;
}

const SIDE_ANGLE_TOLERANCE: number = Math.PI / 6;
const SAME_DIRECTION_ANGLE_TOLERANCE: number = Math.PI / 9;
const SAME_DIRECTION_DOT_THRESHOLD: number = Math.cos(
    SAME_DIRECTION_ANGLE_TOLERANCE,
);
const SIDE_CROSS_THRESHOLD: number = Math.sin(SIDE_ANGLE_TOLERANCE);

/** Resolves deterministic uncontrolled-intersection priorities from valid conflicts. */
export function buildIntersectionPriorities(
    laneGraph: LaneGraph,
    conflictGraph: IntersectionConflictGraph,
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
    const decisions: readonly IntersectionPriorityDecisionEntry[] =
        uniqueConflicts(conflictGraph.conflicts).map((conflict) =>
            resolveConflictPriority(
                conflict,
                connectionsById,
                lanesById,
                unresolvedMovementIds,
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
): IntersectionPriorityDecisionEntry {
    const firstConnection: LaneConnection | undefined = connectionsById.get(
        conflict.firstConnectionId,
    );
    const secondConnection: LaneConnection | undefined = connectionsById.get(
        conflict.secondConnectionId,
    );

    if (firstConnection === undefined || secondConnection === undefined) {
        return createUnresolvedDecision(conflict, 'missing-connection');
    }

    if (
        unresolvedMovementIds.has(firstConnection.id) ||
        unresolvedMovementIds.has(secondConnection.id)
    ) {
        return createUnresolvedDecision(conflict, 'unresolved-movement');
    }

    if (conflict.type === 'merging') {
        return createUnresolvedDecision(conflict, 'merging-without-context');
    }

    const approachDirections: ApproachDirections | null =
        resolveApproachDirections(firstConnection, secondConnection, lanesById);

    if (approachDirections === null) {
        return createUnresolvedDecision(conflict, 'invalid-approach-tangent');
    }

    const leftTurnDecision: IntersectionPriorityDecisionEntry | null =
        resolveLeftTurnPriority(
            conflict,
            firstConnection,
            secondConnection,
            approachDirections,
        );

    if (leftTurnDecision !== null) {
        return leftTurnDecision;
    }

    const directionDot: number = dotProduct(
        approachDirections.first,
        approachDirections.second,
    );

    if (directionDot >= SAME_DIRECTION_DOT_THRESHOLD) {
        return createUnresolvedDecision(conflict, 'same-direction-conflict');
    }

    if (directionDot <= -SAME_DIRECTION_DOT_THRESHOLD) {
        return createUnresolvedDecision(
            conflict,
            'opposing-direction-conflict',
        );
    }

    return resolvePriorityToTheRight(conflict, approachDirections);
}

function resolveLeftTurnPriority(
    conflict: IntersectionConflict,
    firstConnection: LaneConnection,
    secondConnection: LaneConnection,
    approachDirections: ApproachDirections,
): IntersectionPriorityDecisionEntry | null {
    if (!areOpposingDirections(approachDirections)) {
        return null;
    }

    if (
        firstConnection.movement === 'left' &&
        secondConnection.movement !== 'left'
    ) {
        return createDecision(
            conflict,
            'first-yields',
            getLeftTurnReason(secondConnection),
        );
    }

    if (
        secondConnection.movement === 'left' &&
        firstConnection.movement !== 'left'
    ) {
        return createDecision(
            conflict,
            'second-yields',
            getLeftTurnReason(firstConnection),
        );
    }

    return null;
}

function getLeftTurnReason(
    oncomingConnection: LaneConnection,
): IntersectionPriorityReason {
    return oncomingConnection.movement === 'right'
        ? 'left-turn-yields-to-oncoming-right'
        : 'left-turn-yields-to-oncoming-straight';
}

function resolvePriorityToTheRight(
    conflict: IntersectionConflict,
    approachDirections: ApproachDirections,
): IntersectionPriorityDecisionEntry {
    // The vehicle's right side is the positive XZ normal (-z, x), as in the
    // lane offsets of laneGraph.ts. Traffic approaching from the first
    // vehicle's right travels toward its left, which gives a negative cross.
    const directionCross: number = crossProduct(
        approachDirections.first,
        approachDirections.second,
    );

    if (directionCross < -SIDE_CROSS_THRESHOLD) {
        return createDecision(conflict, 'first-yields', 'priority-to-right');
    }

    if (directionCross > SIDE_CROSS_THRESHOLD) {
        return createDecision(conflict, 'second-yields', 'priority-to-right');
    }

    return createUnresolvedDecision(conflict, 'ambiguous-approach-directions');
}

function resolveApproachDirections(
    firstConnection: LaneConnection,
    secondConnection: LaneConnection,
    lanesById: ReadonlyMap<string, Lane>,
): ApproachDirections | null {
    const firstLane: Lane | undefined = lanesById.get(
        firstConnection.sourceLaneId,
    );
    const secondLane: Lane | undefined = lanesById.get(
        secondConnection.sourceLaneId,
    );
    const firstDirection: LaneTangent | null =
        firstLane === undefined ? null : getLaneEndTangent(firstLane);
    const secondDirection: LaneTangent | null =
        secondLane === undefined ? null : getLaneEndTangent(secondLane);

    return firstDirection === null || secondDirection === null
        ? null
        : { first: firstDirection, second: secondDirection };
}

function areOpposingDirections(directions: ApproachDirections): boolean {
    return (
        dotProduct(directions.first, directions.second) <=
        -SAME_DIRECTION_DOT_THRESHOLD
    );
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

function createUnresolvedDecision(
    conflict: IntersectionConflict,
    reason: IntersectionPriorityReason,
): IntersectionPriorityDecisionEntry {
    return createDecision(conflict, 'unresolved', reason);
}

function detectPriorityCycles(
    decisions: readonly IntersectionPriorityDecisionEntry[],
): readonly IntersectionPriorityCycle[] {
    const adjacencyByNode: Map<
        RoadNodeId,
        Map<LaneConnectionId, Set<LaneConnectionId>>
    > = createYieldAdjacency(decisions);
    const cycles: IntersectionPriorityCycle[] = [];

    for (const [nodeId, adjacency] of [...adjacencyByNode.entries()].sort(
        ([firstNodeId], [secondNodeId]) =>
            firstNodeId.localeCompare(secondNodeId),
    )) {
        appendNodeCycles(cycles, nodeId, adjacency);
    }

    return Object.freeze(
        cycles.sort(compareCycles).map((cycle) =>
            Object.freeze({
                connectionIds: Object.freeze([...cycle.connectionIds]),
                nodeId: cycle.nodeId,
            }),
        ),
    );
}

function createYieldAdjacency(
    decisions: readonly IntersectionPriorityDecisionEntry[],
): Map<RoadNodeId, Map<LaneConnectionId, Set<LaneConnectionId>>> {
    const adjacencyByNode: Map<
        RoadNodeId,
        Map<LaneConnectionId, Set<LaneConnectionId>>
    > = new Map();

    for (const decision of decisions) {
        if (decision.decision === 'unresolved') {
            continue;
        }

        const yieldingConnectionId: LaneConnectionId =
            decision.decision === 'first-yields'
                ? decision.firstConnectionId
                : decision.secondConnectionId;
        const prioritizedConnectionId: LaneConnectionId =
            decision.decision === 'first-yields'
                ? decision.secondConnectionId
                : decision.firstConnectionId;
        const nodeAdjacency: Map<
            LaneConnectionId,
            Set<LaneConnectionId>
        > = adjacencyByNode.get(decision.nodeId) ?? new Map();
        const prioritizedConnections: Set<LaneConnectionId> =
            nodeAdjacency.get(yieldingConnectionId) ?? new Set();

        prioritizedConnections.add(prioritizedConnectionId);
        nodeAdjacency.set(yieldingConnectionId, prioritizedConnections);
        adjacencyByNode.set(decision.nodeId, nodeAdjacency);
    }

    return adjacencyByNode;
}

/**
 * Reports one shortest cycle per strongly connected yield component.
 *
 * Enumerating every simple cycle grows exponentially with the number of yield
 * edges, so components are found in linear time and each one is represented
 * by a shortest cycle through its smallest connection ID.
 */
function appendNodeCycles(
    cycles: IntersectionPriorityCycle[],
    nodeId: RoadNodeId,
    adjacency: YieldAdjacency,
): void {
    const connectionIds: readonly LaneConnectionId[] = [
        ...new Set([
            ...adjacency.keys(),
            ...[...adjacency.values()].flatMap((ids) => [...ids]),
        ]),
    ].sort(compareIds);

    for (const component of findStronglyConnectedComponents(
        connectionIds,
        adjacency,
    )) {
        if (component.length < 2) {
            continue;
        }

        cycles.push({
            connectionIds: findShortestCycle(component, adjacency),
            nodeId,
        });
    }
}

function findStronglyConnectedComponents(
    connectionIds: readonly LaneConnectionId[],
    adjacency: YieldAdjacency,
): readonly (readonly LaneConnectionId[])[] {
    const states: Map<LaneConnectionId, ComponentSearchState> = new Map();
    const stack: LaneConnectionId[] = [];
    const stackMembers: Set<LaneConnectionId> = new Set();
    const components: LaneConnectionId[][] = [];

    const visit = (connectionId: LaneConnectionId): ComponentSearchState => {
        const state: ComponentSearchState = {
            index: states.size,
            lowLink: states.size,
        };
        states.set(connectionId, state);
        stack.push(connectionId);
        stackMembers.add(connectionId);

        for (const nextConnectionId of getSortedSuccessors(
            adjacency,
            connectionId,
        )) {
            const nextState: ComponentSearchState | undefined =
                states.get(nextConnectionId);

            if (nextState === undefined) {
                state.lowLink = Math.min(
                    state.lowLink,
                    visit(nextConnectionId).lowLink,
                );
            } else if (stackMembers.has(nextConnectionId)) {
                state.lowLink = Math.min(state.lowLink, nextState.index);
            }
        }

        if (state.lowLink === state.index) {
            const component: LaneConnectionId[] = [];
            let memberId: LaneConnectionId | undefined;

            do {
                memberId = stack.pop();

                if (memberId !== undefined) {
                    stackMembers.delete(memberId);
                    component.push(memberId);
                }
            } while (memberId !== undefined && memberId !== connectionId);

            components.push(component.sort(compareIds));
        }

        return state;
    };

    for (const connectionId of connectionIds) {
        if (!states.has(connectionId)) {
            visit(connectionId);
        }
    }

    return components;
}

function findShortestCycle(
    component: readonly LaneConnectionId[],
    adjacency: YieldAdjacency,
): readonly LaneConnectionId[] {
    const startConnectionId: LaneConnectionId = component[0];
    const members: ReadonlySet<LaneConnectionId> = new Set(component);
    const predecessors: Map<LaneConnectionId, LaneConnectionId> = new Map();
    const queue: LaneConnectionId[] = [startConnectionId];

    for (
        let queueIndex: number = 0;
        queueIndex < queue.length;
        queueIndex += 1
    ) {
        const connectionId: LaneConnectionId = queue[queueIndex];

        for (const nextConnectionId of getSortedSuccessors(
            adjacency,
            connectionId,
        )) {
            if (nextConnectionId === startConnectionId) {
                return reconstructCycle(
                    predecessors,
                    startConnectionId,
                    connectionId,
                );
            }

            if (
                members.has(nextConnectionId) &&
                !predecessors.has(nextConnectionId)
            ) {
                predecessors.set(nextConnectionId, connectionId);
                queue.push(nextConnectionId);
            }
        }
    }

    // A strongly connected component always contains a cycle through each member.
    return component;
}

function reconstructCycle(
    predecessors: ReadonlyMap<LaneConnectionId, LaneConnectionId>,
    startConnectionId: LaneConnectionId,
    lastConnectionId: LaneConnectionId,
): readonly LaneConnectionId[] {
    const cycle: LaneConnectionId[] = [];
    let connectionId: LaneConnectionId | undefined = lastConnectionId;

    while (connectionId !== undefined && connectionId !== startConnectionId) {
        cycle.push(connectionId);
        connectionId = predecessors.get(connectionId);
    }

    cycle.push(startConnectionId);
    return cycle.reverse();
}

function getSortedSuccessors(
    adjacency: YieldAdjacency,
    connectionId: LaneConnectionId,
): readonly LaneConnectionId[] {
    return [...(adjacency.get(connectionId) ?? [])].sort(compareIds);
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

function compareCycles(
    first: IntersectionPriorityCycle,
    second: IntersectionPriorityCycle,
): number {
    return (
        first.nodeId.localeCompare(second.nodeId) ||
        first.connectionIds
            .join('|')
            .localeCompare(second.connectionIds.join('|'))
    );
}

function compareIds(first: string, second: string): number {
    return first.localeCompare(second);
}

function dotProduct(first: LaneTangent, second: LaneTangent): number {
    return first.x * second.x + first.z * second.z;
}

function crossProduct(first: LaneTangent, second: LaneTangent): number {
    return first.x * second.z - first.z * second.x;
}
