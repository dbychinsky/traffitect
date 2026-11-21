import type { RoadNodeId } from '#/roads/model';
import type { LaneConnectionId } from '#/traffic/lanes/laneGraph';
import type {
    IntersectionPriorityCycle,
    IntersectionPriorityDecisionEntry,
} from '#/traffic/intersections/priorityModel';

type YieldAdjacency = ReadonlyMap<
    LaneConnectionId,
    ReadonlySet<LaneConnectionId>
>;

interface ComponentSearchState {
    readonly index: number;
    lowLink: number;
}

/**
 * Groups pairwise yield decisions into one shortest cycle per cyclic component.
 */
export function detectPriorityCycles(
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
 * edges, so components are found in linear time and each one is represented by
 * a shortest cycle through its smallest connection ID.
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

    const visit: (connectionId: LaneConnectionId) => ComponentSearchState = (
        connectionId: LaneConnectionId,
    ): ComponentSearchState => {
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

    // A strongly connected component always contains a cycle through each
    // member.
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
