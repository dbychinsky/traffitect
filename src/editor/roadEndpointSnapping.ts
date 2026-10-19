import type { RoadNetwork, WorldPoint } from '#/geometry/roadGeometryTypes';

/** The maximum screen distance at which an accepted road endpoint attracts the pointer. */
export const ROAD_ENDPOINT_SNAP_RADIUS_PX = 14;

/** A viewport coordinate used for screen-space endpoint matching. */
export interface ScreenPoint {
    readonly x: number;
    readonly y: number;
}

/** An accepted source endpoint selected by screen-space proximity. */
export interface RoadEndpointSnap {
    readonly nodeId: string;
    readonly position: WorldPoint;
    readonly distancePixels: number;
}

/** Finds the nearest referenced source endpoint within a zoom-independent screen radius. */
export function findNearestRoadEndpointSnap(
    network: RoadNetwork,
    pointer: ScreenPoint,
    projectWorldPoint: (point: WorldPoint) => ScreenPoint,
    radiusPixels: number = ROAD_ENDPOINT_SNAP_RADIUS_PX,
): RoadEndpointSnap | undefined {
    const referencedNodeIds = collectReferencedNodeIds(network);
    let nearest: RoadEndpointSnap | undefined;
    for (const nodeId of referencedNodeIds) {
        const node = network.nodes[nodeId];
        if (node === undefined) {
            continue;
        }
        const screenPosition = projectWorldPoint(node.position);
        const distancePixels = Math.hypot(
            screenPosition.x - pointer.x,
            screenPosition.y - pointer.y,
        );
        if (
            distancePixels > radiusPixels ||
            (nearest !== undefined &&
                (distancePixels > nearest.distancePixels ||
                    (distancePixels === nearest.distancePixels &&
                        nodeId.localeCompare(nearest.nodeId) >= 0)))
        ) {
            continue;
        }
        nearest = {
            nodeId,
            position: node.position,
            distancePixels,
        };
    }
    return nearest;
}

function collectReferencedNodeIds(network: RoadNetwork): readonly string[] {
    return [
        ...new Set(
            Object.values(network.segments).flatMap((segment) => [
                segment.startNodeId,
                segment.endNodeId,
            ]),
        ),
    ].sort((first, second) => first.localeCompare(second));
}
