import type { RoadNetwork, WorldPoint } from '#/geometry/roadGeometryTypes';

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
        const distance = distanceToSegment(point, start, end);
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

function distanceToSegment(
    point: WorldPoint,
    start: WorldPoint,
    end: WorldPoint,
): number {
    const directionX = end.x - start.x;
    const directionZ = end.z - start.z;
    const lengthSquared = directionX ** 2 + directionZ ** 2;
    const parameter =
        lengthSquared === 0
            ? 0
            : Math.max(
                  0,
                  Math.min(
                      1,
                      ((point.x - start.x) * directionX +
                          (point.z - start.z) * directionZ) /
                          lengthSquared,
                  ),
              );
    return Math.hypot(
        point.x - (start.x + directionX * parameter),
        point.z - (start.z + directionZ * parameter),
    );
}
