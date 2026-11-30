import type { RoadPoint } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import { createTrafficSignPlacements } from '#/traffic/signs/trafficSignPlacement';

export type ApproachPrioritySelection =
    | { readonly kind: 'junction'; readonly nodeId: string }
    | { readonly kind: 'approach'; readonly segmentId: string };

const JUNCTION_PICK_DISTANCE: number = 6;
const APPROACH_PICK_DISTANCE: number = 2;

/**
 * Finds a selectable junction or incoming road approach under the pointer.
 */
export function findApproachPrioritySelection(
    network: RoadNetwork,
    graph: LaneGraph,
    nodeId: string | null,
    point: RoadPoint,
): ApproachPrioritySelection | null {
    const placements = createTrafficSignPlacements(network, graph);
    if (nodeId === null) {
        const eligibleNodeIds = new Set(placements.map(({ nodeId }) => nodeId));
        const nearestNode = network.nodes
            .filter(({ id }) => eligibleNodeIds.has(id))
            .map((node) => ({
                node,
                distance: Math.hypot(
                    node.point.x - point.x,
                    node.point.z - point.z,
                ),
            }))
            .filter(({ distance }) => distance <= JUNCTION_PICK_DISTANCE)
            .sort((first, second) => first.distance - second.distance)[0]?.node;
        return nearestNode === undefined
            ? null
            : { kind: 'junction', nodeId: nearestNode.id };
    }

    const nearestApproach = placements
        .filter((placement) => placement.nodeId === nodeId)
        .map((placement) => {
            const lanes = graph.lanes.filter(
                (lane) =>
                    lane.endNodeId === nodeId &&
                    lane.segmentId === placement.segmentId,
            );
            return {
                segmentId: placement.segmentId,
                distance: lanes.reduce(
                    (nearest, lane) =>
                        Math.min(
                            nearest,
                            distanceToPolyline(point, lane.centerline),
                        ),
                    Number.POSITIVE_INFINITY,
                ),
            };
        })
        .filter(({ distance }) => distance <= APPROACH_PICK_DISTANCE)
        .sort((first, second) => first.distance - second.distance)[0];
    return nearestApproach === undefined
        ? null
        : { kind: 'approach', segmentId: nearestApproach.segmentId };
}

function distanceToPolyline(
    point: RoadPoint,
    points: readonly RoadPoint[],
): number {
    let nearest: number = Number.POSITIVE_INFINITY;
    for (let index: number = 1; index < points.length; index += 1) {
        const start = points[index - 1];
        const end = points[index];
        if (start === undefined || end === undefined) continue;
        const dx: number = end.x - start.x;
        const dz: number = end.z - start.z;
        const denominator: number = dx * dx + dz * dz;
        const progress: number =
            denominator === 0
                ? 0
                : Math.max(
                      0,
                      Math.min(
                          1,
                          ((point.x - start.x) * dx +
                              (point.z - start.z) * dz) /
                              denominator,
                      ),
                  );
        nearest = Math.min(
            nearest,
            Math.hypot(
                point.x - start.x - dx * progress,
                point.z - start.z - dz * progress,
            ),
        );
    }
    return nearest;
}
