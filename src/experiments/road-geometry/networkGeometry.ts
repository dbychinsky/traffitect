import {
    addRoadSegment,
    getRoadNode,
    type RoadNetwork,
    type RoadNode,
    type RoadNetworkError,
    type RoadSegment,
} from '#/roads/network';
import type { RoadDraft, RoadNodeId, RoadPoint } from '#/roads/model';
import {
    buildStraightRoadSurfaceGeometry,
    buildVariableCurvatureConnectionGeometry,
    buildVariableCurvatureGeometry,
    type RoadConnectionGeometryInput,
    type RoadGeometryInvalidReason,
    type RoadSurfaceGeometry,
    type RoadTransitionSummary,
    type ValidRoadGeometry,
} from './geometry';

export interface VariableRoadChain {
    readonly id: string;
    readonly nodeIds: readonly RoadNodeId[];
    readonly segmentIds: readonly string[];
    readonly points: readonly RoadNode['point'][];
    readonly hasStartCap: boolean;
    readonly hasEndCap: boolean;
}

export interface VariableRoadGeometryItem {
    readonly chain: VariableRoadChain;
    readonly geometry: ValidRoadGeometry;
}

export interface InvalidVariableRoadGeometry {
    readonly chain: VariableRoadChain;
    readonly reason: RoadGeometryInvalidReason;
}

/** Describes why the experimental road preview cannot be committed. */
export type VariableRoadRejectionReason =
    RoadGeometryInvalidReason | 'invalid-topology';

/** Describes an invalid preview and the point where the proposal ends. */
export interface VariableRoadPreviewRejection {
    readonly reason: VariableRoadRejectionReason;
    readonly point: RoadPoint;
    readonly networkError?: RoadNetworkError;
}

/** Contains the candidate network, geometry and rejection state for a draft. */
export interface VariableRoadPreviewResolution {
    readonly candidateNetwork: RoadNetwork | null;
    readonly geometry: VariableRoadNetworkGeometry | null;
    readonly stableGeometry: StableVariableRoadNetworkGeometry | null;
    readonly rejection: VariableRoadPreviewRejection | null;
}

export interface VariableRoadNetworkGeometry {
    readonly items: readonly VariableRoadGeometryItem[];
    readonly invalidItems: readonly InvalidVariableRoadGeometry[];
}

export interface VariableRoadSurface {
    readonly id: string;
    readonly kind: 'segment' | 'transition';
    readonly segmentId: string | null;
    readonly connectionNodeId: RoadNodeId | null;
    readonly geometry: RoadSurfaceGeometry;
    readonly hasStartCap: boolean;
    readonly hasEndCap: boolean;
}

export interface VariableRoadConnectionPlanBase {
    readonly id: string;
    readonly sharedNodeId: RoadNodeId;
    readonly incomingSegmentId: string;
    readonly outgoingSegmentId: string;
    readonly incomingDirection: RoadPoint;
    readonly outgoingDirection: RoadPoint;
    readonly localClearance: {
        readonly incoming: number;
        readonly outgoing: number;
    };
    readonly affectedSegmentIds: readonly [string, string];
}

export interface ValidVariableRoadConnectionPlan extends VariableRoadConnectionPlanBase {
    readonly status: 'valid';
    readonly transition: RoadTransitionSummary;
}

export interface InvalidVariableRoadConnectionPlan extends VariableRoadConnectionPlanBase {
    readonly status: 'invalid';
    readonly transition: null;
    readonly reason: RoadGeometryInvalidReason;
}

export type VariableRoadConnectionPlan =
    ValidVariableRoadConnectionPlan | InvalidVariableRoadConnectionPlan;

export interface StableVariableRoadNetworkGeometry {
    readonly surfaces: readonly VariableRoadSurface[];
    readonly connections: readonly ValidVariableRoadConnectionPlan[];
    readonly invalidConnections: readonly InvalidVariableRoadConnectionPlan[];
}

interface MutableStableVariableRoadNetworkGeometry {
    readonly surfaces: VariableRoadSurface[];
    readonly connections: ValidVariableRoadConnectionPlan[];
    readonly invalidConnections: InvalidVariableRoadConnectionPlan[];
}

