import type { RoadNetwork } from '#/roads/network';
import type { RoadPoint } from '#/roads/model';
import type { TrafficSignApproach } from '#/roads/trafficSigns';
import type { Lane, LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    getLaneEndTangent,
    type LaneTangent,
} from '#/traffic/lanes/laneTangents';

/**
 * Contains the stable world-space placement calculated for one approach sign.
 */
export interface TrafficSignPlacement extends TrafficSignApproach {
    readonly headingRadians: number;
    readonly position: RoadPoint;
}

/**
 * Describes a selectable approach and its distance from the pointer.
 */
export interface TrafficSignApproachSelection extends TrafficSignPlacement {
    readonly distance: number;
}

const SIGN_LATERAL_OFFSET: number = 0.18;
const SIGN_LONGITUDINAL_OFFSET: number = 0.35;
const SIGN_SELECTION_DISTANCE: number = 1.5;
const GEOMETRY_EPSILON: number = 0.000001;

/**
 * Finds the nearest valid junction approach under a scene pointer.
 */
export function findNearestTrafficSignApproach(
    network: RoadNetwork,
    laneGraph: LaneGraph,
    pointerPoint: RoadPoint,
): TrafficSignApproachSelection | null {
    const candidates: readonly TrafficSignPlacement[] =
        createTrafficSignPlacements(network, laneGraph);
    let nearest: TrafficSignApproachSelection | null = null;

    for (const candidate of candidates) {
        const candidateLanes: readonly Lane[] = findApproachLanes(
            laneGraph,
            candidate,
        );
        const distance: number = getDistanceToApproach(
            pointerPoint,
            candidateLanes,
        );

        if (
            distance > SIGN_SELECTION_DISTANCE ||
            (nearest !== null && distance >= nearest.distance)
        ) {
            continue;
        }

        nearest = { ...candidate, distance };
    }

    return nearest;
}

/**
 * Calculates the right-side placement for every incoming junction approach.
 */
export function createTrafficSignPlacements(
    network: RoadNetwork,
    laneGraph: LaneGraph,
): readonly TrafficSignPlacement[] {
    const placements: TrafficSignPlacement[] = [];
    const junctionNodeIds: ReadonlySet<string> = new Set(
        network.nodes
            .filter(
                (node) =>
                    network.segments.filter(
                        (segment) =>
                            segment.startNodeId === node.id ||
                            segment.endNodeId === node.id,
                    ).length >= 2,
            )
            .map((node) => node.id),
    );
    const seenApproaches: Set<string> = new Set();

    for (const lane of laneGraph.lanes) {
        if (!junctionNodeIds.has(lane.endNodeId)) {
            continue;
        }

        const approachKey: string = `${lane.endNodeId}|${lane.segmentId}`;

        if (seenApproaches.has(approachKey)) {
            continue;
        }

        const approachLanes: readonly Lane[] = laneGraph.lanes.filter(
            (candidate) =>
                candidate.endNodeId === lane.endNodeId &&
                candidate.segmentId === lane.segmentId,
        );
        const placement: TrafficSignPlacement | null =
            createApproachPlacement(approachLanes);

        if (placement !== null) {
            placements.push(placement);
            seenApproaches.add(approachKey);
        }
    }

    return placements.sort(comparePlacements);
}

function createApproachPlacement(
    lanes: readonly Lane[],
): TrafficSignPlacement | null {
    const candidates: readonly {
        readonly lane: Lane;
        readonly tangent: LaneTangent;
    }[] = lanes.flatMap((lane) => {
        const tangent: LaneTangent | null = getLaneEndTangent(lane);
        return tangent === null ? [] : [{ lane, tangent }];
    });

    if (candidates.length === 0) {
        return null;
    }

    const selected: {
        readonly lane: Lane;
        readonly tangent: LaneTangent;
    } = candidates.reduce((current, candidate) =>
        getLateralPosition(candidate) > getLateralPosition(current)
            ? candidate
            : current,
    );
    const endpoint: RoadPoint = selected.lane.centerline.at(-1)!;
    const rightNormal: RoadPoint = {
        x: -selected.tangent.z,
        z: selected.tangent.x,
    };
    const lateralDistance: number =
        selected.lane.width / 2 + SIGN_LATERAL_OFFSET;

    return {
        headingRadians: Math.atan2(selected.tangent.z, selected.tangent.x),
        nodeId: selected.lane.endNodeId,
        position: {
            x:
                endpoint.x -
                selected.tangent.x * SIGN_LONGITUDINAL_OFFSET +
                rightNormal.x * lateralDistance,
            z:
                endpoint.z -
                selected.tangent.z * SIGN_LONGITUDINAL_OFFSET +
                rightNormal.z * lateralDistance,
        },
        segmentId: selected.lane.segmentId,
    };
}

function getLateralPosition(candidate: {
    readonly lane: Lane;
    readonly tangent: LaneTangent;
}): number {
    const endpoint: RoadPoint = candidate.lane.centerline.at(-1)!;
    const rightNormal: RoadPoint = {
        x: -candidate.tangent.z,
        z: candidate.tangent.x,
    };

    return endpoint.x * rightNormal.x + endpoint.z * rightNormal.z;
}

function findApproachLanes(
    laneGraph: LaneGraph,
    placement: TrafficSignPlacement,
): readonly Lane[] {
    return laneGraph.lanes.filter(
        (lane) =>
            lane.segmentId === placement.segmentId &&
            lane.endNodeId === placement.nodeId,
    );
}

function getDistanceToApproach(
    point: RoadPoint,
    lanes: readonly Lane[],
): number {
    return lanes.reduce(
        (distance, lane) =>
            Math.min(distance, getDistanceToPolyline(point, lane.centerline)),
        Number.POSITIVE_INFINITY,
    );
}

function getDistanceToPolyline(
    point: RoadPoint,
    polyline: readonly RoadPoint[],
): number {
    let nearestDistance: number = Number.POSITIVE_INFINITY;

    for (let index: number = 1; index < polyline.length; index += 1) {
        nearestDistance = Math.min(
            nearestDistance,
            getDistanceToSegment(point, polyline[index - 1], polyline[index]),
        );
    }

    return nearestDistance;
}

function getDistanceToSegment(
    point: RoadPoint,
    start: RoadPoint,
    end: RoadPoint,
): number {
    const direction: RoadPoint = {
        x: end.x - start.x,
        z: end.z - start.z,
    };
    const lengthSquared: number =
        direction.x * direction.x + direction.z * direction.z;
    const progress: number =
        lengthSquared <= GEOMETRY_EPSILON
            ? 0
            : Math.max(
                  0,
                  Math.min(
                      1,
                      ((point.x - start.x) * direction.x +
                          (point.z - start.z) * direction.z) /
                          lengthSquared,
                  ),
              );
    const nearestPoint: RoadPoint = {
        x: start.x + direction.x * progress,
        z: start.z + direction.z * progress,
    };

    return Math.hypot(point.x - nearestPoint.x, point.z - nearestPoint.z);
}

function comparePlacements(
    first: TrafficSignPlacement,
    second: TrafficSignPlacement,
): number {
    return (
        first.nodeId.localeCompare(second.nodeId) ||
        first.segmentId.localeCompare(second.segmentId)
    );
}
