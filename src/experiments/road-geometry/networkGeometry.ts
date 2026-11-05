import {
    addRoadSegment,
    getRoadNode,
    type RoadNetwork,
    type RoadNode,
    type RoadSegment,
} from '#/roads/network';
import type { RoadDraft, RoadNodeId } from '#/roads/model';
import {
    buildVariableCurvatureGeometry,
    type RoadGeometryInvalidReason,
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

export interface VariableRoadNetworkGeometry {
    readonly items: readonly VariableRoadGeometryItem[];
    readonly invalidItems: readonly InvalidVariableRoadGeometry[];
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
 * Builds an immutable preview network without changing the committed network.
 */
export function createVariableRoadPreviewNetwork(
    network: RoadNetwork,
    draft: RoadDraft | null,
): RoadNetwork | null {
    if (draft === null || draft.previewPoint === null) {
        return null;
    }

    const result = addRoadSegment(
        network,
        draft.startNodeId,
        draft.points[0],
        draft.previewNodeId,
        draft.previewPoint,
    );

    return result.success ? result.network : null;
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