/**
 * Resolves connected degree-two road chains into validated render geometry.
 */
export function resolveVariableRoadNetworkGeometry(
    network: RoadNetwork,
): VariableRoadNetworkGeometry {
    const chains: readonly VariableRoadChain[] =
        createVariableRoadChains(network);
    const items: VariableRoadGeometryItem[] = [];
    const invalidItems: InvalidVariableRoadGeometry[] = [];

    for (const chain of chains) {
        const geometry = buildVariableCurvatureGeometry(chain.points);

        if (geometry.status === 'valid') {
            items.push({ chain, geometry });
        } else {
            invalidItems.push({ chain, reason: geometry.reason });
        }
    }

    return { items, invalidItems };
}

/**
 * Returns whether every connected chain can be rendered without invalid geometry.
 */
export function isVariableRoadNetworkGeometryValid(
    network: RoadNetwork,
): boolean {
    return (
        resolveVariableRoadNetworkGeometry(network).invalidItems.length === 0
    );
}

/**
 * Resolves committed road surfaces without rebuilding an entire connected chain.
 */
export function resolveStableVariableRoadNetworkGeometry(
    network: RoadNetwork,
): StableVariableRoadNetworkGeometry {
    const stableGeometry: MutableStableVariableRoadNetworkGeometry = {
        surfaces: [],
        connections: [],
        invalidConnections: [],
    };

    for (const chain of createVariableRoadChains(network)) {
        resolveStableChain(chain, stableGeometry);
    }

    return stableGeometry;
}

/**
 * Returns whether every local committed connection can be rendered safely.
 */
export function isStableVariableRoadNetworkGeometryValid(
    network: RoadNetwork,
): boolean {
    return (
        resolveStableVariableRoadNetworkGeometry(network).invalidConnections
            .length === 0
    );
}

/**
 * Resolves the current draft through the same network and geometry path used by commit.
 */
export function resolveVariableRoadPreview(
    network: RoadNetwork,
    draft: RoadDraft | null,
): VariableRoadPreviewResolution {
    if (draft === null || draft.previewPoint === null) {
        return {
            candidateNetwork: null,
            geometry: null,
            stableGeometry: null,
            rejection: null,
        };
    }

    const result = addRoadSegment(
        network,
        draft.startNodeId,
        draft.points[0],
        draft.previewNodeId,
        draft.previewPoint,
    );

    if (!result.success) {
        return {
            candidateNetwork: null,
            geometry: null,
            stableGeometry: null,
            rejection: {
                reason: 'invalid-topology',
                point: draft.previewPoint,
                networkError: result.error,
            },
        };
    }

    const geometry: VariableRoadNetworkGeometry =
        resolveVariableRoadNetworkGeometry(result.network);
    const stableGeometry: StableVariableRoadNetworkGeometry =
        resolveStableVariableRoadNetworkGeometry(result.network);
    const invalidItem: InvalidVariableRoadGeometry | undefined =
        geometry.invalidItems[0];
    const invalidConnection: InvalidVariableRoadConnectionPlan | undefined =
        stableGeometry.invalidConnections[0];

    return {
        candidateNetwork: result.network,
        geometry,
        stableGeometry,
        rejection:
            invalidConnection === undefined && invalidItem === undefined
                ? null
                : {
                      reason: invalidConnection?.reason ?? invalidItem!.reason,
                      point: draft.previewPoint,
                  },
    };
}

/**
 * Builds an immutable preview network without changing the committed network.
 */
export function createVariableRoadPreviewNetwork(
    network: RoadNetwork,
    draft: RoadDraft | null,
): RoadNetwork | null {
    return resolveVariableRoadPreview(network, draft).candidateNetwork;
}

