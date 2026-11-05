import {
    canAppendRoadPoint,
    type RoadNodeId,
    type RoadPoint,
    type RoadSegmentId,
} from './model';

export interface RoadNode {
    readonly id: RoadNodeId;
    readonly point: RoadPoint;
}

export interface RoadSegment {
    readonly id: RoadSegmentId;
    readonly startNodeId: RoadNodeId;
    readonly endNodeId: RoadNodeId;
}

export interface RoadNetwork {
    readonly nodes: readonly RoadNode[];
    readonly segments: readonly RoadSegment[];
}

export type RoadNetworkError =
    'duplicate-segment' | 'invalid-node' | 'zero-length-segment';

export type AddRoadSegmentResult =
    | {
          readonly success: true;
          readonly network: RoadNetwork;
          readonly segment: RoadSegment;
      }
    | {
          readonly success: false;
          readonly error: RoadNetworkError;
      };

export const ROAD_ENDPOINT_SNAP_DISTANCE: number = 0.65;

export function createRoadNetwork(): RoadNetwork {
    return { nodes: [], segments: [] };
}

export function addRoadSegment(
    network: RoadNetwork,
    startNodeId: RoadNodeId | null,
    startPoint: RoadPoint,
    endNodeId: RoadNodeId | null,
    endPoint: RoadPoint,
): AddRoadSegmentResult {
    const reservedNodeIds: Set<RoadNodeId> = new Set();
    const startNode = resolveNode(
        network,
        startNodeId,
        startPoint,
        reservedNodeIds,
    );

    if (!startNode.success) {
        return startNode;
    }

    if (startNode.isNew) {
        reservedNodeIds.add(startNode.node.id);
    }

    const endNode = resolveNode(network, endNodeId, endPoint, reservedNodeIds);

    if (!endNode.success) {
        return endNode;
    }

    if (!canAppendRoadPoint(startNode.node.point, endNode.node.point)) {
        return { success: false, error: 'zero-length-segment' };
    }

    if (
        hasDuplicateSegment(
            network.segments,
            startNode.node.id,
            endNode.node.id,
        )
    ) {
        return { success: false, error: 'duplicate-segment' };
    }

    const segment: RoadSegment = {
        id: createNextId(
            'segment',
            network.segments.map((item) => item.id),
        ),
        startNodeId: startNode.node.id,
        endNodeId: endNode.node.id,
    };
    const nodes: readonly RoadNode[] = appendNewNodes(
        network.nodes,
        startNode,
        endNode,
    );

    return {
        success: true,
        network: {
            nodes,
            segments: [...network.segments, segment],
        },
        segment,
    };
}

export function findNearestRoadNode(
    network: RoadNetwork,
    pointerPoint: RoadPoint,
    maxDistance: number = ROAD_ENDPOINT_SNAP_DISTANCE,
): RoadNode | null {
    let nearestNode: RoadNode | null = null;
    let nearestDistance: number = maxDistance;

    for (const node of network.nodes) {
        const distance: number = calculateDistance(node.point, pointerPoint);

        if (distance <= nearestDistance) {
            nearestNode = node;
            nearestDistance = distance;
        }
    }

    return nearestNode;
}

export function getRoadNode(
    network: RoadNetwork,
    nodeId: RoadNodeId,
): RoadNode | null {
    return network.nodes.find((node) => node.id === nodeId) ?? null;
}

export function resolveRoadSegmentPoints(
    network: RoadNetwork,
    segment: RoadSegment,
): readonly [RoadPoint, RoadPoint] | null {
    const startNode: RoadNode | null = getRoadNode(
        network,
        segment.startNodeId,
    );
    const endNode: RoadNode | null = getRoadNode(network, segment.endNodeId);

    if (startNode === null || endNode === null) {
        return null;
    }

    return [startNode.point, endNode.point];
}

export function getConnectedNodeIds(
    network: RoadNetwork,
    nodeId: RoadNodeId,
): readonly RoadNodeId[] {
    if (getRoadNode(network, nodeId) === null) {
        return [];
    }

    const connectedNodeIds: Set<RoadNodeId> = new Set([nodeId]);
    const pendingNodeIds: RoadNodeId[] = [nodeId];

    while (pendingNodeIds.length > 0) {
        const currentNodeId: RoadNodeId = pendingNodeIds.shift()!;

        for (const segment of network.segments) {
            const neighborNodeId: RoadNodeId | null = getNeighborNodeId(
                segment,
                currentNodeId,
            );

            if (
                neighborNodeId !== null &&
                !connectedNodeIds.has(neighborNodeId)
            ) {
                connectedNodeIds.add(neighborNodeId);
                pendingNodeIds.push(neighborNodeId);
            }
        }
    }

    return [...connectedNodeIds];
}

interface NodeResolution {
    readonly success: true;
    readonly node: RoadNode;
    readonly isNew: boolean;
}

interface NodeResolutionFailure {
    readonly success: false;
    readonly error: 'invalid-node';
}

function resolveNode(
    network: RoadNetwork,
    nodeId: RoadNodeId | null,
    point: RoadPoint,
    reservedNodeIds: ReadonlySet<RoadNodeId>,
): NodeResolution | NodeResolutionFailure {
    if (nodeId === null) {
        return {
            success: true,
            node: {
                id: createNextId('node', [
                    ...network.nodes.map((item) => item.id),
                    ...reservedNodeIds,
                ]),
                point,
            },
            isNew: true,
        };
    }

    const existingNode: RoadNode | null = getRoadNode(network, nodeId);

    if (existingNode === null || !arePointsEqual(existingNode.point, point)) {
        return { success: false, error: 'invalid-node' };
    }

    return { success: true, node: existingNode, isNew: false };
}

function appendNewNodes(
    existingNodes: readonly RoadNode[],
    startNode: NodeResolution,
    endNode: NodeResolution,
): readonly RoadNode[] {
    const nodes: RoadNode[] = [...existingNodes];

    if (startNode.isNew) {
        nodes.push(startNode.node);
    }

    if (endNode.isNew) {
        nodes.push(endNode.node);
    }

    return nodes;
}

function hasDuplicateSegment(
    segments: readonly RoadSegment[],
    startNodeId: RoadNodeId,
    endNodeId: RoadNodeId,
): boolean {
    return segments.some(
        (segment) =>
            (segment.startNodeId === startNodeId &&
                segment.endNodeId === endNodeId) ||
            (segment.startNodeId === endNodeId &&
                segment.endNodeId === startNodeId),
    );
}

function getNeighborNodeId(
    segment: RoadSegment,
    nodeId: RoadNodeId,
): RoadNodeId | null {
    if (segment.startNodeId === nodeId) {
        return segment.endNodeId;
    }

    if (segment.endNodeId === nodeId) {
        return segment.startNodeId;
    }

    return null;
}

function createNextId(prefix: string, existingIds: readonly string[]): string {
    const ids: ReadonlySet<string> = new Set(existingIds);
    let sequence: number = 1;
    let id: string = `${prefix}-${sequence}`;

    while (ids.has(id)) {
        sequence += 1;
        id = `${prefix}-${sequence}`;
    }

    return id;
}

function arePointsEqual(
    firstPoint: RoadPoint,
    secondPoint: RoadPoint,
): boolean {
    return firstPoint.x === secondPoint.x && firstPoint.z === secondPoint.z;
}

function calculateDistance(
    firstPoint: RoadPoint,
    secondPoint: RoadPoint,
): number {
    return Math.hypot(
        secondPoint.x - firstPoint.x,
        secondPoint.z - firstPoint.z,
    );
}
