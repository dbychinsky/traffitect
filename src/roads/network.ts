import {
    canAppendRoadPoint,
    getRoadWidth,
    type RoadNodeId,
    type RoadPoint,
    type RoadProfile,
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
    readonly profile: RoadProfile;
}

export interface RoadNetwork {
    readonly nodes: readonly RoadNode[];
    readonly segments: readonly RoadSegment[];
}

/**
 * Describes a point where a new road can connect to the network.
 *
 * A null node ID means that the point lies inside a segment and will create a
 * node when the road is committed.
 */
export interface RoadConnection {
    readonly point: RoadPoint;
    readonly nodeId: RoadNodeId | null;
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

/** Result of inserting a segment and splitting every segment it crosses. */
export type InsertRoadSegmentResult =
    | {
          readonly success: true;
          readonly network: RoadNetwork;
          readonly segments: readonly RoadSegment[];
      }
    | {
          readonly success: false;
          readonly error: RoadNetworkError;
      };

export const ROAD_ENDPOINT_SNAP_DISTANCE: number = 0.65;
export const ROAD_NODE_SNAP_DISTANCE: number = 0.85;

const GEOMETRY_EPSILON: number = 0.000001;

export function createRoadNetwork(): RoadNetwork {
    return { nodes: [], segments: [] };
}

export function addRoadSegment(
    network: RoadNetwork,
    startNodeId: RoadNodeId | null,
    startPoint: RoadPoint,
    endNodeId: RoadNodeId | null,
    endPoint: RoadPoint,
    profile: RoadProfile = 'two-lane',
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
        profile,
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

/**
 * Inserts a straight road and creates shared nodes at geometric crossings.
 *
 * Existing segment IDs remain stable for the first piece after a split.
 */
export function insertRoadSegment(
    network: RoadNetwork,
    startNodeId: RoadNodeId | null,
    startPoint: RoadPoint,
    endNodeId: RoadNodeId | null,
    endPoint: RoadPoint,
    profile: RoadProfile = 'two-lane',
): InsertRoadSegmentResult {
    const validationError: RoadNetworkError | null = validateRoadInsertion(
        network,
        startNodeId,
        startPoint,
        endNodeId,
        endPoint,
    );

    if (validationError !== null) {
        return { success: false, error: validationError };
    }

    const crossings: readonly SegmentCrossing[] = collectSegmentCrossings(
        network,
        startPoint,
        endPoint,
    );
    const insertion: MutableRoadInsertion = createMutableRoadInsertion(network);
    const resolvedCrossings: readonly ResolvedCrossing[] = resolveCrossingNodes(
        insertion,
        crossings,
    );

    splitCrossedSegments(insertion, resolvedCrossings);
    const insertedSegments: readonly RoadSegment[] = appendInsertedSegments(
        insertion,
        startNodeId,
        startPoint,
        endNodeId,
        endPoint,
        resolvedCrossings,
        profile,
    );

    return {
        success: true,
        network: { nodes: insertion.nodes, segments: insertion.segments },
        segments: insertedSegments,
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

/** Finds the nearest endpoint or projected point inside a road segment. */
export function findNearestRoadConnection(
    network: RoadNetwork,
    pointerPoint: RoadPoint,
    maxDistance: number = ROAD_ENDPOINT_SNAP_DISTANCE,
): RoadConnection | null {
    const nearestNode: RoadNode | null = findNearestRoadNode(
        network,
        pointerPoint,
        Math.max(maxDistance, ROAD_NODE_SNAP_DISTANCE),
    );

    if (nearestNode !== null) {
        return { point: nearestNode.point, nodeId: nearestNode.id };
    }

    let nearestConnection: RoadConnection | null = null;
    let nearestDistance: number = Number.POSITIVE_INFINITY;

    for (const segment of network.segments) {
        const points: readonly [RoadPoint, RoadPoint] | null =
            resolveRoadSegmentPoints(network, segment);

        if (points === null) {
            continue;
        }

        const projectedPoint: RoadPoint = projectPointOntoSegment(
            pointerPoint,
            points[0],
            points[1],
        );
        const distance: number = calculateDistance(
            pointerPoint,
            projectedPoint,
        );

        const segmentSnapDistance: number =
            maxDistance + getRoadWidth(segment.profile) / 2;

        if (distance < nearestDistance && distance <= segmentSnapDistance) {
            nearestConnection = { point: projectedPoint, nodeId: null };
            nearestDistance = distance;
        }
    }

    return nearestConnection;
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

interface SegmentCrossing {
    readonly point: RoadPoint;
    readonly candidateProgress: number;
    readonly segmentId: RoadSegmentId;
    readonly segmentProgress: number;
}

interface ResolvedCrossing extends SegmentCrossing {
    readonly nodeId: RoadNodeId;
}

interface MutableRoadInsertion {
    readonly nodes: RoadNode[];
    segments: RoadSegment[];
}

interface SegmentPoint {
    readonly nodeId: RoadNodeId;
    readonly progress: number;
}

function validateRoadInsertion(
    network: RoadNetwork,
    startNodeId: RoadNodeId | null,
    startPoint: RoadPoint,
    endNodeId: RoadNodeId | null,
    endPoint: RoadPoint,
): RoadNetworkError | null {
    if (!canAppendRoadPoint(startPoint, endPoint)) {
        return 'zero-length-segment';
    }

    if (
        !isValidNodeReference(network, startNodeId, startPoint) ||
        !isValidNodeReference(network, endNodeId, endPoint)
    ) {
        return 'invalid-node';
    }

    return hasCollinearRoadOverlap(network, startPoint, endPoint)
        ? 'duplicate-segment'
        : null;
}

function isValidNodeReference(
    network: RoadNetwork,
    nodeId: RoadNodeId | null,
    point: RoadPoint,
): boolean {
    if (nodeId === null) {
        return true;
    }

    const node: RoadNode | null = getRoadNode(network, nodeId);

    return node !== null && arePointsEqual(node.point, point);
}

function hasCollinearRoadOverlap(
    network: RoadNetwork,
    startPoint: RoadPoint,
    endPoint: RoadPoint,
): boolean {
    return network.segments.some((segment) => {
        const points: readonly [RoadPoint, RoadPoint] | null =
            resolveRoadSegmentPoints(network, segment);

        return (
            points !== null &&
            calculateCollinearOverlap(
                startPoint,
                endPoint,
                points[0],
                points[1],
            ) > GEOMETRY_EPSILON
        );
    });
}

function calculateCollinearOverlap(
    firstStart: RoadPoint,
    firstEnd: RoadPoint,
    secondStart: RoadPoint,
    secondEnd: RoadPoint,
): number {
    const firstDirection: RoadPoint = subtractPoints(firstEnd, firstStart);
    const secondOffset: RoadPoint = subtractPoints(secondStart, firstStart);
    const secondEndOffset: RoadPoint = subtractPoints(secondEnd, firstStart);

    if (
        Math.abs(crossProduct(firstDirection, secondOffset)) >
            GEOMETRY_EPSILON ||
        Math.abs(crossProduct(firstDirection, secondEndOffset)) >
            GEOMETRY_EPSILON
    ) {
        return 0;
    }

    const lengthSquared: number = dotProduct(firstDirection, firstDirection);
    const firstProgress: number =
        dotProduct(secondOffset, firstDirection) / lengthSquared;
    const secondProgress: number =
        dotProduct(secondEndOffset, firstDirection) / lengthSquared;
    const overlapStart: number = Math.max(
        0,
        Math.min(firstProgress, secondProgress),
    );
    const overlapEnd: number = Math.min(
        1,
        Math.max(firstProgress, secondProgress),
    );

    return Math.max(0, overlapEnd - overlapStart) * Math.sqrt(lengthSquared);
}

function collectSegmentCrossings(
    network: RoadNetwork,
    startPoint: RoadPoint,
    endPoint: RoadPoint,
): readonly SegmentCrossing[] {
    const crossings: SegmentCrossing[] = [];

    for (const segment of network.segments) {
        const points: readonly [RoadPoint, RoadPoint] | null =
            resolveRoadSegmentPoints(network, segment);

        if (points === null) {
            continue;
        }

        const crossing: SegmentCrossing | null = calculateSegmentCrossing(
            startPoint,
            endPoint,
            segment.id,
            points[0],
            points[1],
        );

        if (crossing !== null) {
            crossings.push(crossing);
            continue;
        }

        appendCollinearEndpointCrossings(
            crossings,
            startPoint,
            endPoint,
            segment,
            points,
        );
    }

    return crossings;
}

function calculateSegmentCrossing(
    candidateStart: RoadPoint,
    candidateEnd: RoadPoint,
    segmentId: RoadSegmentId,
    segmentStart: RoadPoint,
    segmentEnd: RoadPoint,
): SegmentCrossing | null {
    const candidateDirection: RoadPoint = subtractPoints(
        candidateEnd,
        candidateStart,
    );
    const segmentDirection: RoadPoint = subtractPoints(
        segmentEnd,
        segmentStart,
    );
    const denominator: number = crossProduct(
        candidateDirection,
        segmentDirection,
    );

    if (Math.abs(denominator) <= GEOMETRY_EPSILON) {
        return null;
    }

    const offset: RoadPoint = subtractPoints(segmentStart, candidateStart);
    const candidateProgress: number =
        crossProduct(offset, segmentDirection) / denominator;
    const segmentProgress: number =
        crossProduct(offset, candidateDirection) / denominator;

    if (
        !isProgressOnSegment(candidateProgress) ||
        !isProgressOnSegment(segmentProgress)
    ) {
        return null;
    }

    return {
        point: interpolatePoint(
            candidateStart,
            candidateEnd,
            candidateProgress,
        ),
        candidateProgress: clampProgress(candidateProgress),
        segmentId,
        segmentProgress: clampProgress(segmentProgress),
    };
}

function appendCollinearEndpointCrossings(
    crossings: SegmentCrossing[],
    candidateStart: RoadPoint,
    candidateEnd: RoadPoint,
    segment: RoadSegment,
    segmentPoints: readonly [RoadPoint, RoadPoint],
): void {
    appendEndpointCrossing(
        crossings,
        candidateStart,
        0,
        segment,
        segmentPoints,
    );
    appendEndpointCrossing(crossings, candidateEnd, 1, segment, segmentPoints);
}

function appendEndpointCrossing(
    crossings: SegmentCrossing[],
    point: RoadPoint,
    candidateProgress: number,
    segment: RoadSegment,
    segmentPoints: readonly [RoadPoint, RoadPoint],
): void {
    const segmentProgress: number | null = calculatePointProgressOnSegment(
        point,
        segmentPoints[0],
        segmentPoints[1],
    );

    if (segmentProgress === null) {
        return;
    }

    crossings.push({
        point,
        candidateProgress,
        segmentId: segment.id,
        segmentProgress,
    });
}

function createMutableRoadInsertion(
    network: RoadNetwork,
): MutableRoadInsertion {
    return { nodes: [...network.nodes], segments: [...network.segments] };
}

function resolveCrossingNodes(
    insertion: MutableRoadInsertion,
    crossings: readonly SegmentCrossing[],
): readonly ResolvedCrossing[] {
    return crossings.map((crossing) => ({
        ...crossing,
        nodeId: resolveCrossingNodeId(insertion, crossing),
    }));
}

function resolveCrossingNodeId(
    insertion: MutableRoadInsertion,
    crossing: SegmentCrossing,
): RoadNodeId {
    const segment: RoadSegment | undefined = insertion.segments.find(
        (item) => item.id === crossing.segmentId,
    );

    if (segment !== undefined && crossing.segmentProgress <= GEOMETRY_EPSILON) {
        return segment.startNodeId;
    }

    if (
        segment !== undefined &&
        crossing.segmentProgress >= 1 - GEOMETRY_EPSILON
    ) {
        return segment.endNodeId;
    }

    return getOrCreateNode(insertion, crossing.point).id;
}

function splitCrossedSegments(
    insertion: MutableRoadInsertion,
    crossings: readonly ResolvedCrossing[],
): void {
    const originalSegments: readonly RoadSegment[] = [...insertion.segments];

    for (const segment of originalSegments) {
        const segmentCrossings: readonly ResolvedCrossing[] = crossings.filter(
            (crossing) =>
                crossing.segmentId === segment.id &&
                crossing.segmentProgress > GEOMETRY_EPSILON &&
                crossing.segmentProgress < 1 - GEOMETRY_EPSILON,
        );

        if (segmentCrossings.length > 0) {
            replaceSegmentWithPieces(insertion, segment, segmentCrossings);
        }
    }
}

function replaceSegmentWithPieces(
    insertion: MutableRoadInsertion,
    segment: RoadSegment,
    crossings: readonly ResolvedCrossing[],
): void {
    const points: readonly SegmentPoint[] = deduplicateSegmentPoints([
        { nodeId: segment.startNodeId, progress: 0 },
        ...crossings.map((crossing) => ({
            nodeId: crossing.nodeId,
            progress: crossing.segmentProgress,
        })),
        { nodeId: segment.endNodeId, progress: 1 },
    ]);
    const segmentIndex: number = insertion.segments.findIndex(
        (item) => item.id === segment.id,
    );
    const pieces: readonly RoadSegment[] = createSegmentPieces(
        insertion,
        points,
        segment.id,
        segment.profile,
    );

    insertion.segments.splice(segmentIndex, 1, ...pieces);
}

function appendInsertedSegments(
    insertion: MutableRoadInsertion,
    startNodeId: RoadNodeId | null,
    startPoint: RoadPoint,
    endNodeId: RoadNodeId | null,
    endPoint: RoadPoint,
    crossings: readonly ResolvedCrossing[],
    profile: RoadProfile,
): readonly RoadSegment[] {
    const startNode: RoadNode = resolveInsertionEndpoint(
        insertion,
        startNodeId,
        startPoint,
    );
    const endNode: RoadNode = resolveInsertionEndpoint(
        insertion,
        endNodeId,
        endPoint,
    );
    const points: readonly SegmentPoint[] = deduplicateSegmentPoints([
        { nodeId: startNode.id, progress: 0 },
        ...crossings.map((crossing) => ({
            nodeId: crossing.nodeId,
            progress: crossing.candidateProgress,
        })),
        { nodeId: endNode.id, progress: 1 },
    ]);
    const firstSegmentId: RoadSegmentId = createNextSegmentId(insertion);
    const segments: readonly RoadSegment[] = createSegmentPieces(
        insertion,
        points,
        firstSegmentId,
        profile,
    );

    insertion.segments.push(...segments);

    return segments;
}

function resolveInsertionEndpoint(
    insertion: MutableRoadInsertion,
    nodeId: RoadNodeId | null,
    point: RoadPoint,
): RoadNode {
    if (nodeId !== null) {
        const existingNode: RoadNode | undefined = insertion.nodes.find(
            (node) => node.id === nodeId,
        );

        if (existingNode !== undefined) {
            return existingNode;
        }
    }

    return getOrCreateNode(insertion, point);
}

function getOrCreateNode(
    insertion: MutableRoadInsertion,
    point: RoadPoint,
): RoadNode {
    const existingNode: RoadNode | undefined = insertion.nodes.find((node) =>
        arePointsEqual(node.point, point),
    );

    if (existingNode !== undefined) {
        return existingNode;
    }

    const node: RoadNode = {
        id: createNextId(
            'node',
            insertion.nodes.map((item) => item.id),
        ),
        point,
    };
    insertion.nodes.push(node);

    return node;
}

function deduplicateSegmentPoints(
    points: readonly SegmentPoint[],
): readonly SegmentPoint[] {
    const sortedPoints: readonly SegmentPoint[] = [...points].sort(
        (first, second) => first.progress - second.progress,
    );

    return sortedPoints.filter(
        (point, index) =>
            index === 0 ||
            Math.abs(point.progress - sortedPoints[index - 1].progress) >
                GEOMETRY_EPSILON,
    );
}

function createSegmentPieces(
    insertion: MutableRoadInsertion,
    points: readonly SegmentPoint[],
    firstSegmentId: RoadSegmentId,
    profile: RoadProfile,
): readonly RoadSegment[] {
    const pieces: RoadSegment[] = [];

    for (let index: number = 0; index < points.length - 1; index += 1) {
        pieces.push({
            id:
                index === 0
                    ? firstSegmentId
                    : createNextSegmentId(insertion, pieces),
            startNodeId: points[index].nodeId,
            endNodeId: points[index + 1].nodeId,
            profile,
        });
    }

    return pieces;
}

function createNextSegmentId(
    insertion: MutableRoadInsertion,
    pendingSegments: readonly RoadSegment[] = [],
): RoadSegmentId {
    return createNextId('segment', [
        ...insertion.segments.map((item) => item.id),
        ...pendingSegments.map((item) => item.id),
    ]);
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
    return (
        Math.abs(firstPoint.x - secondPoint.x) <= GEOMETRY_EPSILON &&
        Math.abs(firstPoint.z - secondPoint.z) <= GEOMETRY_EPSILON
    );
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

function projectPointOntoSegment(
    point: RoadPoint,
    startPoint: RoadPoint,
    endPoint: RoadPoint,
): RoadPoint {
    const direction: RoadPoint = subtractPoints(endPoint, startPoint);
    const lengthSquared: number = dotProduct(direction, direction);
    const offset: RoadPoint = subtractPoints(point, startPoint);
    const progress: number = clampProgress(
        dotProduct(offset, direction) / lengthSquared,
    );

    return interpolatePoint(startPoint, endPoint, progress);
}

function calculatePointProgressOnSegment(
    point: RoadPoint,
    startPoint: RoadPoint,
    endPoint: RoadPoint,
): number | null {
    const projectedPoint: RoadPoint = projectPointOntoSegment(
        point,
        startPoint,
        endPoint,
    );

    if (!arePointsEqual(point, projectedPoint)) {
        return null;
    }

    const direction: RoadPoint = subtractPoints(endPoint, startPoint);
    const lengthSquared: number = dotProduct(direction, direction);

    return clampProgress(
        dotProduct(subtractPoints(point, startPoint), direction) /
            lengthSquared,
    );
}

function subtractPoints(
    firstPoint: RoadPoint,
    secondPoint: RoadPoint,
): RoadPoint {
    return {
        x: firstPoint.x - secondPoint.x,
        z: firstPoint.z - secondPoint.z,
    };
}

function interpolatePoint(
    startPoint: RoadPoint,
    endPoint: RoadPoint,
    progress: number,
): RoadPoint {
    return {
        x: startPoint.x + (endPoint.x - startPoint.x) * progress,
        z: startPoint.z + (endPoint.z - startPoint.z) * progress,
    };
}

function dotProduct(firstPoint: RoadPoint, secondPoint: RoadPoint): number {
    return firstPoint.x * secondPoint.x + firstPoint.z * secondPoint.z;
}

function crossProduct(firstPoint: RoadPoint, secondPoint: RoadPoint): number {
    return firstPoint.x * secondPoint.z - firstPoint.z * secondPoint.x;
}

function isProgressOnSegment(progress: number): boolean {
    return progress >= -GEOMETRY_EPSILON && progress <= 1 + GEOMETRY_EPSILON;
}

function clampProgress(progress: number): number {
    return Math.max(0, Math.min(1, progress));
}
