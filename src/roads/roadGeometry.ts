import {
    FOUR_LANE_ROAD_WIDTH,
    getRoadWidth,
    isWideRoadProfile,
    TWO_LANE_ROAD_WIDTH,
    type RoadPoint,
    type RoadProfile,
} from './model';
import {
    getRoadNode,
    resolveRoadSegmentPoints,
    type RoadNetwork,
    type RoadNode,
    type RoadSegment,
} from './network';

export const ROAD_WIDTH: number = TWO_LANE_ROAD_WIDTH;
export { FOUR_LANE_ROAD_WIDTH, getRoadWidth, TWO_LANE_ROAD_WIDTH };

/** A visible road section trimmed to meet intersection geometry. */
export interface RoadRenderSection {
    readonly id: string;
    readonly profile: RoadProfile;
    readonly pathPoints: readonly RoadPoint[];
    readonly startPoint: RoadPoint;
    readonly endPoint: RoadPoint;
    readonly hasStartCap: boolean;
    readonly hasEndCap: boolean;
    readonly hasStartJunction: boolean;
    readonly hasEndJunction: boolean;
    readonly hasStartCurvedJunction: boolean;
    readonly hasEndCurvedJunction: boolean;
}

/** Paved polygon or curved path that joins roads at one network node. */
export interface RoadJunctionPolygon {
    readonly nodeId: string;
    readonly profile: RoadProfile;
    readonly points: readonly RoadPoint[];
    readonly pathPoints: readonly RoadPoint[] | null;
    readonly pathProfiles: readonly [RoadProfile, RoadProfile] | null;
}

/** Geometry-independent data used to render a connected road network. */
export interface RoadRenderLayout {
    readonly sections: readonly RoadRenderSection[];
    readonly junctions: readonly RoadJunctionPolygon[];
}

/** Construction data for the final point of a curved road. */
export interface RoadCurveGuide {
    readonly startPoint: RoadPoint;
    readonly controlPoint: RoadPoint;
    readonly targetPoint: RoadPoint;
    readonly angleDegrees: number;
}

const MAXIMUM_CORNER_RADIUS: number = 2;
const CURVE_SUBDIVISIONS: number = 8;
const COLLINEAR_DIRECTION_DOT_PRODUCT: number = 0.999;
const POINT_EQUALITY_EPSILON: number = 0.000001;
const CURVE_JOIN_OVERLAP: number = 0.12;
const ROAD_PROFILE_TRANSITION_DISTANCE: number = 3;

interface IncidentRoad {
    readonly isCurve: boolean;
    readonly direction: RoadPoint;
    readonly length: number;
    readonly pathPoints: readonly RoadPoint[];
    readonly profile: RoadProfile;
}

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
    const sections: readonly RoadRenderSection[] = network.segments.flatMap(
        (segment) => createRenderSection(network, segment, nodeDegrees),
    );
    const junctions: readonly RoadJunctionPolygon[] = network.nodes.flatMap(
        (node) => createJunctionPolygon(network, node, nodeDegrees, sections),
    );

    return { sections, junctions };
}

export function createRoundedRoadPath(
    points: readonly RoadPoint[],
): readonly RoadPoint[] {
    if (points.length < 3) {
        return points;
    }

    const roundedPoints: RoadPoint[] = [points[0]];

    for (
        let pointIndex: number = 1;
        pointIndex < points.length - 1;
        pointIndex += 1
    ) {
        appendRoundedCorner(
            roundedPoints,
            points[pointIndex - 1],
            points[pointIndex],
            points[pointIndex + 1],
        );
    }

    roundedPoints.push(points.at(-1)!);

    return roundedPoints;
}

/** Returns the length of a road path in scene metres. */
export function calculateRoadPathLength(points: readonly RoadPoint[]): number {
    let length: number = 0;

    for (let index: number = 0; index < points.length - 1; index += 1) {
        length += calculateDistance(points[index], points[index + 1]);
    }

    return length;
}

