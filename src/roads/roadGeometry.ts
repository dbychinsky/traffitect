import {
    FOUR_LANE_ROAD_WIDTH,
    getRoadWidth,
    isOneWayRoadProfile,
    isWideRoadProfile,
    orientRoadProfile,
    TWO_LANE_ROAD_WIDTH,
    type RoadPoint,
    type RoadProfile,
} from '#/roads/model';
import {
    resolveRoadSegmentPoints,
    type RoadNetwork,
    type RoadNode,
    type RoadSegment,
} from '#/roads/network';
import { createSegmentPath } from '#/roads/roadCurveGeometry';
import { findTurningCircles } from '#/roads/turningCircles';
import {
    calculateNodeDegrees,
    calculateMinimumJunctionTrim,
    createMultiRoadJunctions,
    getIncidentRoads,
    type IncidentRoad,
    type MultiRoadJunction,
} from '#/roads/roadJunctionGeometry';
import { normalizePoint } from '#/roads/roadGeometryPrimitives';
export {
    createCurvedRoadPath,
    createRoadCurveGuide,
    createRoundedRoadPath,
} from '#/roads/roadCurveGeometry';
export type { RoadCurveGuide } from '#/roads/roadCurveGeometry';
export {
    calculatePathOffsetPoint,
    triangulateRoadPolygon,
} from '#/roads/roadGeometryPrimitives';
export {
    findFirstVehiclePavementViolation,
    isVehiclePathWithinPavement,
} from '#/roads/roadPavement';
export { sampleJunctionBoundarySegment } from '#/roads/roadJunctionGeometry';
import type {
    RoadJunctionPolygon,
    RoadRenderLayout,
    RoadRenderSection,
    RoadTransition,
} from '#/roads/roadGeometryTypes';
import { getSidewalkTypeData } from '#/roads/sidewalkTypes';
import { getRoadSpeedLimit } from '#/roads/speedLimits';
import {
    moveRoadTransition,
    planRoadTransition,
    type PlannedTransition,
    refineTransitionPath,
} from '#/roads/widening/roadTransition';
import {
    offsetPoint,
    calculateDistance,
    normalizeAngle,
    calculateAngle,
    calculateUnitDirection,
    calculateRoadPathLength,
    getPointAtPathDistance,
} from '#/roads/roadNetworkPrimitives';
export type {
    JunctionBoundarySegment,
    RoadPavementJunction,
    RoadPavementLayout,
    RoadPavementSection,
    RoadJunctionPolygon,
    RoadRenderLayout,
    RoadRenderSection,
    VehiclePavementViolation,
} from '#/roads/roadGeometryTypes';

/**
 * Default road width, which is the width of a two-lane road.
 */
export const ROAD_WIDTH: number = TWO_LANE_ROAD_WIDTH;
export { FOUR_LANE_ROAD_WIDTH, getRoadWidth, TWO_LANE_ROAD_WIDTH };

const MAXIMUM_CORNER_RADIUS: number = 2;
const CURVE_SUBDIVISIONS: number = 8;
const POINT_EQUALITY_EPSILON: number = 0.000001;
/** Length of a straight road that the join at its end covers. */
const CURVE_JOIN_OVERLAP: number = 0.12;
/** Largest distance between two road parts that touch. */
const JOIN_CONTACT_TOLERANCE: number = 0.01;
/** Length of a curved road that a transition covers at its node. */
const CURVE_NODE_COVER: number = 0.25;
/** Roads that turn less than this angle continue each other. */
const STRAIGHT_ANGLE_TOLERANCE: number = 0.01;
/** Length beside a junction for its crosswalk and its stop line. */
const JUNCTION_APPROACH_LENGTH: number = 1.2;
/** Length that a transition leaves at the free end of a road. */
const ROAD_END_LENGTH: number = 1;
/** Shortest part of a road between two joins. */
const ROAD_MIDDLE_LENGTH: number = 0.5;
/** Length with the full width that a transition leaves in a wide road. */
const FULL_WIDTH_LENGTH: number = 1;

interface RoadJoin {
    readonly pathPoints: readonly RoadPoint[];
    readonly pathProfiles: readonly [RoadProfile, RoadProfile];
    readonly transition: RoadTransition | null;
    readonly trimsBySegmentId: ReadonlyMap<string, RoadJoinTrim>;
}

