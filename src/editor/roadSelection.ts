import type { RoadNetwork, WorldPoint } from '#/geometry/roadGeometryTypes';
import {
    projectPointOntoCenterline,
    resolveCenterlineGeometry,
} from '#/geometry/roadCenterlineGeometry';

export interface RoadSelectionHit {
    readonly segmentId: string;
    readonly distance: number;
}

export interface RoadNodeSelectionHit {
    readonly nodeId: string;
    readonly distance: number;
}

/** Selects a source node directly or through the nearest endpoint of a road hit. */
export function pickRouteNode(
    network: RoadNetwork,
    point: WorldPoint,
    nodeTolerance: number,
    segmentTolerance: number,
): RoadNodeSelectionHit | undefined {
    const nodeHit = pickRoadNode(network, point, nodeTolerance);
    if (nodeHit !== undefined) {
        return nodeHit;
    }
    const segmentHit = pickRoadSegment(network, point, segmentTolerance);
    return segmentHit === undefined
        ? undefined
        : pickNearestRoadEndpoint(network, segmentHit.segmentId, point);
}

/** Selects the nearest source node using a stable ID tie-break. */
export function pickRoadNode(
    network: RoadNetwork,
    point: WorldPoint,
    tolerance: number,
): RoadNodeSelectionHit | undefined {
    return Object.values(network.nodes)
        .map((node) => ({
            nodeId: node.id,
            distance: Math.hypot(
                node.position.x - point.x,
                node.position.z - point.z,
            ),
        }))
        .filter((hit) => hit.distance <= tolerance)
        .sort(compareNodeHits)[0];
}

/** Selects the nearest endpoint of a source segment after a road hit. */
export function pickNearestRoadEndpoint(
    network: RoadNetwork,
    segmentId: string,
    point: WorldPoint,
): RoadNodeSelectionHit | undefined {
    const segment = network.segments[segmentId];
    if (segment === undefined) {
        return undefined;
    }
    const endpointHits = [segment.startNodeId, segment.endNodeId]
        .map((nodeId) => network.nodes[nodeId])
        .filter((node): node is NonNullable<typeof node> => node !== undefined)
        .map((node) => ({
            nodeId: node.id,
            distance: Math.hypot(
                node.position.x - point.x,
                node.position.z - point.z,
            ),
        }));
    return endpointHits.sort(compareNodeHits)[0];
}

/** Converts camera distance to a comfortable world-space node hit tolerance. */
export function nodeSelectionTolerance(cameraDistance: number): number {
    return Math.max(0.6, Math.min(2.25, cameraDistance * 0.045));
}

/** Selects the nearest source centerline using a stable ID tie-break. */
export function pickRoadSegment(
    network: RoadNetwork,
    point: WorldPoint,
    tolerance: number,
): RoadSelectionHit | undefined {
    const candidates: RoadSelectionHit[] = [];
    for (const segment of Object.values(network.segments)) {
        const start = network.nodes[segment.startNodeId]?.position;
        const end = network.nodes[segment.endNodeId]?.position;
        if (start === undefined || end === undefined) {
            continue;
        }
        const distance = Math.sqrt(
            projectPointOntoCenterline(
                resolveCenterlineGeometry(segment, start, end),
                point,
            ).distanceSquared,
        );
        if (distance <= tolerance) {
            candidates.push({ segmentId: segment.id, distance });
        }
    }
    return candidates.sort(compareHits)[0];
}

/** Converts camera distance to a bounded world-space selection tolerance. */
export function selectionTolerance(cameraDistance: number): number {
    return Math.max(0.25, Math.min(1.5, cameraDistance * 0.025));
}

function compareHits(
    first: RoadSelectionHit,
    second: RoadSelectionHit,
): number {
    return (
        first.distance - second.distance ||
        first.segmentId.localeCompare(second.segmentId)
    );
}

function compareNodeHits(
    first: RoadNodeSelectionHit,
    second: RoadNodeSelectionHit,
): number {
    return (
        first.distance - second.distance ||
        first.nodeId.localeCompare(second.nodeId)
    );
}