/** Computes a bounded strip offset, including sharp and degenerate corners. */
export function calculatePathOffsetPoint(
    points: readonly RoadPoint[],
    pointIndex: number,
    offset: number,
): RoadPoint {
    const point: RoadPoint = points[pointIndex];
    const previous: RoadPoint = points[Math.max(0, pointIndex - 1)];
    const next: RoadPoint = points[Math.min(points.length - 1, pointIndex + 1)];
    const incoming: RoadPoint = subtractPoints(point, previous);
    const outgoing: RoadPoint = subtractPoints(next, point);
    const incomingLength: number = Math.hypot(incoming.x, incoming.z);
    const outgoingLength: number = Math.hypot(outgoing.x, outgoing.z);
    if (
        incomingLength <= POINT_EQUALITY_EPSILON &&
        outgoingLength <= POINT_EQUALITY_EPSILON
    ) {
        return point;
    }
    const first: RoadPoint =
        incomingLength <= POINT_EQUALITY_EPSILON
            ? normalizePoint(outgoing)
            : normalizePoint(incoming);
    const second: RoadPoint =
        outgoingLength <= POINT_EQUALITY_EPSILON
            ? first
            : normalizePoint(outgoing);
    const sum: RoadPoint = { x: -first.z - second.z, z: first.x + second.x };
    if (Math.hypot(sum.x, sum.z) <= POINT_EQUALITY_EPSILON) {
        return offsetPoint(point, { x: -first.z, z: first.x }, offset);
    }
    const normal: RoadPoint = normalizePoint(sum);
    const projection: number = normal.x * -first.z + normal.z * first.x;
    const miterLimit: number = 2;
    return offsetPoint(
        point,
        normal,
        offset * Math.min(miterLimit, 1 / projection),
    );
}

/** Checks whether a vehicle footprint stays within the rendered pavement. */
export function isVehiclePathWithinPavement(
    layout: RoadRenderLayout,
    pathPoints: readonly RoadPoint[],
    vehicleLength: number,
    vehicleWidth: number,
): boolean {
    if (pathPoints.length < 2 || vehicleLength <= 0 || vehicleWidth <= 0) {
        return false;
    }

    const sampledPath: readonly RoadPoint[] = samplePath(pathPoints);

    return sampledPath.every((point: RoadPoint, index: number) => {
        const tangent: RoadPoint | null = getPathTangent(sampledPath, index);

        return (
            tangent !== null &&
            areVehicleCornersOnPavement(
                layout,
                point,
                tangent,
                vehicleLength,
                vehicleWidth,
            )
        );
    });
}

/** Triangulates a simple road-surface contour without adding a centre vertex. */
export function triangulateRoadPolygon(
    points: readonly RoadPoint[],
): readonly number[] {
    const vertexIndices: number[] = points.map((_, index) => index);
    const indices: number[] = [];
    const winding: number = Math.sign(calculatePolygonSignedArea(points));

    while (vertexIndices.length > 3) {
        const earIndex: number = findEarIndex(points, vertexIndices, winding);

        if (earIndex === -1) {
            return [];
        }

        appendEarTriangle(indices, vertexIndices, earIndex);
        vertexIndices.splice(earIndex, 1);
    }

    if (vertexIndices.length === 3) {
        indices.push(vertexIndices[0], vertexIndices[1], vertexIndices[2]);
    }

    return indices;
}

/** Creates a smooth quadratic path through a curved-road control point. */
export function createCurvedRoadPath(
    points: readonly RoadPoint[],
): readonly RoadPoint[] {
    if (points.length !== 3) {
        return createRoundedRoadPath(points);
    }

    const CURVE_PATH_SUBDIVISIONS: number = 16;
    const [startPoint, controlPoint, endPoint] = points;

    return Array.from({ length: CURVE_PATH_SUBDIVISIONS + 1 }, (_, index) => {
        const progress: number = index / CURVE_PATH_SUBDIVISIONS;
        const inverseProgress: number = 1 - progress;

        return {
            x:
                inverseProgress ** 2 * startPoint.x +
                2 * inverseProgress * progress * controlPoint.x +
                progress ** 2 * endPoint.x,
            z:
                inverseProgress ** 2 * startPoint.z +
                2 * inverseProgress * progress * controlPoint.z +
                progress ** 2 * endPoint.z,
        };
    });
}

