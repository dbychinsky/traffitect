import type {
    Lane,
    LaneConnection,
    LaneConnectivity,
    LaneId,
    LaneMovementType,
} from '#/traffic/lanes/laneGraph';
import {
    getLaneEndTangent,
    getLaneStartTangent,
    type LaneTangent,
} from '#/traffic/lanes/laneTangents';

/**
 * Contains lanes enriched with their permitted transitions.
 */
export interface ResolvedLaneConnectivity {
    readonly candidateConnections: readonly LaneConnection[];
    readonly lanes: readonly Lane[];
    readonly connections: readonly LaneConnection[];
}

interface LaneGroup {
    readonly lanes: readonly Lane[];
    readonly segmentId: string;
}

const STRAIGHT_ANGLE_TOLERANCE: number = Math.PI / 6;
const U_TURN_ANGLE_TOLERANCE: number = Math.PI - STRAIGHT_ANGLE_TOLERANCE;

/**
 * Resolves legal right-hand traffic transitions across shared road nodes.
 *
 * The returned lanes and connections are immutable and ordered by stable IDs.
 */
export function resolveLaneConnectivity(
    lanes: readonly Lane[],
): ResolvedLaneConnectivity {
    const connections: readonly LaneConnection[] = createConnections(lanes);
    const candidateConnections: readonly LaneConnection[] =
        createConnectionCandidates(lanes);

    return Object.freeze({
        candidateConnections,
        lanes: createLanesWithConnectivity(lanes, connections),
        connections: Object.freeze(connections),
    });
}

/**
 * Resolves all directionally legal source and target lane pairs before the
 * automatic assignment policy or custom movement restrictions are applied.
 */
function createConnectionCandidates(
    lanes: readonly Lane[],
): readonly LaneConnection[] {
    const incomingByNode: ReadonlyMap<string, readonly LaneGroup[]> =
        groupLanesByNode(lanes, getLaneEndNodeId);
    const outgoingByNode: ReadonlyMap<string, readonly LaneGroup[]> =
        groupLanesByNode(lanes, getLaneStartNodeId);
    const connectionKeys: Set<string> = new Set();
    const connections: LaneConnection[] = [];

    for (const [nodeId, incomingGroups] of incomingByNode) {
        const outgoingGroups: readonly LaneGroup[] | undefined =
            outgoingByNode.get(nodeId);

        if (outgoingGroups === undefined) {
            continue;
        }

        for (const incomingGroup of incomingGroups) {
            for (const outgoingGroup of outgoingGroups) {
                appendCandidateGroupConnections(
                    connections,
                    connectionKeys,
                    nodeId,
                    incomingGroup,
                    outgoingGroup,
                );
            }
        }
    }

    return Object.freeze(connections.sort(compareConnections));
}

function createConnections(lanes: readonly Lane[]): readonly LaneConnection[] {
    const incomingByNode: ReadonlyMap<string, readonly LaneGroup[]> =
        groupLanesByNode(lanes, getLaneEndNodeId);
    const outgoingByNode: ReadonlyMap<string, readonly LaneGroup[]> =
        groupLanesByNode(lanes, getLaneStartNodeId);
    const connectionKeys: Set<string> = new Set();
    const connections: LaneConnection[] = [];

    for (const [nodeId, incomingGroups] of incomingByNode) {
        const outgoingGroups: readonly LaneGroup[] | undefined =
            outgoingByNode.get(nodeId);

        if (outgoingGroups !== undefined) {
            appendNodeConnections(
                connections,
                connectionKeys,
                nodeId,
                incomingGroups,
                outgoingGroups,
            );
        }
    }

    return connections.sort(compareConnections);
}

function groupLanesByNode(
    lanes: readonly Lane[],
    getNodeId: (lane: Lane) => string,
): ReadonlyMap<string, readonly LaneGroup[]> {
    const lanesByNodeAndSegment: Map<string, Map<string, Lane[]>> = new Map();

    for (const lane of lanes) {
        const nodeId: string = getNodeId(lane);
        const lanesBySegment: Map<string, Lane[]> =
            lanesByNodeAndSegment.get(nodeId) ?? new Map();
        const laneGroup: Lane[] | undefined = lanesBySegment.get(
            lane.segmentId,
        );

        if (laneGroup === undefined) {
            lanesBySegment.set(lane.segmentId, [lane]);
        } else {
            laneGroup.push(lane);
        }

        lanesByNodeAndSegment.set(nodeId, lanesBySegment);
    }

    return createNodeLaneGroups(lanesByNodeAndSegment);
}