function resolveStableChain(
    chain: VariableRoadChain,
    stableGeometry: MutableStableVariableRoadNetworkGeometry,
): void {
    const transitions: Map<number, RoadTransitionSummary> = new Map();
    let previousTransitionEnd: RoadPoint | null = null;

    for (
        let cornerIndex: number = 1;
        cornerIndex < chain.points.length - 1;
        cornerIndex += 1
    ) {
        const previousPoint: RoadPoint = chain.points[cornerIndex - 1];
        const cornerPoint: RoadPoint = chain.points[cornerIndex];
        const nextPoint: RoadPoint = chain.points[cornerIndex + 1];
        const incomingClearance: number = calculateDistance(
            previousTransitionEnd ?? previousPoint,
            cornerPoint,
        );
        const outgoingClearance: number = calculateDistance(
            cornerPoint,
            nextPoint,
        );
        const connectionInput: RoadConnectionGeometryInput = {
            previousPoint,
            cornerPoint,
            nextPoint,
            incomingClearance,
            outgoingClearance,
        };
        const connectionGeometry =
            buildVariableCurvatureConnectionGeometry(connectionInput);
        const planBase: VariableRoadConnectionPlanBase = {
            id: `connection:${chain.segmentIds[cornerIndex - 1]}:${chain.segmentIds[cornerIndex]}`,
            sharedNodeId: chain.nodeIds[cornerIndex],
            incomingSegmentId: chain.segmentIds[cornerIndex - 1],
            outgoingSegmentId: chain.segmentIds[cornerIndex],
            incomingDirection: directionBetween(previousPoint, cornerPoint),
            outgoingDirection: directionBetween(cornerPoint, nextPoint),
            localClearance: {
                incoming: incomingClearance,
                outgoing: outgoingClearance,
            },
            affectedSegmentIds: [
                chain.segmentIds[cornerIndex - 1],
                chain.segmentIds[cornerIndex],
            ],
        };

        if (connectionGeometry.status !== 'valid') {
            stableGeometry.invalidConnections.push({
                ...planBase,
                status: 'invalid',
                transition: null,
                reason: connectionGeometry.reason,
            });
            previousTransitionEnd = cornerPoint;
            continue;
        }

        const transition: RoadTransitionSummary | undefined =
            connectionGeometry.transitions[0];

        if (transition === undefined) {
            previousTransitionEnd = cornerPoint;
            continue;
        }

        transitions.set(cornerIndex, transition);
        stableGeometry.connections.push({
            ...planBase,
            status: 'valid',
            transition: {
                ...transition,
                cornerIndex,
            },
        });
        previousTransitionEnd = transition.endPoint;
    }

    for (
        let segmentIndex: number = 0;
        segmentIndex < chain.segmentIds.length;
        segmentIndex += 1
    ) {
        const startTransition: RoadTransitionSummary | undefined =
            transitions.get(segmentIndex);
        const endTransition: RoadTransitionSummary | undefined =
            transitions.get(segmentIndex + 1);
        const surfaceGeometry = buildStraightRoadSurfaceGeometry(
            startTransition?.endPoint ?? chain.points[segmentIndex],
            endTransition?.startPoint ?? chain.points[segmentIndex + 1],
        );

        if (surfaceGeometry !== null) {
            stableGeometry.surfaces.push({
                id: `segment:${chain.segmentIds[segmentIndex]}`,
                kind: 'segment',
                segmentId: chain.segmentIds[segmentIndex],
                connectionNodeId: null,
                geometry: surfaceGeometry,
                hasStartCap: segmentIndex === 0 && chain.hasStartCap,
                hasEndCap:
                    segmentIndex === chain.segmentIds.length - 1 &&
                    chain.hasEndCap,
            });
        }
    }

    for (const [cornerIndex, transition] of transitions) {
        const incomingSegmentId: string = chain.segmentIds[cornerIndex - 1];
        const outgoingSegmentId: string = chain.segmentIds[cornerIndex];
        stableGeometry.surfaces.push({
            id: `transition:${incomingSegmentId}:${outgoingSegmentId}`,
            kind: 'transition',
            segmentId: null,
            connectionNodeId: chain.nodeIds[cornerIndex],
            geometry: {
                centerline: transition.centerline,
                pavement: transition.pavement,
                marking: transition.marking,
            },
            hasStartCap: false,
            hasEndCap: false,
        });
    }
}

function directionBetween(
    startPoint: RoadPoint,
    endPoint: RoadPoint,
): RoadPoint {
    const distance: number = calculateDistance(startPoint, endPoint);

    if (distance === 0) {
        return { x: 0, z: 0 };
    }

    return {
        x: (endPoint.x - startPoint.x) / distance,
        z: (endPoint.z - startPoint.z) / distance,
    };
}