/** Calculates the guide trajectory and turn angle for a curved road endpoint. */
export function createRoadCurveGuide(
    points: readonly RoadPoint[],
    targetPoint: RoadPoint,
): RoadCurveGuide | null {
    if (points.length !== 2) {
        return null;
    }

    const [startPoint, controlPoint] = points;

    if (
        calculateDistance(startPoint, controlPoint) <= POINT_EQUALITY_EPSILON ||
        calculateDistance(controlPoint, targetPoint) <= POINT_EQUALITY_EPSILON
    ) {
        return null;
    }

    const incomingDirection: RoadPoint = calculateUnitDirection(
        startPoint,
        controlPoint,
    );
    const outgoingDirection: RoadPoint = calculateUnitDirection(
        controlPoint,
        targetPoint,
    );
    const angle: number = Math.acos(
        Math.max(
            -1,
            Math.min(
                1,
                incomingDirection.x * outgoingDirection.x +
                    incomingDirection.z * outgoingDirection.z,
            ),
        ),
    );

    return {
        startPoint,
        controlPoint,
        targetPoint,
        angleDegrees: Math.round((angle * 180) / Math.PI),
    };
}

function calculateNodeDegrees(
    network: RoadNetwork,
): ReadonlyMap<string, number> {
    const nodeDegrees: Map<string, number> = new Map();

    for (const segment of network.segments) {
        nodeDegrees.set(
            segment.startNodeId,
            (nodeDegrees.get(segment.startNodeId) ?? 0) + 1,
        );
        nodeDegrees.set(
            segment.endNodeId,
            (nodeDegrees.get(segment.endNodeId) ?? 0) + 1,
        );
    }

    return nodeDegrees;
}

function findEarIndex(
    points: readonly RoadPoint[],
    vertexIndices: readonly number[],
    winding: number,
): number {
    for (
        let vertexIndex: number = 0;
        vertexIndex < vertexIndices.length;
        vertexIndex += 1
    ) {
        if (isEar(points, vertexIndices, vertexIndex, winding)) {
            return vertexIndex;
        }
    }

    return -1;
}

function isEar(
    points: readonly RoadPoint[],
    vertexIndices: readonly number[],
    vertexIndex: number,
    winding: number,
): boolean {
    const triangleVertexIndices: readonly [number, number, number] =
        getEarTriangleVertexIndices(vertexIndices, vertexIndex);
    const trianglePoints: readonly [RoadPoint, RoadPoint, RoadPoint] = [
        points[triangleVertexIndices[0]],
        points[triangleVertexIndices[1]],
        points[triangleVertexIndices[2]],
    ];

    return (
        isConvexTriangle(trianglePoints, winding) &&
        !containsOtherPolygonVertex(
            points,
            vertexIndices,
            triangleVertexIndices,
        )
    );
}

function getEarTriangleVertexIndices(
    vertexIndices: readonly number[],
    vertexIndex: number,
): readonly [number, number, number] {
    const previousIndex: number =
        vertexIndices[
            (vertexIndex - 1 + vertexIndices.length) % vertexIndices.length
        ];
    const currentIndex: number = vertexIndices[vertexIndex];
    const nextIndex: number =
        vertexIndices[(vertexIndex + 1) % vertexIndices.length];

    return [previousIndex, currentIndex, nextIndex];
}

function isConvexTriangle(
    points: readonly [RoadPoint, RoadPoint, RoadPoint],
    winding: number,
): boolean {
    const firstEdge: RoadPoint = subtractPoints(points[1], points[0]);
    const secondEdge: RoadPoint = subtractPoints(points[2], points[1]);

    return (
        crossProduct(firstEdge, secondEdge) * winding > POINT_EQUALITY_EPSILON
    );
}

function containsOtherPolygonVertex(
    points: readonly RoadPoint[],
    vertexIndices: readonly number[],
    triangleVertexIndices: readonly [number, number, number],
): boolean {
    return vertexIndices.some(
        (vertexIndex) =>
            !triangleVertexIndices.includes(vertexIndex) &&
            isPointInsideTriangle(
                points[vertexIndex],
                points[triangleVertexIndices[0]],
                points[triangleVertexIndices[1]],
                points[triangleVertexIndices[2]],
            ),
    );
}

