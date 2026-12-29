import type { RoadPoint } from '#/roads/model';
import { createSegmentPath } from '#/roads/roadCurveGeometry';
import {
    resolveRoadSegmentPoints,
    type RoadNetwork,
    type RoadSegment,
} from '#/roads/network';

/**
 * Describes a closed ring of segments that forms one paved turning area.
 *
 * Vehicles use the ring as an ordinary road. Its middle is paved as well, and
 * neither the ring nor its nodes have lane markings.
 */
export interface TurningCircle {
    readonly nodeIds: ReadonlySet<string>;
    /** The centre line of the ring. It encloses the paved middle. */
    readonly points: readonly RoadPoint[];
    readonly segmentIds: ReadonlySet<string>;
}

/**
 * Finds the complete rings of turning circle segments.
 *
 * A ring that lost a segment is an ordinary curved road again.
 */
export function findTurningCircles(
    network: RoadNetwork,
): readonly TurningCircle[] {
    const segmentsByNodeId: Map<string, RoadSegment[]> = new Map();
    const remaining: Set<RoadSegment> = new Set(
        network.segments.filter(({ isTurningCircle }) => isTurningCircle),
    );
    for (const segment of remaining) {
        for (const nodeId of [segment.startNodeId, segment.endNodeId]) {
            const connected = segmentsByNodeId.get(nodeId) ?? [];
            connected.push(segment);
            segmentsByNodeId.set(nodeId, connected);
        }
    }

    const circles: TurningCircle[] = [];
    for (const first of remaining) {
        const nodeIds: Set<string> = new Set();
        const segmentIds: Set<string> = new Set();
        const points: RoadPoint[] = [];
        let segment: RoadSegment | undefined = first;
        let nodeId: string = first.startNodeId;

        while (segment !== undefined) {
            remaining.delete(segment);
            segmentIds.add(segment.id);
            nodeIds.add(nodeId);

            const isForward: boolean = segment.startNodeId === nodeId;
            const endpoints = resolveRoadSegmentPoints(network, segment);
            if (endpoints !== null) {
                const path = createSegmentPath(endpoints, segment);
                points.push(
                    ...(isForward ? path : [...path].reverse()).slice(0, -1),
                );
            }
            nodeId = isForward ? segment.endNodeId : segment.startNodeId;
            segment = segmentsByNodeId
                .get(nodeId)
                ?.find((candidate) => remaining.has(candidate));
        }

        if (nodeId === first.startNodeId && points.length > 2) {
            circles.push({ nodeIds, points, segmentIds });
        }
    }

    return circles;
}
