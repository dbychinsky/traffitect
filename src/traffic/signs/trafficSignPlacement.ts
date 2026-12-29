import { getSegmentShoulderWidth, type RoadNetwork } from '#/roads/network';
import type { RoadPoint } from '#/roads/model';
import type { TrafficSign, TrafficSignApproach } from '#/roads/trafficSigns';
import type { Lane, LaneGraph } from '#/traffic/lanes/laneGraph';
import { getStopYieldSignClearanceRadius } from '#/roads/trafficSignDimensions';
import {
    getLaneEndTangent,
    type LaneTangent,
} from '#/traffic/lanes/laneTangents';
import { calculateDistance } from '#/roads/roadNetworkPrimitives';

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

/**
 * Describes the shared geometric anchor of one signed incoming approach.
 */
export interface TrafficSignApproachAnchor extends TrafficSignApproach {
    readonly center: RoadPoint;
    readonly lanes: readonly TrafficSignLaneAnchor[];
    readonly tangent: LaneTangent;
}

/**
 * Describes one incoming lane at the signed approach anchor.
 */
export interface TrafficSignLaneAnchor {
    readonly distanceFromLaneEnd: number;
    readonly lane: Lane;
    readonly point: RoadPoint;
    readonly tangent: LaneTangent;
}

const SIGN_LATERAL_OFFSET: number = 0.18;
const SIGN_LONGITUDINAL_OFFSET: number = 0.35;
const SIGN_SELECTION_DISTANCE: number = 1.5;
const SIGN_ALTERNATIVE_STEP: number = 0.25;
const SIGN_MAXIMUM_ALTERNATIVE_OFFSET: number = 2;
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
    const approaches: readonly TrafficSignApproach[] = [
        ...new Map(
            laneGraph.lanes
                .filter((lane) => junctionNodeIds.has(lane.endNodeId))
                .map((lane) => [
                    `${lane.endNodeId}|${lane.segmentId}`,
                    { nodeId: lane.endNodeId, segmentId: lane.segmentId },
                ]),
        ).values(),
    ].sort(compareApproaches);

    for (const approach of approaches) {
        const approachLanes: readonly Lane[] = findApproachLanes(
            laneGraph,
            approach,
        );
        const placement: TrafficSignPlacement | null = createApproachPlacement(
            approachLanes,
            (network.trafficSigns ?? [])
                .filter(
                    (sign) =>
                        sign.nodeId !== approach.nodeId ||
                        sign.segmentId !== approach.segmentId,
                )
                .map((sign) => sign.position),
            getSegmentShoulderWidth(network, approach.segmentId),
        );
        if (placement === null) continue;

        placements.push(placement);
    }

    return placements.sort(comparePlacements);
}

/**
 * Creates the world-space anchor shared by traffic-control markings and
 * junction admission for one sign.
 */
export function createTrafficSignApproachAnchor(
    laneGraph: LaneGraph,
    sign: TrafficSign,
): TrafficSignApproachAnchor | null {
    const lanes: readonly Lane[] = findApproachLanes(laneGraph, sign);
    const laneAnchors: readonly TrafficSignLaneAnchor[] = lanes.flatMap(
        (lane) => {
            const tangent = getLaneTangentAtSign(lane, sign.position);
            const distanceFromLaneEnd: number = getDistanceFromSignToLaneEnd(
                lane,
                sign.position,
            );

            if (tangent === null) {
                return [];
            }

            return [
                {
                    distanceFromLaneEnd,
                    lane,
                    point: getPointAtDistanceFromLaneEnd(
                        lane,
                        distanceFromLaneEnd,
                    ),
                    tangent,
                },
            ];
        },
    );

    return createApproachAnchor(sign, laneAnchors);
}

/**
 * Creates the approach anchor at one distance from the junction end of every
 * incoming lane of an approach.
 *
 * It returns null for an approach without incoming lanes or with a lane that
 * is not longer than the distance.
 */