function createNodeLaneGroups(
    lanesByNodeAndSegment: ReadonlyMap<
        string,
        ReadonlyMap<string, readonly Lane[]>
    >,
): ReadonlyMap<string, readonly LaneGroup[]> {
    return new Map(
        [...lanesByNodeAndSegment.entries()].map(
            ([nodeId, lanesBySegment]: [
                string,
                ReadonlyMap<string, readonly Lane[]>,
            ]) => [
                nodeId,
                [...lanesBySegment.entries()]
                    .map(([segmentId, lanes]: [string, readonly Lane[]]) => ({
                        lanes: [...lanes].sort(compareLanes),
                        segmentId,
                    }))
                    .sort(compareLaneGroups),
            ],
        ),
    );
}

function appendNodeConnections(
    connections: LaneConnection[],
    connectionKeys: Set<string>,
    nodeId: string,
    incomingGroups: readonly LaneGroup[],
    outgoingGroups: readonly LaneGroup[],
): void {
    // A node of exactly two roads is a bend or a joint, not a junction.
    // Every lane continues into the next road, because there is no other road
    // to turn into and the other lanes would otherwise end at the node.
    const isBend: boolean =
        new Set([...incomingGroups, ...outgoingGroups].map((g) => g.segmentId))
            .size === 2;

    for (const incomingGroup of incomingGroups) {
        for (const outgoingGroup of outgoingGroups) {
            appendGroupConnections(
                connections,
                connectionKeys,
                nodeId,
                incomingGroup,
                outgoingGroup,
                isBend,
            );
        }
    }
}

function appendGroupConnections(
    connections: LaneConnection[],
    connectionKeys: Set<string>,
    nodeId: string,
    incomingGroup: LaneGroup,
    outgoingGroup: LaneGroup,
    isBend: boolean,
): void {
    if (incomingGroup.segmentId === outgoingGroup.segmentId) {
        return;
    }

    for (const sourceLane of incomingGroup.lanes) {
        const mappedLane: Lane = getMappedTargetLane(sourceLane, outgoingGroup);
        const movement: LaneMovementType | null = classifyLaneMovement(
            sourceLane,
            mappedLane,
        );
        // A left turn ends in the leftmost lane, next to the median, and a
        // right turn in the rightmost lane (index 0).
        // At a bend every lane keeps its index instead.
        const targetLane: Lane =
            movement === 'left' && !isBend
                ? outgoingGroup.lanes[outgoingGroup.lanes.length - 1]
                : mappedLane;

        if (
            movement !== null &&
            (isBend ||
                isCompatibleSourceLane(sourceLane, incomingGroup, movement))
        ) {
            appendConnection(
                connections,
                connectionKeys,
                nodeId,
                sourceLane,
                targetLane,
                movement,
            );
        }
    }
}

function appendCandidateGroupConnections(
    connections: LaneConnection[],
    connectionKeys: Set<string>,
    nodeId: string,
    incomingGroup: LaneGroup,
    outgoingGroup: LaneGroup,
): void {
    if (incomingGroup.segmentId === outgoingGroup.segmentId) {
        return;
    }

    for (const sourceLane of incomingGroup.lanes) {
        for (const targetLane of outgoingGroup.lanes) {
            const movement: LaneMovementType | null = classifyLaneMovement(
                sourceLane,
                targetLane,
            );

            if (movement !== null) {
                appendConnection(
                    connections,
                    connectionKeys,
                    nodeId,
                    sourceLane,
                    targetLane,
                    movement,
                );
            }
        }
    }
}

function getMappedTargetLane(sourceLane: Lane, targetGroup: LaneGroup): Lane {
    const lastTargetIndex: number = targetGroup.lanes.length - 1;
    const targetIndex: number = Math.min(sourceLane.index, lastTargetIndex);

    return targetGroup.lanes[targetIndex];
}