/** Distances from a node to the parts of a road outside its join. */
interface RoadJoinTrim {
    readonly lanes: number;
    readonly pavement: number;
}

/** Describes a corner between two roads before their width changes. */
interface RoadCorner {
    /** Points between the two roads, without their ends. */
    readonly pathPoints: readonly RoadPoint[];
    readonly tangentDistance: number;
}

/**
 * Creates non-overlapping section and junction boundaries for a road network.
 */
export function createRoadRenderLayout(network: RoadNetwork): RoadRenderLayout {
    const nodeDegrees: ReadonlyMap<string, number> =
        calculateNodeDegrees(network);
    const multiRoadJunctions: ReadonlyMap<string, MultiRoadJunction> =
        createMultiRoadJunctions(network, nodeDegrees);
    const joins: ReadonlyMap<string, RoadJoin> = createRoadJoins(
        network,
        nodeDegrees,
        multiRoadJunctions,
    );
    const sections: readonly RoadRenderSection[] = network.segments.flatMap(
        (segment) =>
            createRenderSection(
                network,
                segment,
                nodeDegrees,
                multiRoadJunctions,
                joins,
            ),
    );
    const junctions: readonly RoadJunctionPolygon[] = network.nodes.flatMap(
        (node) =>
            createJunctionPolygon(
                network,
                node,
                nodeDegrees,
                multiRoadJunctions,
                joins,
            ),
    );

    return { sections, junctions, turningCircles: findTurningCircles(network) };
}

function createRenderSection(
    network: RoadNetwork,
    segment: RoadSegment,
    nodeDegrees: ReadonlyMap<string, number>,
    multiRoadJunctions: ReadonlyMap<string, MultiRoadJunction>,
    joins: ReadonlyMap<string, RoadJoin>,
): readonly RoadRenderSection[] {
    const points: readonly [RoadPoint, RoadPoint] | null =
        resolveRoadSegmentPoints(network, segment);

    if (points === null) {
        return [];
    }

    const pathPoints: readonly RoadPoint[] = createSegmentPath(points, segment);
    const segmentLength: number = calculateRoadPathLength(pathPoints);
    const startDegree: number = nodeDegrees.get(segment.startNodeId) ?? 0;
    const endDegree: number = nodeDegrees.get(segment.endNodeId) ?? 0;
    const [startJoin, endJoin] = [segment.startNodeId, segment.endNodeId].map(
        (nodeId) => joins.get(nodeId)?.trimsBySegmentId.get(segment.id),
    );
    const startTrim: number =
        startJoin?.pavement ??
        calculateJunctionTrim(
            segment,
            segment.startNodeId,
            startDegree,
            segmentLength,
            multiRoadJunctions,
        );
    const endTrim: number =
        endJoin?.pavement ??
        calculateJunctionTrim(
            segment,
            segment.endNodeId,
            endDegree,
            segmentLength,
            multiRoadJunctions,
        );

    return [
        {
            id: segment.id,
            profile: segment.profile,
            ...getSidewalkTypeData(segment.sidewalkType),
            pathPoints: trimRoadPath(pathPoints, startTrim, endTrim),
            lanePathPoints: trimRoadPath(
                pathPoints,
                startJoin?.lanes ?? startTrim,
                endJoin?.lanes ?? endTrim,
            ),
            startPoint: getPointAtPathDistance(pathPoints, startTrim),
            endPoint: getPointAtPathDistance(
                pathPoints,
                segmentLength - endTrim,
            ),
            startJunctionId: multiRoadJunctions.has(segment.startNodeId)
                ? segment.startNodeId
                : null,
            endJunctionId: multiRoadJunctions.has(segment.endNodeId)
                ? segment.endNodeId
                : null,
            hasStartCap: startDegree <= 1,
            hasEndCap: endDegree <= 1,
            hasStartJunction: startDegree > 1,
            hasEndJunction: endDegree > 1,
            hasStartCurvedJunction: startJoin !== undefined,
            hasEndCurvedJunction: endJoin !== undefined,
        },
    ];
}

