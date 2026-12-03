import {
    FOUR_LANE_ROAD_WIDTH,
    getRoadWidth,
    isWideRoadProfile,
    orientRoadProfile,
    TWO_LANE_ROAD_WIDTH,
    type RoadPoint,
    type RoadProfile,
} from '#/roads/model';
import {
    getRoadNode,
    resolveRoadSegmentPoints,
    type RoadNetwork,
    type RoadNode,
    type RoadSegment,
} from '#/roads/network';
import { createCurvedRoadPath } from '#/roads/roadCurveGeometry';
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
} from '#/roads/roadGeometryTypes';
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
const CURVE_JOIN_OVERLAP: number = 0.12;
const ROAD_PROFILE_TRANSITION_DISTANCE: number = 3;

interface RoadJoin {
    readonly pathPoints: readonly RoadPoint[];
    readonly pathProfiles: readonly [RoadProfile, RoadProfile];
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
    const sections: readonly RoadRenderSection[] = network.segments.flatMap(
        (segment) =>
            createRenderSection(
                network,
                segment,
                nodeDegrees,
                multiRoadJunctions,
            ),
    );
    const junctions: readonly RoadJunctionPolygon[] = network.nodes.flatMap(
        (node) =>
            createJunctionPolygon(
                network,
                node,
                nodeDegrees,
                multiRoadJunctions,
            ),
    );

    return { sections, junctions };
}

/**
 * Returns the length of a road path in scene metres.
 */
export function calculateRoadPathLength(points: readonly RoadPoint[]): number {
    let length: number = 0;

    for (let index: number = 0; index < points.length - 1; index += 1) {
        length += calculateDistance(points[index], points[index + 1]);
    }

    return length;
}

function createRenderSection(
    network: RoadNetwork,
    segment: RoadSegment,
    nodeDegrees: ReadonlyMap<string, number>,
    multiRoadJunctions: ReadonlyMap<string, MultiRoadJunction>,
): readonly RoadRenderSection[] {
    const points: readonly [RoadPoint, RoadPoint] | null =
        resolveRoadSegmentPoints(network, segment);

    if (points === null) {
        return [];
    }

    const pathPoints: readonly RoadPoint[] = createSegmentPath(points, segment);
    const segmentLength: number = calculateRoadPathLength(pathPoints);
    const width: number = getRoadWidth(segment.profile);
    const startDegree: number = nodeDegrees.get(segment.startNodeId) ?? 0;
    const endDegree: number = nodeDegrees.get(segment.endNodeId) ?? 0;
    const hasStartCurvedJunction: boolean = isCurvedJunction(
        network,
        segment.startNodeId,
        startDegree,
    );
    const hasEndCurvedJunction: boolean = isCurvedJunction(
        network,
        segment.endNodeId,
        endDegree,
    );
    const startTrim: number = calculateJunctionTrim(
        network,
        segment.startNodeId,
        startDegree,
        segment.id,
        width,
        segmentLength,
        multiRoadJunctions,
    );
    const endTrim: number = calculateJunctionTrim(
        network,
        segment.endNodeId,
        endDegree,
        segment.id,
        width,
        segmentLength,
        multiRoadJunctions,
    );

    return [
        {
            id: segment.id,
            profile: segment.profile,
            pathPoints: trimRoadPath(pathPoints, startTrim, endTrim),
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
            hasStartCurvedJunction,
            hasEndCurvedJunction,
        },
    ];
}