export function createApproachAnchorAtDistance(
    laneGraph: LaneGraph,
    approach: TrafficSignApproach,
    distanceFromLaneEnd: number,
): TrafficSignApproachAnchor | null {
    const lanes: readonly Lane[] = findApproachLanes(laneGraph, approach);

    if (
        lanes.length === 0 ||
        !Number.isFinite(distanceFromLaneEnd) ||
        distanceFromLaneEnd <= 0 ||
        lanes.some(
            (lane) => getPolylineLength(lane.centerline) <= distanceFromLaneEnd,
        )
    ) {
        return null;
    }

    const laneAnchors: readonly TrafficSignLaneAnchor[] = lanes.flatMap(
        (lane) => {
            const point: RoadPoint = getPointAtDistanceFromLaneEnd(
                lane,
                distanceFromLaneEnd,
            );
            const tangent: LaneTangent | null = getLaneTangentAtSign(
                lane,
                point,
            );

            return tangent === null
                ? []
                : [{ distanceFromLaneEnd, lane, point, tangent }];
        },
    );

    return laneAnchors.length === lanes.length
        ? createApproachAnchor(approach, laneAnchors)
        : null;
}

/**
 * Returns whether an approach has incoming lanes that end at its junction.
 */
export function hasIncomingApproachLanes(
    laneGraph: LaneGraph,
    approach: TrafficSignApproach,
): boolean {
    return findApproachLanes(laneGraph, approach).length > 0;
}

function createApproachAnchor(
    approach: TrafficSignApproach,
    laneAnchors: readonly TrafficSignLaneAnchor[],
): TrafficSignApproachAnchor | null {
    if (laneAnchors.length === 0) {
        return null;
    }

    const tangent = normalizeTangent(
        laneAnchors.reduce(
            (sum, anchor) => ({
                x: sum.x + anchor.tangent.x,
                z: sum.z + anchor.tangent.z,
            }),
            { x: 0, z: 0 },
        ),
    );

    if (tangent === null) {
        return null;
    }

    return Object.freeze({
        center: Object.freeze({
            x:
                laneAnchors.reduce((sum, anchor) => sum + anchor.point.x, 0) /
                laneAnchors.length,
            z:
                laneAnchors.reduce((sum, anchor) => sum + anchor.point.z, 0) /
                laneAnchors.length,
        }),
        lanes: Object.freeze(laneAnchors),
        nodeId: approach.nodeId,
        segmentId: approach.segmentId,
        tangent,
    });
}

/**
 * Returns the distance from a sign projection to the end of an incoming lane.
 */
export function getDistanceFromSignToLaneEnd(
    lane: Lane,
    signPosition: RoadPoint,
): number {
    let distanceFromLaneStart: number = 0;
    let nearestDistanceToSign: number = Number.POSITIVE_INFINITY;
    let distanceToNearestProjection: number = 0;

    for (let index = 1; index < lane.centerline.length; index += 1) {
        const start: RoadPoint = lane.centerline[index - 1];
        const end: RoadPoint = lane.centerline[index];
        const segmentLength: number = calculateDistance(start, end);
        const progress: number = getSegmentProgress(start, end, signPosition);
        const projected: RoadPoint = {
            x: start.x + (end.x - start.x) * progress,
            z: start.z + (end.z - start.z) * progress,
        };
        const distanceToProjection: number = calculateDistance(
            projected,
            signPosition,
        );

        if (distanceToProjection < nearestDistanceToSign) {
            nearestDistanceToSign = distanceToProjection;
            distanceToNearestProjection =
                distanceFromLaneStart + segmentLength * progress;
        }

        distanceFromLaneStart += segmentLength;
    }

    return Math.max(
        distanceFromLaneStart - distanceToNearestProjection,
        GEOMETRY_EPSILON,
    );
}