/**
 * Trims a sampled road path by distances measured from its two endpoints.
 */
export function trimRoadPath(
    points: readonly RoadPoint[],
    startTrim: number,
    endTrim: number,
): readonly RoadPoint[] {
    const pathLength: number = calculateRoadPathLength(points);
    const endDistance: number = Math.max(startTrim, pathLength - endTrim);
    const trimmedPoints: RoadPoint[] = [
        getPointAtPathDistance(points, startTrim),
    ];
    let travelledDistance: number = 0;

    for (let index: number = 1; index < points.length - 1; index += 1) {
        travelledDistance += calculateDistance(
            points[index - 1],
            points[index],
        );

        if (
            travelledDistance > startTrim + POINT_EQUALITY_EPSILON &&
            travelledDistance < endDistance - POINT_EQUALITY_EPSILON
        ) {
            trimmedPoints.push(points[index]);
        }
    }

    trimmedPoints.push(getPointAtPathDistance(points, endDistance));

    return trimmedPoints;
}

function calculateJunctionTrim(
    segment: Pick<RoadSegment, 'id' | 'profile'>,
    nodeId: string,
    nodeDegree: number,
    availableLength: number,
    multiRoadJunctions: ReadonlyMap<string, MultiRoadJunction>,
): number {
    return nodeDegree <= 2
        ? 0
        : (multiRoadJunctions.get(nodeId)?.trimsBySegmentId.get(segment.id) ??
              calculateMinimumJunctionTrim(
                  getRoadWidth(segment.profile),
                  availableLength,
              ));
}

function createJunctionPolygon(
    network: RoadNetwork,
    node: RoadNode,
    nodeDegrees: ReadonlyMap<string, number>,
    multiRoadJunctions: ReadonlyMap<string, MultiRoadJunction>,
    joins: ReadonlyMap<string, RoadJoin>,
): readonly RoadJunctionPolygon[] {
    const nodeDegree: number = nodeDegrees.get(node.id) ?? 0;

    if (nodeDegree < 2) {
        return [];
    }

    if (nodeDegree === 2) {
        const join: RoadJoin | undefined = joins.get(node.id);

        return join === undefined
            ? []
            : [
                  {
                      nodeId: node.id,
                      profile: resolveJunctionProfile(network, node.id),
                      points: [],
                      boundarySegments: [],
                      isCompact: false,
                      pathPoints: join.pathPoints,
                      pathProfiles: join.pathProfiles,
                      transition: join.transition,
                  },
              ];
    }

    const points: readonly RoadPoint[] =
        multiRoadJunctions.get(node.id)?.points ?? [];

    return points.length >= 3
        ? [
              {
                  nodeId: node.id,
                  profile: resolveJunctionProfile(network, node.id),
                  points,
                  boundarySegments:
                      multiRoadJunctions.get(node.id)?.boundarySegments ?? [],
                  isCompact:
                      multiRoadJunctions.get(node.id)?.isCompact ?? false,
                  pathPoints: null,
                  pathProfiles: null,
                  transition: null,
              },
          ]
        : [];
}

function resolveJunctionProfile(
    network: RoadNetwork,
    nodeId: string,
): RoadProfile {
    return network.segments.some(
        (segment) =>
            (segment.startNodeId === nodeId || segment.endNodeId === nodeId) &&
            isWideRoadProfile(segment.profile),
    )
        ? 'four-lane'
        : 'two-lane';
}

