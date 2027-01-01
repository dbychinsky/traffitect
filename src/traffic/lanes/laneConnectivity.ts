import type {
    Lane,
    LaneConnection,
    LaneConnectivity,
    LaneId,
    LaneMovementType,
    PhysicalLane,
} from '#/traffic/lanes/laneGraph';
import {
    getLaneEndTangent,
    getLaneStartTangent,
    type LaneTangent,
} from '#/traffic/lanes/laneTangents';
import { getTurnLaneSide, type TurnLaneSide } from '#/roads/model';
import { compareById } from '#/shared/compareById';

/**
 * Contains lanes enriched with their permitted transitions.
 */
export interface ResolvedLaneConnectivity {
    readonly candidateConnections: readonly LaneConnection[];
    readonly lanes: readonly Lane[];
    readonly connections: readonly LaneConnection[];
}

/**
 * Contains directionally legal candidate connections and the automatic
 * assignment for physical lanes, before trajectories are validated.
 */
export interface PhysicalLaneConnections {
    readonly candidateConnections: readonly LaneConnection[];
    readonly connections: readonly LaneConnection[];
}

interface LaneGroup {
    readonly lanes: readonly PhysicalLane[];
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
    const { candidateConnections, connections } =
        resolvePhysicalLaneConnections(lanes);

    return Object.freeze({
        candidateConnections,
        lanes: createLanesWithConnectivity(lanes, connections),
        connections,
    });
}

/**
 * Resolves candidate and automatically assigned connections between physical
 * lanes that share road nodes. Lanes of asymmetric profiles are supported.
 *
 * Movements are classified from the actual lane end and start tangents, and
 * the automatic policy uses the lane counts of each directional lane group.
 */
export function resolvePhysicalLaneConnections(
    lanes: readonly PhysicalLane[],
): PhysicalLaneConnections {
    return Object.freeze({
        candidateConnections: createConnectionCandidates(lanes),
        connections: Object.freeze(createConnections(lanes)),
    });
}

/**
 * Resolves all directionally legal source and target lane pairs before the
 * automatic assignment policy or custom movement restrictions are applied.
 */
function createConnectionCandidates(
    lanes: readonly PhysicalLane[],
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

    return Object.freeze(connections.sort(compareById));
}

function createConnections(
    lanes: readonly PhysicalLane[],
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

    return connections.sort(compareById);
}

