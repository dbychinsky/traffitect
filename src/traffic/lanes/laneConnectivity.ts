import type {
    Lane,
    LaneConnection,
    LaneConnectivity,
    LaneId,
    LaneMovementType,
} from './laneGraph';

/** Contains lanes enriched with their permitted transitions. */
export interface ResolvedLaneConnectivity {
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

    return Object.freeze({
        lanes: createConnectedLanes(lanes, connections),
        connections: Object.freeze(connections),
    });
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
    for (const incomingGroup of incomingGroups) {
        for (const outgoingGroup of outgoingGroups) {
            appendGroupConnections(
                connections,
                connectionKeys,
                nodeId,
                incomingGroup,
                outgoingGroup,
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
): void {
    if (incomingGroup.segmentId === outgoingGroup.segmentId) {
        return;
    }

    for (const sourceLane of incomingGroup.lanes) {
        const targetLane: Lane = getMappedTargetLane(sourceLane, outgoingGroup);
        const movement: LaneMovementType | null = classifyLaneMovement(
            sourceLane,
            targetLane,
        );

        if (
            movement !== null &&
            isCompatibleSourceLane(sourceLane, incomingGroup, movement)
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

    return signedAngle > 0 ? 'left' : 'right';
}

interface LaneTangent {
    readonly x: number;
    readonly z: number;
}

function getLaneEndTangent(lane: Lane): LaneTangent | null {
    return getLaneTangent(lane.centerline.at(-2), lane.centerline.at(-1));
}

function getLaneStartTangent(lane: Lane): LaneTangent | null {
    return getLaneTangent(lane.centerline[0], lane.centerline[1]);
}

function getLaneTangent(
    from: LaneTangent | undefined,
    to: LaneTangent | undefined,
): LaneTangent | null {
    if (from === undefined || to === undefined) {
        return null;
    }

    const x: number = to.x - from.x;
    const z: number = to.z - from.z;
    const length: number = Math.hypot(x, z);

    return length === 0 ? null : { x: x / length, z: z / length };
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

function createConnectedLanes(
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
