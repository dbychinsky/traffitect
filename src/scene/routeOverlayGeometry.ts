import {
    flattenCenterline,
    resolveCenterlineGeometry,
} from '#/geometry/roadCenterlineGeometry';
import type { RoadNetwork, WorldPoint } from '#/geometry/roadGeometryTypes';

/** Returns source centerline points in the requested traversal direction. */
export function createSourceSegmentPolyline(
    network: RoadNetwork,
    segmentId: string,
    fromNodeId?: string,
    toNodeId?: string,
): readonly WorldPoint[] {
    const segment = network.segments[segmentId];
    if (segment === undefined) {
        return [];
    }
    const startNode = network.nodes[segment.startNodeId];
    const endNode = network.nodes[segment.endNodeId];
    if (startNode === undefined || endNode === undefined) {
        return [];
    }
    const geometry = resolveCenterlineGeometry(
        segment,
        startNode.position,
        endNode.position,
    );
    const points = flattenCenterline(geometry).map((sample) => sample.position);
    return fromNodeId === segment.endNodeId && toNodeId === segment.startNodeId
        ? [...points].reverse()
        : points;
}

/** Returns one continuous source polyline for an ordered found route. */
export function createRoutePolyline(
    network: RoadNetwork,
    nodeIds: readonly string[],
    segmentIds: readonly string[],
): readonly WorldPoint[] {
    if (nodeIds.length !== segmentIds.length + 1) {
        return [];
    }
    const points: WorldPoint[] = [];
    for (let index = 0; index < segmentIds.length; index += 1) {
        const segmentPoints = createSourceSegmentPolyline(
            network,
            segmentIds[index]!,
            nodeIds[index],
            nodeIds[index + 1],
        );
        if (segmentPoints.length === 0) {
            return [];
        }
        points.push(...(index === 0 ? segmentPoints : segmentPoints.slice(1)));
    }
    return points;
}
