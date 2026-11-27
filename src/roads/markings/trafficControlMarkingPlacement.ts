import type { RoadCrosswalk } from '#/roads/markings/crosswalkMarkings';
import {
    getTrafficControlMarkingOverride,
    getTrafficControlMarkingOverrides,
    type TrafficControlMarkingApproach,
    type TrafficControlMarkingOverride,
    type TrafficControlMarkingType,
} from '#/roads/markings/roadMarkingConfiguration';
import type { RoadMarkingStandard } from '#/roads/markings/roadMarkingStandards';
import {
    evaluateTrafficControlMarkingPlacement,
    resolveTrafficControlMarkings,
    type ResolvedTrafficControlMarking,
    type TrafficControlMarkingPlacementResult,
} from '#/roads/markings/trafficControlMarkings';
import type { RoadPoint } from '#/roads/model';
import {
    findNearestRoadSegment,
    resolveRoadSegmentPoints,
    type RoadNetwork,
    type RoadSegment,
} from '#/roads/network';
import {
    calculateRoadDistanceAtProgress,
    calculateRoadSegmentPathLength,
} from '#/roads/roadNetworkPathGeometry';
import {
    getTrafficSigns,
    type TrafficSign,
    type TrafficSignType,
} from '#/roads/trafficSigns';
import type { Lane, LaneGraph } from '#/traffic/lanes/laneGraph';
import { getDistanceFromSignToLaneEnd } from '#/traffic/signs/trafficSignPlacement';

/**
 * Describes the junction approach under the pointer for STOP or YIELD marking
 * editing, together with the candidate placement at the pointer.
 */
export interface TrafficControlMarkingSelection extends TrafficControlMarkingApproach {
    /** Candidate distance from the junction end of the lanes to the centre. */
    readonly distanceFromJunction: number;
    /** Current effective marking of the approach, if any. */
    readonly effectiveMarking: ResolvedTrafficControlMarking | null;
    readonly override: TrafficControlMarkingOverride | null;
    /** Candidate marking of the requested type at the pointer. */
    readonly placement: TrafficControlMarkingPlacementResult;
    /** Pointer position projected onto the road. */
    readonly position: RoadPoint;
    readonly signType: TrafficSignType | null;
}

/**
 * Finds the junction approach nearest to the pointer and evaluates a marking
 * of the requested type at the pointer distance.
 *
 * The pointer selects the nearer junction end of the road under it.
 * A fixed approach, used while moving a marking, ignores every other road.
 * It never mutates the network.
 */
export function findTrafficControlMarkingSelection(
    network: RoadNetwork,
    laneGraph: LaneGraph,
    crosswalks: readonly RoadCrosswalk[],
    standard: RoadMarkingStandard,
    pointerPoint: RoadPoint,
    type: TrafficControlMarkingType,
    fixedApproach: TrafficControlMarkingApproach | null = null,
): TrafficControlMarkingSelection | null {
    const hit = findNearestRoadSegment(network, pointerPoint);
    const segment: RoadSegment | undefined =
        hit === null
            ? undefined
            : network.segments.find(
                  (candidate) => candidate.id === hit.segmentId,
              );
    const points =
        segment === undefined
            ? null
            : resolveRoadSegmentPoints(network, segment);

    if (hit === null || segment === undefined || points === null) {
        return null;
    }

    const approach: TrafficControlMarkingApproach | null =
        fixedApproach === null
            ? findNearerJunctionApproach(
                  network,
                  segment,
                  calculateRoadDistanceAtProgress(
                      segment,
                      points,
                      hit.progress,
                  ),
                  calculateRoadSegmentPathLength(segment, points),
              )
            : fixedApproach.segmentId === segment.id
              ? fixedApproach
              : null;

    if (approach === null) {
        return null;
    }

    const trafficSigns: readonly TrafficSign[] = getTrafficSigns(network);
    const overrides: readonly TrafficControlMarkingOverride[] =
        getTrafficControlMarkingOverrides(network);
    const incomingLane: Lane | undefined = laneGraph.lanes.find(
        (lane) =>
            lane.segmentId === approach.segmentId &&
            lane.endNodeId === approach.nodeId,
    );
    const distanceFromJunction: number =
        incomingLane === undefined
            ? 0
            : getDistanceFromSignToLaneEnd(incomingLane, hit.point);
    const sign: TrafficSign | undefined = trafficSigns.find(
        (candidate) =>
            candidate.nodeId === approach.nodeId &&
            candidate.segmentId === approach.segmentId,
    );

    return Object.freeze({
        distanceFromJunction,
        effectiveMarking:
            resolveTrafficControlMarkings(
                laneGraph,
                trafficSigns,
                standard,
                crosswalks,
                overrides,
            ).find(
                (marking) =>
                    marking.nodeId === approach.nodeId &&
                    marking.segmentId === approach.segmentId,
            ) ?? null,
        nodeId: approach.nodeId,
        override: getTrafficControlMarkingOverride(network, approach),
        placement: evaluateTrafficControlMarkingPlacement(
            laneGraph,
            trafficSigns,
            standard,
            crosswalks,
            overrides,
            {
                distanceFromJunction,
                mode: 'custom',
                nodeId: approach.nodeId,
                segmentId: approach.segmentId,
                type,
            },
        ),
        position: hit.point,
        segmentId: approach.segmentId,
        signType: sign?.type ?? null,
    });
}

/**
 * Returns the junction end of a segment that is nearer to a distance measured
 * along the segment from its start node.
 */
function findNearerJunctionApproach(
    network: RoadNetwork,
    segment: RoadSegment,
    distanceAlongSegment: number,
    segmentLength: number,
): TrafficControlMarkingApproach | null {
    const candidates = [
        { distance: distanceAlongSegment, nodeId: segment.startNodeId },
        {
            distance: segmentLength - distanceAlongSegment,
            nodeId: segment.endNodeId,
        },
    ]
        .filter(({ nodeId }) => isJunctionNode(network, nodeId))
        .sort((first, second) => first.distance - second.distance);
    const nearest = candidates[0];

    return nearest === undefined
        ? null
        : { nodeId: nearest.nodeId, segmentId: segment.id };
}

function isJunctionNode(network: RoadNetwork, nodeId: string): boolean {
    return (
        network.segments.filter(
            (segment) =>
                segment.startNodeId === nodeId || segment.endNodeId === nodeId,
        ).length >= 2
    );
}