/** Joins the two roads of every node that is not a junction. */
function createRoadJoins(
    network: RoadNetwork,
    nodeDegrees: ReadonlyMap<string, number>,
    multiRoadJunctions: ReadonlyMap<string, MultiRoadJunction>,
): ReadonlyMap<string, RoadJoin> {
    const segmentsById: ReadonlyMap<string, RoadSegment> = new Map(
        network.segments.map((segment) => [segment.id, segment]),
    );
    /** Returns how far a transition can reach from one end of a road. */
    const getFreeLength = (
        { length, segmentId }: IncidentRoad,
        nodeId: string,
    ): number => {
        const segment: RoadSegment = segmentsById.get(segmentId)!;
        const otherNodeId: string =
            segment.startNodeId === nodeId
                ? segment.endNodeId
                : segment.startNodeId;
        const degree: number = nodeDegrees.get(otherNodeId) ?? 0;
        if (degree === 2) return (length - ROAD_MIDDLE_LENGTH) / 2;

        return (
            length -
            (degree < 2
                ? ROAD_END_LENGTH
                : JUNCTION_APPROACH_LENGTH +
                  calculateJunctionTrim(
                      segment,
                      otherNodeId,
                      degree,
                      length,
                      multiRoadJunctions,
                  ))
        );
    };

    return new Map(
        network.nodes.flatMap((node) => {
            if (nodeDegrees.get(node.id) !== 2) return [];
            const join: RoadJoin | null = createRoadJoin(
                orderInTravelDirection(getIncidentRoads(network, node)),
                node,
                (road) => ({
                    freeLength: getFreeLength(road, node.id),
                    speedLimit: getRoadSpeedLimit(
                        segmentsById.get(road.segmentId)!,
                    ),
                }),
            );

            return join === null ? [] : [[node.id, join] as const];
        }),
    );
}

interface JoinedRoadLimits {
    readonly freeLength: number;
    readonly speedLimit: number;
}

function createRoadJoin(
    incidentRoads: ReturnType<typeof getIncidentRoads>,
    node: RoadNode,
    getLimits: (road: IncidentRoad) => JoinedRoadLimits,
): RoadJoin | null {
    if (incidentRoads.length !== 2) {
        return null;
    }

    const [first, second] = incidentRoads;
    const angle: number = calculateDirectionAngle(
        first.direction,
        second.direction,
    );

    if (angle <= POINT_EQUALITY_EPSILON) {
        return null;
    }

    // The connector runs from the first road through the node to the second
    // road, so an asymmetric profile is read in that travel direction.
    const pathProfiles: readonly [RoadProfile, RoadProfile] = [
        orientRoadProfile(first.profile, first.isStartingAtNode),
        orientRoadProfile(second.profile, !second.isStartingAtNode),
    ];

    if (pathProfiles[0] !== pathProfiles[1]) {
        return createTransitionJoin(
            [first, second],
            pathProfiles,
            Math.PI - angle <= STRAIGHT_ANGLE_TOLERANCE
                ? { pathPoints: [node.point], tangentDistance: 0 }
                : createRoadCorner(
                      [first, second],
                      pathProfiles,
                      node.point,
                      angle,
                      0,
                  ),
            [getLimits(first), getLimits(second)],
        );
    }

    if (
        Math.PI - angle <= POINT_EQUALITY_EPSILON &&
        !first.isCurve &&
        !second.isCurve
    ) {
        return null;
    }

    const { pathPoints, tangentDistance } = createRoadCorner(
        [first, second],
        pathProfiles,
        node.point,
        angle,
        CURVE_JOIN_OVERLAP,
    );
    const trim: RoadJoinTrim = {
        lanes: tangentDistance,
        pavement: tangentDistance,
    };

    return {
        pathPoints,
        pathProfiles,
        transition: null,
        trimsBySegmentId: new Map([
            [first.segmentId, trim],
            [second.segmentId, trim],
        ]),
    };
}

/** Rounds the corner between two roads, which overlaps them by a distance. */
function createRoadCorner(
    [first, second]: readonly [IncidentRoad, IncidentRoad],
    pathProfiles: readonly [RoadProfile, RoadProfile],
    nodePoint: RoadPoint,
    angle: number,
    overlap: number,
): RoadCorner {
    const maximumTangentDistance: number =
        Math.min(first.length, second.length) * 0.4;
    const desiredTangentDistance: number =
        MAXIMUM_CORNER_RADIUS / Math.tan(angle / 2);

    if (first.isCurve || second.isCurve) {
        const tangentDistance: number = Math.min(
            maximumTangentDistance,
            Math.max(
                getRoadWidth(pathProfiles[0]),
                getRoadWidth(pathProfiles[1]),
                desiredTangentDistance,
            ),
        );

        return {
            tangentDistance,
            pathPoints: createCurveConnector(first, second, tangentDistance),
        };
    }

    const tangentDistance: number = Math.min(
        desiredTangentDistance,
        maximumTangentDistance,
    );

    return {
        tangentDistance,
        pathPoints: createArcPath(
            nodePoint,
            first.direction,
            second.direction,
            tangentDistance,
            tangentDistance * Math.tan(angle / 2),
            getPointAtPathDistance(first.pathPoints, tangentDistance + overlap),
            getPointAtPathDistance(
                second.pathPoints,
                tangentDistance + overlap,
            ),
        ),
    };
}