function groupLanesByNode(
    lanes: readonly PhysicalLane[],
    getNodeId: (lane: PhysicalLane) => string,
): ReadonlyMap<string, readonly LaneGroup[]> {
    const lanesByNodeAndSegment: Map<
        string,
        Map<string, PhysicalLane[]>
    > = new Map();

    for (const lane of lanes) {
        const nodeId: string = getNodeId(lane);
        const lanesBySegment: Map<string, PhysicalLane[]> =
            lanesByNodeAndSegment.get(nodeId) ?? new Map();
        const laneGroup: PhysicalLane[] | undefined = lanesBySegment.get(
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
        ReadonlyMap<string, readonly PhysicalLane[]>
    >,
): ReadonlyMap<string, readonly LaneGroup[]> {
    return new Map(
        [...lanesByNodeAndSegment.entries()].map(
            ([nodeId, lanesBySegment]: [
                string,
                ReadonlyMap<string, readonly PhysicalLane[]>,
            ]) => [
                nodeId,
                [...lanesBySegment.entries()]
                    .map(
                        ([segmentId, lanes]: [
                            string,
                            readonly PhysicalLane[],
                        ]) => ({
                            lanes: [...lanes].sort(compareLanes),
                            segmentId,
                        }),
                    )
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
        if (!isBend) {
            appendUnusedLaneTurns(
                connections,
                connectionKeys,
                nodeId,
                incomingGroup,
                outgoingGroups,
            );
        }
    }
}

/**
 * Gives a turn to every lane that would otherwise end at the junction, such as
 * the middle lane of a three-lane approach without a road straight ahead.
 *
 * The lane turns beside its neighbour, into the next lane of the other road.
 * When that road has no lane left, both lanes merge.
 */
function appendUnusedLaneTurns(
    connections: LaneConnection[],
    connectionKeys: Set<string>,
    nodeId: string,
    incomingGroup: LaneGroup,
    outgoingGroups: readonly LaneGroup[],
): void {
    const usedLaneIds: ReadonlySet<LaneId> = new Set(
        connections
            .filter((connection) => connection.nodeId === nodeId)
            .map((connection) => connection.sourceLaneId),
    );

    for (const sourceLane of incomingGroup.lanes) {
        if (usedLaneIds.has(sourceLane.id)) continue;

        const turns = outgoingGroups
            .filter(({ segmentId }) => segmentId !== incomingGroup.segmentId)
            .flatMap(({ lanes }) => {
                const movement: LaneMovementType | null = classifyLaneMovement(
                    sourceLane,
                    lanes[0],
                );
                if (movement === null || movement === 'straight') return [];

                // The number of lanes that turn on the inner side of this one.
                const offset: number =
                    movement === 'right'
                        ? sourceLane.index
                        : incomingGroup.lanes.length - 1 - sourceLane.index;
                const missingLaneCount: number = Math.max(
                    offset - (lanes.length - 1),
                    0,
                );
                const targetOffset: number = offset - missingLaneCount;

                return [
                    {
                        missingLaneCount,
                        movement,
                        offset,
                        targetLane:
                            lanes[
                                movement === 'right'
                                    ? targetOffset
                                    : lanes.length - 1 - targetOffset
                            ],
                    },
                ];
            })
            .sort(
                (first, second) =>
                    first.missingLaneCount - second.missingLaneCount ||
                    first.offset - second.offset ||
                    first.movement.localeCompare(second.movement),
            );
        const turn = turns.at(0);
        if (turn !== undefined) {
            appendConnection(
                connections,
                connectionKeys,
                nodeId,
                sourceLane,
                turn.targetLane,
                turn.movement,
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

    const incomingTurnLanes: TurnLaneCounts = countTurnLanes(incomingGroup);
    const outgoingTurnLanes: TurnLaneCounts = countTurnLanes(outgoingGroup);
    if (isBend && outgoingTurnLanes.left + outgoingTurnLanes.right > 0) {
        appendTurnLaneConnections(
            connections,
            connectionKeys,
            nodeId,
            incomingGroup,
            outgoingGroup,
            outgoingTurnLanes,
        );
        return;
    }

    if (isBend) {
        appendOpeningLaneConnections(
            connections,
            connectionKeys,
            nodeId,
            incomingGroup,
            outgoingGroup,
        );
    }

    for (const sourceLane of incomingGroup.lanes) {
        // A lane beside a right-turn lane continues as the outermost one.
        const mappedLane: PhysicalLane = getMappedTargetLane(
            sourceLane.index - incomingTurnLanes.right,
            outgoingGroup,
        );
        const movement: LaneMovementType | null = classifyLaneMovement(
            sourceLane,
            mappedLane,
        );
        // A left turn ends in the leftmost lane, next to the median, and a
        // right turn in the rightmost lane (index 0).
        // At a bend every lane keeps its index instead.
        const targetLane: PhysicalLane =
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

/**
 * Leads traffic into the lanes that begin where a road becomes wider. The lane
 * next to the centre line feeds them, because no other lane ends beside them.
 */
function appendOpeningLaneConnections(
    connections: LaneConnection[],
    connectionKeys: Set<string>,
    nodeId: string,
    incomingGroup: LaneGroup,
    outgoingGroup: LaneGroup,
): void {
    const sourceLane: PhysicalLane | undefined = incomingGroup.lanes.at(-1);
    if (sourceLane === undefined) return;

    for (const targetLane of outgoingGroup.lanes.slice(
        incomingGroup.lanes.length,
    )) {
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

interface TurnLaneCounts {
    readonly left: number;
    readonly right: number;
}

/** Counts the turn lanes of one direction of a road. */
function countTurnLanes({ lanes }: LaneGroup): TurnLaneCounts {
    const sides = lanes.map(getLaneTurnSide);

    return {
        left: Number(sides.includes('left')),
        right: Number(sides.includes('right')),
    };
}

/** Returns the side of a turn lane, or null for an ordinary lane. */
export function getLaneTurnSide({
    direction,
    index,
    roadProfile,
}: PhysicalLane): TurnLaneSide | null {
    return getTurnLaneSide(roadProfile, direction, index);
}

/**
 * Leads every lane past the turn lanes that open beside it, and the outer and
 * the inner lane also into them.
 */
function appendTurnLaneConnections(
    connections: LaneConnection[],
    connectionKeys: Set<string>,
    nodeId: string,
    incomingGroup: LaneGroup,
    outgoingGroup: LaneGroup,
    { left, right }: TurnLaneCounts,
): void {
    const lastSource: number = incomingGroup.lanes.length - 1;
    const lastThrough: number = outgoingGroup.lanes.length - 1 - left;

    for (const sourceLane of incomingGroup.lanes) {
        const targetIndices: readonly number[] = [
            Math.min(sourceLane.index + right, lastThrough),
            ...(right > 0 && sourceLane.index === 0 ? [0] : []),
            ...(left > 0 && sourceLane.index === lastSource
                ? [lastThrough + 1]
                : []),
        ];
        for (const index of targetIndices) {
            const targetLane: PhysicalLane = outgoingGroup.lanes[index];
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

function getMappedTargetLane(
    sourceIndex: number,
    targetGroup: LaneGroup,
): PhysicalLane {
    const lastTargetIndex: number = targetGroup.lanes.length - 1;
    const targetIndex: number = Math.max(
        0,
        Math.min(sourceIndex, lastTargetIndex),
    );

    return targetGroup.lanes[targetIndex];
}

function classifyLaneMovement(
    sourceLane: PhysicalLane,
    targetLane: PhysicalLane,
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
    sourceLane: PhysicalLane,
    sourceGroup: LaneGroup,
    movement: LaneMovementType,
): boolean {
    if (movement === 'straight') {
        return getLaneTurnSide(sourceLane) === null;
    }

    return movement === 'right'
        ? sourceLane.index === 0
        : sourceLane.index === sourceGroup.lanes.length - 1;
}

function appendConnection(
    connections: LaneConnection[],
    connectionKeys: Set<string>,
    nodeId: string,
    sourceLane: PhysicalLane,
    targetLane: PhysicalLane,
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

function getLaneEndNodeId(lane: PhysicalLane): string {
    return lane.endNodeId;
}

function getLaneStartNodeId(lane: PhysicalLane): string {
    return lane.startNodeId;
}

function compareLanes(first: PhysicalLane, second: PhysicalLane): number {
    return first.index - second.index || first.id.localeCompare(second.id);
}

function compareLaneGroups(first: LaneGroup, second: LaneGroup): number {
    return first.segmentId.localeCompare(second.segmentId);
}
