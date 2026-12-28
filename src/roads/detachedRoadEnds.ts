import { pruneRoadMarkingConfiguration } from '#/roads/markings/roadMarkingConfiguration';
import type { RoadNodeId, RoadPoint } from '#/roads/model';
import {
    resolveRoadSegmentPoints,
    ROAD_NODE_SNAP_DISTANCE,
    type RoadNetwork,
    type RoadNode,
    type RoadSegment,
} from '#/roads/network';
import { projectPointOntoRoadSegment } from '#/roads/roadNetworkPathGeometry';
import { calculateDistance } from '#/roads/roadNetworkPrimitives';
import { pruneTrafficSigns } from '#/roads/trafficSigns';

/** A road end this close to a road axis was placed on that road. */
const ROAD_AXIS_TOLERANCE: number = 0.001;

/**
 * Connects road ends that lie on another road right next to its junction.
 *
 * Earlier versions of the editor could give such a road end its own node. The
 * road looked connected, but vehicles could not turn onto it, and new vehicles
 * appeared inside the junction. A network without such ends is returned as is.
 */
export function connectDetachedRoadEnds(network: RoadNetwork): RoadNetwork {
    const junctionIdByRoadEndId: Map<RoadNodeId, RoadNodeId> = new Map();

    for (const node of network.nodes) {
        const roads: readonly RoadSegment[] = network.segments.filter(
            (segment) => hasEnd(segment, node.id),
        );
        if (roads.length !== 1) {
            continue;
        }

        const junctionId: RoadNodeId | null = findJunctionBesideRoadEnd(
            network,
            node,
            roads[0],
        );
        if (junctionId !== null) {
            junctionIdByRoadEndId.set(node.id, junctionId);
        }
    }

    if (junctionIdByRoadEndId.size === 0) {
        return network;
    }

    const segments: readonly RoadSegment[] = network.segments.map(
        (segment) => ({
            ...segment,
            startNodeId:
                junctionIdByRoadEndId.get(segment.startNodeId) ??
                segment.startNodeId,
            endNodeId:
                junctionIdByRoadEndId.get(segment.endNodeId) ??
                segment.endNodeId,
        }),
    );
    const nodes: readonly RoadNode[] = network.nodes.filter(({ id }) =>
        segments.some((segment) => hasEnd(segment, id)),
    );
    const { markingConfiguration, ...connected } = {
        ...network,
        nodes,
        segments,
    };
    const prunedMarkingConfiguration = pruneRoadMarkingConfiguration({
        markingConfiguration,
        nodes,
        segments,
    });

    return {
        ...connected,
        trafficSigns: pruneTrafficSigns(connected),
        ...(prunedMarkingConfiguration === undefined
            ? {}
            : { markingConfiguration: prunedMarkingConfiguration }),
    };
}

function findJunctionBesideRoadEnd(
    network: RoadNetwork,
    roadEnd: RoadNode,
    road: RoadSegment,
): RoadNodeId | null {
    const otherEndId: RoadNodeId =
        road.startNodeId === roadEnd.id ? road.endNodeId : road.startNodeId;

    for (const segment of network.segments) {
        const points: readonly [RoadPoint, RoadPoint] | null =
            segment.id === road.id
                ? null
                : resolveRoadSegmentPoints(network, segment);
        if (
            points === null ||
            calculateDistance(
                projectPointOntoRoadSegment(segment, points, roadEnd.point)
                    .point,
                roadEnd.point,
            ) > ROAD_AXIS_TOLERANCE
        ) {
            continue;
        }

        const junctionId: RoadNodeId | undefined = [
            segment.startNodeId,
            segment.endNodeId,
        ].find(
            (nodeId, index) =>
                calculateDistance(points[index], roadEnd.point) <=
                    ROAD_NODE_SNAP_DISTANCE &&
                nodeId !== otherEndId &&
                // Two roads between the same junctions would cover each other.
                !network.segments.some(
                    (other) =>
                        hasEnd(other, nodeId) && hasEnd(other, otherEndId),
                ),
        );
        if (junctionId !== undefined) {
            return junctionId;
        }
    }

    return null;
}

function hasEnd(segment: RoadSegment, nodeId: RoadNodeId): boolean {
    return segment.startNodeId === nodeId || segment.endNodeId === nodeId;
}