function createSegmentPath(
    points: readonly [RoadPoint, RoadPoint],
    segment: RoadSegment,
): readonly RoadPoint[] {
    return segment.controlPoint === undefined
        ? points
        : createCurvedRoadPath([points[0], segment.controlPoint, points[1]]);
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

function getPointAtPathDistance(
    points: readonly RoadPoint[],
    targetDistance: number,
): RoadPoint {
    let travelledDistance: number = 0;

    for (let index: number = 0; index < points.length - 1; index += 1) {
        const startPoint: RoadPoint = points[index];
        const endPoint: RoadPoint = points[index + 1];
        const segmentLength: number = calculateDistance(startPoint, endPoint);
        const segmentEndDistance: number = travelledDistance + segmentLength;

        if (targetDistance <= segmentEndDistance) {
            const segmentProgress: number =
                segmentLength === 0
                    ? 0
                    : (targetDistance - travelledDistance) / segmentLength;

            return {
                x: startPoint.x + (endPoint.x - startPoint.x) * segmentProgress,
                z: startPoint.z + (endPoint.z - startPoint.z) * segmentProgress,
            };
        }

        travelledDistance = segmentEndDistance;
    }

    return points.at(-1)!;
}

function isCurvedJunction(
    network: RoadNetwork,
    nodeId: string,
    nodeDegree: number,
): boolean {
    if (nodeDegree !== 2) {
        return false;
    }

    const node: RoadNode | null = getRoadNode(network, nodeId);

    return node !== null && createRoadJoin(network, node) !== null;
}

function calculateJunctionTrim(
    network: RoadNetwork,
    nodeId: string,
    nodeDegree: number,
    segmentId: string,
    width: number,
    availableLength: number,
    multiRoadJunctions: ReadonlyMap<string, MultiRoadJunction>,
): number {
    if (nodeDegree <= 1) {
        return 0;
    }

    if (nodeDegree > 2) {
        const junction: MultiRoadJunction | undefined =
            multiRoadJunctions.get(nodeId);

        return (
            junction?.trimsBySegmentId.get(segmentId) ??
            calculateMinimumJunctionTrim(width, availableLength)
        );
    }

    const node: RoadNode | null = getRoadNode(network, nodeId);
    const join: RoadJoin | null =
        node === null ? null : createRoadJoin(network, node);

    return join?.tangentDistance ?? 0;
}

function createJunctionPolygon(
    network: RoadNetwork,
    node: RoadNode,
    nodeDegrees: ReadonlyMap<string, number>,
    multiRoadJunctions: ReadonlyMap<string, MultiRoadJunction>,
): readonly RoadJunctionPolygon[] {
    const nodeDegree: number = nodeDegrees.get(node.id) ?? 0;

    if (nodeDegree < 2) {
        return [];
    }

    if (nodeDegree === 2) {
        const join: RoadJoin | null = createRoadJoin(network, node);

        return join === null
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

function createRoadJoin(network: RoadNetwork, node: RoadNode): RoadJoin | null {
    const incidentRoads: ReturnType<typeof getIncidentRoads> = getIncidentRoads(
        network,
        node,
    );

    if (incidentRoads.length !== 2) {
        return null;
    }

    const angle: number = calculateDirectionAngle(
        incidentRoads[0].direction,
        incidentRoads[1].direction,
    );

    if (angle <= POINT_EQUALITY_EPSILON) {
        return null;
    }

    const maximumTangentDistance: number =
        Math.min(incidentRoads[0].length, incidentRoads[1].length) * 0.4;
    // The connector runs from the first road through the node to the second
    // road, so an asymmetric profile is read in that travel direction.
    const pathProfiles: readonly [RoadProfile, RoadProfile] = [
        orientRoadProfile(
            incidentRoads[0].profile,
            incidentRoads[0].isStartingAtNode,
        ),
        orientRoadProfile(
            incidentRoads[1].profile,
            !incidentRoads[1].isStartingAtNode,
        ),
    ];
    const hasProfileTransition: boolean = pathProfiles[0] !== pathProfiles[1];

    if (incidentRoads.some((road) => road.isCurve)) {
        const tangentDistance: number = Math.min(
            maximumTangentDistance,
            Math.max(
                getRoadWidth(pathProfiles[0]),
                getRoadWidth(pathProfiles[1]),
                MAXIMUM_CORNER_RADIUS / Math.tan(angle / 2),
            ),
        );
        return {
            tangentDistance,
            pathProfiles,
            pathPoints: createCurveConnector(
                incidentRoads[0],
                incidentRoads[1],
                tangentDistance,
            ),
        };
    }

    if (Math.abs(Math.PI - angle) <= POINT_EQUALITY_EPSILON) {
        if (!hasProfileTransition) {
            return null;
        }

        const tangentDistance: number = Math.min(
            ROAD_PROFILE_TRANSITION_DISTANCE,
            maximumTangentDistance,
        );

        return {
            tangentDistance,
            pathProfiles,
            pathPoints: createStraightTransitionPath(
                node.point,
                getIncidentRoadJoinPoint(incidentRoads[0], tangentDistance),
                getIncidentRoadJoinPoint(incidentRoads[1], tangentDistance),
            ),
        };
    }

    const desiredTangentDistance: number =
        MAXIMUM_CORNER_RADIUS / Math.tan(angle / 2);
    const tangentDistance: number = Math.min(
        Math.max(
            desiredTangentDistance,
            hasProfileTransition ? ROAD_PROFILE_TRANSITION_DISTANCE : 0,
        ),
        maximumTangentDistance,
    );
    const radius: number = tangentDistance * Math.tan(angle / 2);

    return {
        tangentDistance,
        pathProfiles,
        pathPoints: createArcPath(
            node.point,
            incidentRoads[0].direction,
            incidentRoads[1].direction,
            tangentDistance,
            radius,
            getIncidentRoadJoinPoint(incidentRoads[0], tangentDistance),
            getIncidentRoadJoinPoint(incidentRoads[1], tangentDistance),
        ),
    };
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
    const innerStart: RoadPoint = movePoint(start, firstDirection, -collar);
    const innerEnd: RoadPoint = movePoint(end, secondDirection, -collar);
    const handle: number = calculateDistance(innerStart, innerEnd) / 3;
    const firstControl: RoadPoint = movePoint(
        innerStart,
        firstDirection,
        -handle,
    );
    const secondControl: RoadPoint = movePoint(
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

function getIncidentRoadJoinPoint(
    incidentRoad: IncidentRoad,
    tangentDistance: number,
): RoadPoint {
    return getPointAtPathDistance(
        incidentRoad.pathPoints,
        tangentDistance + CURVE_JOIN_OVERLAP,
    );
}

function createStraightTransitionPath(
    nodePoint: RoadPoint,
    firstJoinPoint: RoadPoint,
    secondJoinPoint: RoadPoint,
): readonly RoadPoint[] {
    return [firstJoinPoint, nodePoint, secondJoinPoint];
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
    const centrePoint: RoadPoint = movePoint(
        nodePoint,
        bisector,
        centreDistance,
    );
    const firstTangentPoint: RoadPoint = movePoint(
        nodePoint,
        firstDirection,
        tangentDistance,
    );
    const secondTangentPoint: RoadPoint = movePoint(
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

function movePoint(
    point: RoadPoint,
    direction: RoadPoint,
    distance: number,
): RoadPoint {
    return {
        x: point.x + direction.x * distance,
        z: point.z + direction.z * distance,
    };
}

function normalizeAngle(angle: number): number {
    return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function calculateAngle(centrePoint: RoadPoint, point: RoadPoint): number {
    return Math.atan2(point.z - centrePoint.z, point.x - centrePoint.x);
}

function calculateUnitDirection(from: RoadPoint, to: RoadPoint): RoadPoint {
    const distance: number = calculateDistance(from, to);

    return {
        x: (to.x - from.x) / distance,
        z: (to.z - from.z) / distance,
    };
}

function calculateDistance(from: RoadPoint, to: RoadPoint): number {
    return Math.hypot(to.x - from.x, to.z - from.z);
}