function isPointInsideTriangle(
    point: RoadPoint,
    firstVertex: RoadPoint,
    secondVertex: RoadPoint,
    thirdVertex: RoadPoint,
): boolean {
    const firstSide: number = crossProduct(
        subtractPoints(secondVertex, firstVertex),
        subtractPoints(point, firstVertex),
    );
    const secondSide: number = crossProduct(
        subtractPoints(thirdVertex, secondVertex),
        subtractPoints(point, secondVertex),
    );
    const thirdSide: number = crossProduct(
        subtractPoints(firstVertex, thirdVertex),
        subtractPoints(point, thirdVertex),
    );

    return (
        (firstSide >= -POINT_EQUALITY_EPSILON &&
            secondSide >= -POINT_EQUALITY_EPSILON &&
            thirdSide >= -POINT_EQUALITY_EPSILON) ||
        (firstSide <= POINT_EQUALITY_EPSILON &&
            secondSide <= POINT_EQUALITY_EPSILON &&
            thirdSide <= POINT_EQUALITY_EPSILON)
    );
}

function appendEarTriangle(
    indices: number[],
    vertexIndices: readonly number[],
    vertexIndex: number,
): void {
    indices.push(...getEarTriangleVertexIndices(vertexIndices, vertexIndex));
}

function calculatePolygonSignedArea(points: readonly RoadPoint[]): number {
    return points.reduce((area: number, point: RoadPoint, index: number) => {
        const nextPoint: RoadPoint = points[(index + 1) % points.length];

        return area + point.x * nextPoint.z - nextPoint.x * point.z;
    }, 0);
}

function subtractPoints(minuend: RoadPoint, subtrahend: RoadPoint): RoadPoint {
    return {
        x: minuend.x - subtrahend.x,
        z: minuend.z - subtrahend.z,
    };
}

function crossProduct(first: RoadPoint, second: RoadPoint): number {
    return first.x * second.z - first.z * second.x;
}