/**
 * Joins two roads of different widths. The path follows both roads as far as
 * the tapers reach, so a curved road stays a curve.
 */
function createTransitionJoin(
    [first, second]: readonly [IncidentRoad, IncidentRoad],
    pathProfiles: readonly [RoadProfile, RoadProfile],
    { pathPoints: cornerPoints, tangentDistance }: RoadCorner,
    limits: readonly [JoinedRoadLimits, JoinedRoadLimits],
): RoadJoin {
    const rooms: readonly [number, number] = [
        limits[0].freeLength - tangentDistance,
        limits[1].freeLength - tangentDistance,
    ];
    const isCurve: boolean = first.isCurve || second.isCurve;
    const plan: PlannedTransition = planRoadTransition(pathProfiles, {
        cornerLength: calculateRoadPathLength(cornerPoints),
        rooms,
        speedLimit: Math.max(limits[0].speedLimit, limits[1].speedLimit),
        wideRooms: [rooms[0] - FULL_WIDTH_LENGTH, rooms[1] - FULL_WIDTH_LENGTH],
    });
    // The ends of a curve only match its edges without an overlap. The join
    // covers the node instead, because a curve changes its direction there.
    const overlap: number = isCurve ? 0 : CURVE_JOIN_OVERLAP;
    const [extents, laneExtents] = [plan.extents, plan.laneExtents].map(
        (pair) =>
            pair.map((extent, index) =>
                isCurve
                    ? Math.max(
                          extent,
                          Math.min(
                              CURVE_NODE_COVER,
                              [first, second][index].length * 0.1,
                          ),
                      )
                    : extent,
            ),
    );
    /** Lists the points of a road from the corner to the end of the join. */
    const getRoadPart = (
        { length, pathPoints }: IncidentRoad,
        extent: number,
    ): readonly RoadPoint[] =>
        trimRoadPath(
            pathPoints,
            tangentDistance,
            length - tangentDistance - extent - overlap,
        ).slice(1);

    return {
        pathPoints: refineTransitionPath([
            ...[...getRoadPart(first, extents[0])].reverse(),
            ...cornerPoints,
            ...getRoadPart(second, extents[1]),
        ]),
        pathProfiles,
        transition: moveRoadTransition(plan.transition, extents[0] + overlap),
        trimsBySegmentId: new Map(
            [first, second].map(({ segmentId }, index) => [
                segmentId,
                {
                    lanes: tangentDistance + laneExtents[index],
                    pavement: tangentDistance + extents[index],
                },
            ]),
        ),
    };
}

/**
 * Puts the road that leads traffic to the join first.
 *
 * Only a one-way road has such an order. Its left and right edge lines differ,
 * so the join must follow the direction of travel.
 */
function orderInTravelDirection(
    roads: ReturnType<typeof getIncidentRoads>,
): ReturnType<typeof getIncidentRoads> {
    const [first, second] = roads;
    const isReversed: boolean =
        roads.length === 2 &&
        ((isOneWayRoadProfile(first.profile) && first.isStartingAtNode) ||
            (isOneWayRoadProfile(second.profile) && !second.isStartingAtNode));

    return isReversed ? [second, first] : roads;
}

