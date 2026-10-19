import type { RoadNetwork, WorldPoint } from '#/geometry/roadGeometryTypes';
import {
    projectPointOntoCenterline,
    resolveCenterlineGeometry,
} from '#/geometry/roadCenterlineGeometry';

export interface RoadSelectionHit {
    readonly segmentId: string;
    readonly distance: number;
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