function createApproachPlacement(
    lanes: readonly Lane[],
    occupiedPositions: readonly RoadPoint[],
    shoulderWidth: number,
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
    const lateralDistance: number =
        selected.lane.width / 2 + shoulderWidth + SIGN_LATERAL_OFFSET;
    const signClearance: number = getStopYieldSignClearanceRadius();
    let preferredPlacement: TrafficSignPlacement | null = null;

    for (
        let alternativeOffset: number = 0;
        alternativeOffset <= SIGN_MAXIMUM_ALTERNATIVE_OFFSET;
        alternativeOffset += SIGN_ALTERNATIVE_STEP
    ) {
        const distanceFromLaneEnd: number =
            SIGN_LONGITUDINAL_OFFSET + alternativeOffset;
        if (
            distanceFromLaneEnd >= getPolylineLength(selected.lane.centerline)
        ) {
            break;
        }

        const lanePoint: RoadPoint = getPointAtDistanceFromLaneEnd(
            selected.lane,
            distanceFromLaneEnd,
        );
        const tangent: LaneTangent | null = getLaneTangentAtSign(
            selected.lane,
            lanePoint,
        );
        if (tangent === null) continue;

        const rightNormal: RoadPoint = {
            x: -tangent.z,
            z: tangent.x,
        };
        const position: RoadPoint = {
            x: lanePoint.x + rightNormal.x * lateralDistance,
            z: lanePoint.z + rightNormal.z * lateralDistance,
        };
        const isClear: boolean = occupiedPositions.every(
            (occupied) =>
                calculateDistance(position, occupied) >= signClearance * 2,
        );
        const placement: TrafficSignPlacement = {
            headingRadians: Math.atan2(tangent.z, tangent.x),
            nodeId: selected.lane.endNodeId,
            position,
            segmentId: selected.lane.segmentId,
        };
        preferredPlacement ??= placement;
        if (isClear) return placement;
    }

    return preferredPlacement;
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
    placement: TrafficSignApproach,
): readonly Lane[] {
    return laneGraph.lanes.filter(
        (lane) =>
            lane.segmentId === placement.segmentId &&
            lane.endNodeId === placement.nodeId,
    );
}

function getPointAtDistanceFromLaneEnd(
    lane: Lane,
    distanceFromLaneEnd: number,
): RoadPoint {
    const targetDistance: number = Math.max(
        getPolylineLength(lane.centerline) - distanceFromLaneEnd,
        0,
    );
    let travelledDistance: number = 0;

    for (let index = 1; index < lane.centerline.length; index += 1) {
        const start: RoadPoint = lane.centerline[index - 1];
        const end: RoadPoint = lane.centerline[index];
        const segmentLength: number = calculateDistance(start, end);

        if (travelledDistance + segmentLength >= targetDistance) {
            const progress: number =
                segmentLength <= GEOMETRY_EPSILON
                    ? 0
                    : (targetDistance - travelledDistance) / segmentLength;

            return {
                x: start.x + (end.x - start.x) * progress,
                z: start.z + (end.z - start.z) * progress,
            };
        }

        travelledDistance += segmentLength;
    }

    return lane.centerline.at(-1)!;
}

function getLaneTangentAtSign(
    lane: Lane,
    signPosition: RoadPoint,
): LaneTangent | null {
    const distanceFromLaneEnd: number = getDistanceFromSignToLaneEnd(
        lane,
        signPosition,
    );
    const targetDistance: number = Math.max(
        getPolylineLength(lane.centerline) - distanceFromLaneEnd,
        0,
    );
    let travelledDistance: number = 0;

    for (let index = 1; index < lane.centerline.length; index += 1) {
        const start: RoadPoint = lane.centerline[index - 1];
        const end: RoadPoint = lane.centerline[index];
        const segmentLength: number = calculateDistance(start, end);

        if (travelledDistance + segmentLength >= targetDistance) {
            return normalizeTangent({
                x: end.x - start.x,
                z: end.z - start.z,
            });
        }

        travelledDistance += segmentLength;
    }

    return getLaneEndTangent(lane);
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

function getPolylineLength(points: readonly RoadPoint[]): number {
    let length: number = 0;

    for (let index = 1; index < points.length; index += 1) {
        length += calculateDistance(points[index - 1], points[index]);
    }

    return length;
}

function getSegmentProgress(
    start: RoadPoint,
    end: RoadPoint,
    point: RoadPoint,
): number {
    const directionX: number = end.x - start.x;
    const directionZ: number = end.z - start.z;
    const lengthSquared: number =
        directionX * directionX + directionZ * directionZ;

    if (lengthSquared <= GEOMETRY_EPSILON) {
        return 0;
    }

    return Math.max(
        0,
        Math.min(
            1,
            ((point.x - start.x) * directionX +
                (point.z - start.z) * directionZ) /
                lengthSquared,
        ),
    );
}

function normalizeTangent(tangent: RoadPoint): LaneTangent | null {
    const length: number = Math.hypot(tangent.x, tangent.z);

    return length <= GEOMETRY_EPSILON || !Number.isFinite(length)
        ? null
        : { x: tangent.x / length, z: tangent.z / length };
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
    return compareApproaches(first, second);
}

function compareApproaches(
    first: TrafficSignApproach,
    second: TrafficSignApproach,
): number {
    return (
        first.nodeId.localeCompare(second.nodeId) ||
        first.segmentId.localeCompare(second.segmentId)
    );
}