function createCurveConnector(
    first: IncidentRoad,
    second: IncidentRoad,
    trim: number,
): readonly RoadPoint[] {
    const firstPath: readonly RoadPoint[] = trimRoadPath(
        first.pathPoints,
        trim,
        0,
    );
    const secondPath: readonly RoadPoint[] = trimRoadPath(
        second.pathPoints,
        trim,
        0,
    );
    const start: RoadPoint = firstPath[0];
    const end: RoadPoint = secondPath[0];
    const firstDirection: RoadPoint = calculateUnitDirection(
        start,
        firstPath[1],
    );
    const secondDirection: RoadPoint = calculateUnitDirection(
        end,
        secondPath[1],
    );
    const collar: number = Math.min(0.05, calculateDistance(start, end) / 10);
    const innerStart: RoadPoint = offsetPoint(start, firstDirection, -collar);
    const innerEnd: RoadPoint = offsetPoint(end, secondDirection, -collar);
    const handle: number = calculateDistance(innerStart, innerEnd) / 3;
    const firstControl: RoadPoint = offsetPoint(
        innerStart,
        firstDirection,
        -handle,
    );
    const secondControl: RoadPoint = offsetPoint(
        innerEnd,
        secondDirection,
        -handle,
    );
    const bridge: RoadPoint[] = Array.from({ length: 25 }, (_, index) => {
        const t: number = index / 24;
        const u: number = 1 - t;
        return {
            x:
                u ** 3 * innerStart.x +
                3 * u ** 2 * t * firstControl.x +
                3 * u * t ** 2 * secondControl.x +
                t ** 3 * innerEnd.x,
            z:
                u ** 3 * innerStart.z +
                3 * u ** 2 * t * firstControl.z +
                3 * u * t ** 2 * secondControl.z +
                t ** 3 * innerEnd.z,
        };
    });
    return [start, ...bridge, end];
}

function calculateDirectionAngle(
    firstDirection: RoadPoint,
    secondDirection: RoadPoint,
): number {
    const dotProduct: number =
        firstDirection.x * secondDirection.x +
        firstDirection.z * secondDirection.z;

    return Math.acos(Math.max(-1, Math.min(1, dotProduct)));
}

function createArcPath(
    nodePoint: RoadPoint,
    firstDirection: RoadPoint,
    secondDirection: RoadPoint,
    tangentDistance: number,
    radius: number,
    firstJoinPoint: RoadPoint,
    secondJoinPoint: RoadPoint,
): readonly RoadPoint[] {
    const bisector: RoadPoint = normalizePoint({
        x: firstDirection.x + secondDirection.x,
        z: firstDirection.z + secondDirection.z,
    });
    const angle: number = calculateDirectionAngle(
        firstDirection,
        secondDirection,
    );
    const centreDistance: number = radius / Math.sin(angle / 2);
    const centrePoint: RoadPoint = offsetPoint(
        nodePoint,
        bisector,
        centreDistance,
    );
    const firstTangentPoint: RoadPoint = offsetPoint(
        nodePoint,
        firstDirection,
        tangentDistance,
    );
    const secondTangentPoint: RoadPoint = offsetPoint(
        nodePoint,
        secondDirection,
        tangentDistance,
    );

    const arcPoints: readonly RoadPoint[] = createArcPoints(
        centrePoint,
        firstTangentPoint,
        secondTangentPoint,
        radius,
    );

    return [firstJoinPoint, ...arcPoints, secondJoinPoint];
}

function createArcPoints(
    centrePoint: RoadPoint,
    firstTangentPoint: RoadPoint,
    secondTangentPoint: RoadPoint,
    radius: number,
): readonly RoadPoint[] {
    const startAngle: number = calculateAngle(centrePoint, firstTangentPoint);
    const endAngle: number = calculateAngle(centrePoint, secondTangentPoint);
    const angleDelta: number = normalizeAngle(endAngle - startAngle);

    return Array.from({ length: CURVE_SUBDIVISIONS + 1 }, (_, index) => {
        const progress: number = index / CURVE_SUBDIVISIONS;
        const angle: number = startAngle + angleDelta * progress;

        return {
            x: centrePoint.x + Math.cos(angle) * radius,
            z: centrePoint.z + Math.sin(angle) * radius,
        };
    });
}

/**
 * Returns whether a road ends at a join. The join covers a short part of a
 * straight road, so their ends are not at the same point.
 */
export function isRoadEndAtJoin(
    joinPath: readonly RoadPoint[],
    roadEnd: RoadPoint,
): boolean {
    return [joinPath[0], joinPath[joinPath.length - 1]].some(
        (joinEnd) =>
            calculateDistance(joinEnd, roadEnd) <
            CURVE_JOIN_OVERLAP + JOIN_CONTACT_TOLERANCE,
    );
}