function calculateDistance(first: RoadPoint, second: RoadPoint): number {
    return Math.hypot(second.x - first.x, second.z - first.z);
}

function createVariableRoadChains(
    network: RoadNetwork,
): readonly VariableRoadChain[] {
    const adjacency: ReadonlyMap<RoadNodeId, readonly RoadSegment[]> =
        createAdjacencyMap(network);
    const visitedSegmentIds: Set<string> = new Set();
    const chains: VariableRoadChain[] = [];

    for (const segment of network.segments) {
        if (visitedSegmentIds.has(segment.id)) {
            continue;
        }

        const startNodeId: RoadNodeId = chooseChainStartNode(
            segment,
            adjacency,
        );
        chains.push(
            walkChain(
                network,
                adjacency,
                startNodeId,
                segment.id,
                visitedSegmentIds,
            ),
        );
    }

    return chains;
}

function createAdjacencyMap(
    network: RoadNetwork,
): ReadonlyMap<RoadNodeId, readonly RoadSegment[]> {
    const adjacency: Map<RoadNodeId, RoadSegment[]> = new Map();

    for (const node of network.nodes) {
        adjacency.set(node.id, []);
    }

    for (const segment of network.segments) {
        adjacency.get(segment.startNodeId)?.push(segment);
        adjacency.get(segment.endNodeId)?.push(segment);
    }

    return adjacency;
}

function chooseChainStartNode(
    segment: RoadSegment,
    adjacency: ReadonlyMap<RoadNodeId, readonly RoadSegment[]>,
): RoadNodeId {
    const startDegree: number = adjacency.get(segment.startNodeId)?.length ?? 0;
    const endDegree: number = adjacency.get(segment.endNodeId)?.length ?? 0;

    if (startDegree !== 2) {
        return segment.startNodeId;
    }

    if (endDegree !== 2) {
        return segment.endNodeId;
    }

    return segment.startNodeId;
}

function walkChain(
    network: RoadNetwork,
    adjacency: ReadonlyMap<RoadNodeId, readonly RoadSegment[]>,
    startNodeId: RoadNodeId,
    firstSegmentId: string,
    visitedSegmentIds: Set<string>,
): VariableRoadChain {
    const nodeIds: RoadNodeId[] = [startNodeId];
    const segmentIds: string[] = [];
    let currentNodeId: RoadNodeId = startNodeId;
    let currentSegmentId: string | null = firstSegmentId;

    while (currentSegmentId !== null) {
        const segment: RoadSegment | undefined = network.segments.find(
            (candidate) => candidate.id === currentSegmentId,
        );

        if (segment === undefined || visitedSegmentIds.has(segment.id)) {
            break;
        }

        visitedSegmentIds.add(segment.id);
        segmentIds.push(segment.id);
        const nextNodeId: RoadNodeId = getOtherNodeId(segment, currentNodeId);
        nodeIds.push(nextNodeId);

        if ((adjacency.get(nextNodeId)?.length ?? 0) !== 2) {
            break;
        }

        const nextSegment: RoadSegment | undefined = adjacency
            .get(nextNodeId)
            ?.find((candidate) => !visitedSegmentIds.has(candidate.id));
        currentNodeId = nextNodeId;
        currentSegmentId = nextSegment?.id ?? null;
    }

    const points: readonly RoadNode['point'][] = nodeIds.map(
        (nodeId) => getRoadNode(network, nodeId)!.point,
    );
    const firstNodeDegree: number = adjacency.get(nodeIds[0])?.length ?? 0;
    const lastNodeDegree: number = adjacency.get(nodeIds.at(-1)!)?.length ?? 0;

    return {
        id: segmentIds.join('|'),
        nodeIds,
        segmentIds,
        points,
        hasStartCap: firstNodeDegree === 1,
        hasEndCap: lastNodeDegree === 1,
    };
}

function getOtherNodeId(segment: RoadSegment, nodeId: RoadNodeId): RoadNodeId {
    return segment.startNodeId === nodeId
        ? segment.endNodeId
        : segment.startNodeId;
}