function createRenderSection(
    network: RoadNetwork,
    segment: RoadSegment,
    nodeDegrees: ReadonlyMap<string, number>,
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
        width,
        segmentLength,
    );
    const endTrim: number = calculateJunctionTrim(
        network,
        segment.endNodeId,
        endDegree,
        width,
        segmentLength,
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

function trimRoadPath(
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
    width: number,
    availableLength: number,
): number {
    if (nodeDegree <= 1) {
        return 0;
    }

    if (nodeDegree > 2) {
        return Math.min(width / 2, availableLength * 0.4);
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
    sections: readonly RoadRenderSection[],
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
                      pathPoints: join.pathPoints,
                      pathProfiles: join.pathProfiles,
                  },
              ];
    }

    const boundaryPoints: RoadPoint[] = [];

    for (const segment of network.segments) {
        if (getOppositeNodeId(segment, node.id) === null) {
            continue;
        }

        const section: RoadRenderSection | undefined = sections.find(
            (item) => item.id === segment.id,
        );
        if (section !== undefined) {
            appendSegmentBoundaryPoints(boundaryPoints, node, segment, section);
        }
    }

    const points: readonly RoadPoint[] = createJunctionContour(boundaryPoints);

    return points.length >= 3
        ? [
              {
                  nodeId: node.id,
                  profile: resolveJunctionProfile(network, node.id),
                  points,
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
    const incidentRoads: readonly IncidentRoad[] = getIncidentRoads(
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
    const hasProfileTransition: boolean =
        incidentRoads[0].profile !== incidentRoads[1].profile;
    const pathProfiles: readonly [RoadProfile, RoadProfile] = [
        incidentRoads[0].profile,
        incidentRoads[1].profile,
    ];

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

function getIncidentRoads(
    network: RoadNetwork,
    node: RoadNode,
): readonly IncidentRoad[] {
    return network.segments.flatMap((segment) => {
        const incidentRoad: IncidentRoad | null = createIncidentRoad(
            network,
            node,
            segment,
        );

        return incidentRoad === null ? [] : [incidentRoad];
    });
}

function createIncidentRoad(
    network: RoadNetwork,
    node: RoadNode,
    segment: RoadSegment,
): IncidentRoad | null {
    if (getOppositeNodeId(segment, node.id) === null) {
        return null;
    }

    const segmentPoints: readonly [RoadPoint, RoadPoint] | null =
        resolveRoadSegmentPoints(network, segment);

    if (segmentPoints === null) {
        return null;
    }

    const segmentPathPoints: readonly RoadPoint[] = createSegmentPath(
        segmentPoints,
        segment,
    );
    const startsAtNode: boolean = segment.startNodeId === node.id;
    const pathPoints: readonly RoadPoint[] = startsAtNode
        ? segmentPathPoints
        : [...segmentPathPoints].reverse();
    const direction: RoadPoint = calculateUnitDirection(
        pathPoints[0],
        segment.controlPoint !== undefined &&
            calculateDistance(pathPoints[0], segment.controlPoint) >
                POINT_EQUALITY_EPSILON
            ? segment.controlPoint
            : pathPoints[1],
    );

    return {
        isCurve: segment.controlPoint !== undefined,
        direction,
        length: calculateRoadPathLength(pathPoints),
        pathPoints,
        profile: segment.profile,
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

function normalizePoint(point: RoadPoint): RoadPoint {
    const length: number = Math.hypot(point.x, point.z);

    return { x: point.x / length, z: point.z / length };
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

function appendSegmentBoundaryPoints(
    boundaryPoints: RoadPoint[],
    node: RoadNode,
    segment: RoadSegment,
    section: RoadRenderSection,
): void {
    if (getOppositeNodeId(segment, node.id) === null) {
        return;
    }
    const path: readonly RoadPoint[] = section.pathPoints;
    const isStart: boolean = segment.startNodeId === node.id;
    const centrePoint: RoadPoint = isStart ? path[0] : path.at(-1)!;
    const neighbor: RoadPoint = isStart ? path[1] : path.at(-2)!;
    const direction: RoadPoint = calculateUnitDirection(centrePoint, neighbor);
    const width: number = getRoadWidth(segment.profile);
    const normal: RoadPoint = {
        x: -direction.z,
        z: direction.x,
    };

    boundaryPoints.push(
        offsetPoint(centrePoint, normal, width / 2),
        offsetPoint(centrePoint, normal, -width / 2),
    );
}

function getOppositeNodeId(
    segment: RoadSegment,
    nodeId: string,
): string | null {
    if (segment.startNodeId === nodeId) {
        return segment.endNodeId;
    }

    return segment.endNodeId === nodeId ? segment.startNodeId : null;
}

function createJunctionContour(
    boundaryPoints: readonly RoadPoint[],
): readonly RoadPoint[] {
    const sortedPoints: readonly RoadPoint[] =
        sortAndDeduplicatePoints(boundaryPoints);

    if (sortedPoints.length < 3) {
        return sortedPoints;
    }

    const lowerHull: RoadPoint[] = createConvexHullHalf(sortedPoints);
    const upperHull: RoadPoint[] = createConvexHullHalf(
        [...sortedPoints].reverse(),
    );

    return [...lowerHull.slice(0, -1), ...upperHull.slice(0, -1)];
}

function sortAndDeduplicatePoints(
    points: readonly RoadPoint[],
): readonly RoadPoint[] {
    const sortedPoints: readonly RoadPoint[] = [...points].sort(
        (firstPoint, secondPoint) =>
            firstPoint.x === secondPoint.x
                ? firstPoint.z - secondPoint.z
                : firstPoint.x - secondPoint.x,
    );

    return sortedPoints.filter(
        (point, index) =>
            index === 0 || !arePointsEqual(point, sortedPoints[index - 1]),
    );
}

function createConvexHullHalf(points: readonly RoadPoint[]): RoadPoint[] {
    const hull: RoadPoint[] = [];

    for (const point of points) {
        while (
            hull.length >= 2 &&
            calculateHullTurn(hull.at(-2)!, hull.at(-1)!, point) <=
                POINT_EQUALITY_EPSILON
        ) {
            hull.pop();
        }

        hull.push(point);
    }

    return hull;
}

function calculateHullTurn(
    startPoint: RoadPoint,
    middlePoint: RoadPoint,
    endPoint: RoadPoint,
): number {
    return crossProduct(
        subtractPoints(middlePoint, startPoint),
        subtractPoints(endPoint, middlePoint),
    );
}

function calculateAngle(centrePoint: RoadPoint, point: RoadPoint): number {
    return Math.atan2(point.z - centrePoint.z, point.x - centrePoint.x);
}

function offsetPoint(
    point: RoadPoint,
    direction: RoadPoint,
    distance: number,
): RoadPoint {
    return {
        x: point.x + direction.x * distance,
        z: point.z + direction.z * distance,
    };
}

function arePointsEqual(
    firstPoint: RoadPoint,
    secondPoint: RoadPoint,
): boolean {
    return (
        Math.abs(firstPoint.x - secondPoint.x) <= POINT_EQUALITY_EPSILON &&
        Math.abs(firstPoint.z - secondPoint.z) <= POINT_EQUALITY_EPSILON
    );
}

function appendRoundedCorner(
    roundedPoints: RoadPoint[],
    previousPoint: RoadPoint,
    cornerPoint: RoadPoint,
    nextPoint: RoadPoint,
): void {
    const incomingDirection: RoadPoint = calculateUnitDirection(
        previousPoint,
        cornerPoint,
    );
    const outgoingDirection: RoadPoint = calculateUnitDirection(
        cornerPoint,
        nextPoint,
    );

    if (isCollinear(incomingDirection, outgoingDirection)) {
        roundedPoints.push(cornerPoint);
        return;
    }

    const incomingLength: number = calculateDistance(
        previousPoint,
        cornerPoint,
    );
    const outgoingLength: number = calculateDistance(cornerPoint, nextPoint);
    const cornerRadius: number = Math.min(
        MAXIMUM_CORNER_RADIUS,
        incomingLength / 2,
        outgoingLength / 2,
    );
    const curveStart: RoadPoint = {
        x: cornerPoint.x - incomingDirection.x * cornerRadius,
        z: cornerPoint.z - incomingDirection.z * cornerRadius,
    };
    const curveEnd: RoadPoint = {
        x: cornerPoint.x + outgoingDirection.x * cornerRadius,
        z: cornerPoint.z + outgoingDirection.z * cornerRadius,
    };

    roundedPoints.push(curveStart);

    for (
        let subdivision: number = 1;
        subdivision <= CURVE_SUBDIVISIONS;
        subdivision += 1
    ) {
        const progress: number = subdivision / CURVE_SUBDIVISIONS;
        roundedPoints.push(
            calculateQuadraticPoint(
                curveStart,
                cornerPoint,
                curveEnd,
                progress,
            ),
        );
    }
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

const VEHICLE_PATH_SAMPLE_DISTANCE: number = 0.1;

function samplePath(points: readonly RoadPoint[]): readonly RoadPoint[] {
    const sampledPoints: RoadPoint[] = [];

    for (let index: number = 1; index < points.length; index += 1) {
        const startPoint: RoadPoint = points[index - 1];
        const endPoint: RoadPoint = points[index];
        const segmentLength: number = calculateDistance(startPoint, endPoint);
        const sampleCount: number = Math.max(
            1,
            Math.ceil(segmentLength / VEHICLE_PATH_SAMPLE_DISTANCE),
        );

        for (
            let sampleIndex: number = 0;
            sampleIndex < sampleCount;
            sampleIndex += 1
        ) {
            const progress: number = sampleIndex / sampleCount;
            sampledPoints.push({
                x: startPoint.x + (endPoint.x - startPoint.x) * progress,
                z: startPoint.z + (endPoint.z - startPoint.z) * progress,
            });
        }
    }

    sampledPoints.push(points.at(-1)!);
    return sampledPoints;
}

function getPathTangent(
    points: readonly RoadPoint[],
    pointIndex: number,
): RoadPoint | null {
    const previousPoint: RoadPoint = points[Math.max(0, pointIndex - 1)];
    const nextPoint: RoadPoint =
        points[Math.min(points.length - 1, pointIndex + 1)];
    const length: number = calculateDistance(previousPoint, nextPoint);

    return length <= POINT_EQUALITY_EPSILON
        ? null
        : {
              x: (nextPoint.x - previousPoint.x) / length,
              z: (nextPoint.z - previousPoint.z) / length,
          };
}

function areVehicleCornersOnPavement(
    layout: RoadRenderLayout,
    centre: RoadPoint,
    tangent: RoadPoint,
    vehicleLength: number,
    vehicleWidth: number,
): boolean {
    const normal: RoadPoint = { x: -tangent.z, z: tangent.x };
    const halfLength: number = vehicleLength / 2;
    const halfWidth: number = vehicleWidth / 2;

    return [-halfLength, halfLength].every((longitudinalOffset: number) =>
        [-halfWidth, halfWidth].every((lateralOffset: number) =>
            isPointOnRenderedPavement(layout, {
                x:
                    centre.x +
                    tangent.x * longitudinalOffset +
                    normal.x * lateralOffset,
                z:
                    centre.z +
                    tangent.z * longitudinalOffset +
                    normal.z * lateralOffset,
            }),
        ),
    );
}

function isPointOnRenderedPavement(
    layout: RoadRenderLayout,
    point: RoadPoint,
): boolean {
    return (
        layout.sections.some((section) =>
            isPointOnRoadStrip(
                point,
                section.pathPoints,
                getRoadWidth(section.profile),
                getRoadWidth(section.profile),
            ),
        ) ||
        layout.junctions.some((junction) =>
            junction.pathPoints === null
                ? isPointInsidePolygon(point, junction.points)
                : junction.pathProfiles === null
                  ? false
                  : isPointOnRoadStrip(
                        point,
                        junction.pathPoints,
                        getRoadWidth(junction.pathProfiles[0]),
                        getRoadWidth(junction.pathProfiles[1]),
                    ),
        )
    );
}

function isPointOnRoadStrip(
    point: RoadPoint,
    pathPoints: readonly RoadPoint[],
    startWidth: number,
    endWidth: number,
): boolean {
    const progresses: readonly number[] = calculatePathProgresses(pathPoints);

    for (let index: number = 1; index < pathPoints.length; index += 1) {
        const startHalfWidth: number =
            interpolateRoadWidth(startWidth, endWidth, progresses[index - 1]) /
            2;
        const endHalfWidth: number =
            interpolateRoadWidth(startWidth, endWidth, progresses[index]) / 2;
        const startLeft: RoadPoint = calculatePathOffsetPoint(
            pathPoints,
            index - 1,
            startHalfWidth,
        );
        const startRight: RoadPoint = calculatePathOffsetPoint(
            pathPoints,
            index - 1,
            -startHalfWidth,
        );
        const endLeft: RoadPoint = calculatePathOffsetPoint(
            pathPoints,
            index,
            endHalfWidth,
        );
        const endRight: RoadPoint = calculatePathOffsetPoint(
            pathPoints,
            index,
            -endHalfWidth,
        );

        if (
            isPointInsideTriangle(point, startLeft, startRight, endLeft) ||
            isPointInsideTriangle(point, startRight, endRight, endLeft)
        ) {
            return true;
        }
    }

    return false;
}

function calculatePathProgresses(
    points: readonly RoadPoint[],
): readonly number[] {
    const distances: number[] = [0];

    for (let index: number = 1; index < points.length; index += 1) {
        distances.push(
            distances[index - 1] +
                calculateDistance(points[index - 1], points[index]),
        );
    }

    const pathLength: number = distances.at(-1) ?? 0;

    return pathLength <= POINT_EQUALITY_EPSILON
        ? distances.map(() => 0)
        : distances.map((distance: number) => distance / pathLength);
}

function interpolateRoadWidth(
    startWidth: number,
    endWidth: number,
    progress: number,
): number {
    const smoothedProgress: number = progress * progress * (3 - 2 * progress);

    return startWidth + (endWidth - startWidth) * smoothedProgress;
}

function isPointInsidePolygon(
    point: RoadPoint,
    polygon: readonly RoadPoint[],
): boolean {
    const indices: readonly number[] = triangulateRoadPolygon(polygon);

    for (let index: number = 0; index < indices.length; index += 3) {
        if (
            isPointInsideTriangle(
                point,
                polygon[indices[index]],
                polygon[indices[index + 1]],
                polygon[indices[index + 2]],
            )
        ) {
            return true;
        }
    }

    return false;
}

function isCollinear(
    firstDirection: RoadPoint,
    secondDirection: RoadPoint,
): boolean {
    const dotProduct: number =
        firstDirection.x * secondDirection.x +
        firstDirection.z * secondDirection.z;

    return Math.abs(dotProduct) >= COLLINEAR_DIRECTION_DOT_PRODUCT;
}

function calculateQuadraticPoint(
    startPoint: RoadPoint,
    controlPoint: RoadPoint,
    endPoint: RoadPoint,
    progress: number,
): RoadPoint {
    const inverseProgress: number = 1 - progress;

    return {
        x:
            inverseProgress * inverseProgress * startPoint.x +
            2 * inverseProgress * progress * controlPoint.x +
            progress * progress * endPoint.x,
        z:
            inverseProgress * inverseProgress * startPoint.z +
            2 * inverseProgress * progress * controlPoint.z +
            progress * progress * endPoint.z,
    };
}