function classifyLaneMovement(
    sourceLane: Lane,
    targetLane: Lane,
): LaneMovementType | null {
    const incomingTangent: LaneTangent | null = getLaneEndTangent(sourceLane);
    const outgoingTangent: LaneTangent | null = getLaneStartTangent(targetLane);

    if (incomingTangent === null || outgoingTangent === null) {
        return null;
    }

    const signedAngle: number = Math.atan2(
        incomingTangent.x * outgoingTangent.z -
            incomingTangent.z * outgoingTangent.x,
        incomingTangent.x * outgoingTangent.x +
            incomingTangent.z * outgoingTangent.z,
    );
    const absoluteAngle: number = Math.abs(signedAngle);

    if (absoluteAngle <= STRAIGHT_ANGLE_TOLERANCE) {
        return 'straight';
    }

    if (absoluteAngle >= U_TURN_ANGLE_TOLERANCE) {
        return null;
    }

    // The positive XZ cross product points to the vehicle's right side, which
    // matches the lane offset convention in laneGraph.ts.
    return signedAngle > 0 ? 'right' : 'left';
}

function isCompatibleSourceLane(
    sourceLane: Lane,
    sourceGroup: LaneGroup,
    movement: LaneMovementType,
): boolean {
    if (movement === 'straight') {
        return true;
    }

    return movement === 'right'
        ? sourceLane.index === 0
        : sourceLane.index === sourceGroup.lanes.length - 1;
}

function appendConnection(
    connections: LaneConnection[],
    connectionKeys: Set<string>,
    nodeId: string,
    sourceLane: Lane,
    targetLane: Lane,
    movement: LaneMovementType,
): void {
    const key: string = `${nodeId}:${sourceLane.id}:${targetLane.id}`;

    if (connectionKeys.has(key)) {
        return;
    }

    connectionKeys.add(key);
    connections.push(
        Object.freeze({
            id: `${key}:${movement}`,
            sourceLaneId: sourceLane.id,
            targetLaneId: targetLane.id,
            nodeId,
            movement,
        }),
    );
}

/**
 * Attaches the effective inbound and outbound connectivity to immutable lanes.
 */
export function createLanesWithConnectivity(
    lanes: readonly Lane[],
    connections: readonly LaneConnection[],
): readonly Lane[] {
    const incomingLaneIds: Map<LaneId, Set<LaneId>> = new Map();
    const outgoingLaneIds: Map<LaneId, Set<LaneId>> = new Map();

    for (const connection of connections) {
        addLaneConnection(
            outgoingLaneIds,
            connection.sourceLaneId,
            connection.targetLaneId,
        );
        addLaneConnection(
            incomingLaneIds,
            connection.targetLaneId,
            connection.sourceLaneId,
        );
    }

    return Object.freeze(
        lanes.map((lane: Lane) =>
            createLaneWithConnectivity(
                lane,
                incomingLaneIds.get(lane.id),
                outgoingLaneIds.get(lane.id),
            ),
        ),
    );
}

function addLaneConnection(
    laneIdsByLaneId: Map<LaneId, Set<LaneId>>,
    laneId: LaneId,
    connectedLaneId: LaneId,
): void {
    const connectedLaneIds: Set<LaneId> =
        laneIdsByLaneId.get(laneId) ?? new Set();

    connectedLaneIds.add(connectedLaneId);
    laneIdsByLaneId.set(laneId, connectedLaneIds);
}

function createLaneWithConnectivity(
    lane: Lane,
    incomingLaneIds: ReadonlySet<LaneId> | undefined,
    outgoingLaneIds: ReadonlySet<LaneId> | undefined,
): Lane {
    const connectivity: LaneConnectivity = Object.freeze({
        incomingLaneIds: createSortedLaneIds(incomingLaneIds),
        outgoingLaneIds: createSortedLaneIds(outgoingLaneIds),
    });

    return Object.freeze({ ...lane, connectivity });
}

function createSortedLaneIds(
    laneIds: ReadonlySet<LaneId> | undefined,
): readonly LaneId[] {
    return Object.freeze([...(laneIds ?? [])].sort());
}

function getLaneEndNodeId(lane: Lane): string {
    return lane.endNodeId;
}

function getLaneStartNodeId(lane: Lane): string {
    return lane.startNodeId;
}

function compareLanes(first: Lane, second: Lane): number {
    return first.index - second.index || first.id.localeCompare(second.id);
}

function compareLaneGroups(first: LaneGroup, second: LaneGroup): number {
    return first.segmentId.localeCompare(second.segmentId);
}

function compareConnections(
    first: LaneConnection,
    second: LaneConnection,
): number {
    return first.id.localeCompare(second.id);
}
