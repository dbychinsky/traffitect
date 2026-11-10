import {
    FOUR_LANE_ROAD_WIDTH,
    getRoadWidth,
    TWO_LANE_ROAD_WIDTH,
    type Road,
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
    readonly direction: RoadPoint;
    readonly length: number;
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
        (node) => createJunctionPolygon(network, node, nodeDegrees),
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

/** Finds the closest endpoint among separately stored curved roads. */
export function findNearestRoadEndpoint(
    roads: readonly Road[],
    pointerPoint: RoadPoint,
    maxDistance: number,
): RoadPoint | null {
    let nearestPoint: RoadPoint | null = null;
    let nearestDistance: number = maxDistance;

    for (const road of roads) {
        if (road.points.length === 0) {
            continue;
        }

        const endpoints: readonly RoadPoint[] = [
            road.points[0],
            road.points.at(-1)!,
        ];

        for (const endpoint of endpoints) {
            const distance: number = calculateDistance(endpoint, pointerPoint);

            if (distance <= nearestDistance) {
                nearestPoint = endpoint;
                nearestDistance = distance;
            }
        }
    }

    return nearestPoint;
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

    const segmentLength: number = calculateDistance(points[0], points[1]);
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
        segmentLength - startTrim,
    );

    return [
        {
            id: segment.id,
            profile: segment.profile,
            startPoint: movePointToward(points[0], points[1], startTrim),
            endPoint: movePointToward(points[1], points[0], endTrim),
            hasStartCap: startDegree <= 1,
            hasEndCap: endDegree <= 1,
            hasStartJunction: startDegree > 1,
            hasEndJunction: endDegree > 1,
            hasStartCurvedJunction,
            hasEndCurvedJunction,
        },
    ];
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
        appendSegmentBoundaryPoints(boundaryPoints, network, node, segment);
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
            segment.profile === 'four-lane',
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
                incidentRoads[0].direction,
                incidentRoads[1].direction,
                tangentDistance,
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
        ),
    };
}

function getIncidentRoads(
    network: RoadNetwork,
    node: RoadNode,
): readonly IncidentRoad[] {
    return network.segments.flatMap((segment) => {
        const oppositeNodeId: string | null = getOppositeNodeId(
            segment,
            node.id,
        );
        const oppositeNode: RoadNode | null =
            oppositeNodeId === null
                ? null
                : getRoadNode(network, oppositeNodeId);

        return oppositeNode === null
            ? []
            : [
                  {
                      direction: calculateUnitDirection(
                          node.point,
                          oppositeNode.point,
                      ),
                      length: calculateDistance(node.point, oppositeNode.point),
                      profile: segment.profile,
                  },
              ];
    });
}

function createStraightTransitionPath(
    nodePoint: RoadPoint,
    firstDirection: RoadPoint,
    secondDirection: RoadPoint,
    tangentDistance: number,
): readonly RoadPoint[] {
    return [
        movePoint(
            nodePoint,
            firstDirection,
            tangentDistance + CURVE_JOIN_OVERLAP,
        ),
        nodePoint,
        movePoint(
            nodePoint,
            secondDirection,
            tangentDistance + CURVE_JOIN_OVERLAP,
        ),
    ];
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

    return [
        movePoint(firstTangentPoint, firstDirection, CURVE_JOIN_OVERLAP),
        ...arcPoints,
        movePoint(secondTangentPoint, secondDirection, CURVE_JOIN_OVERLAP),
    ];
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
    network: RoadNetwork,
    node: RoadNode,
    segment: RoadSegment,
): void {
    const oppositeNodeId: string | null = getOppositeNodeId(segment, node.id);

    if (oppositeNodeId === null) {
        return;
    }

    const oppositeNode: RoadNode | null = getRoadNode(network, oppositeNodeId);

    if (oppositeNode === null) {
        return;
    }

    const direction: RoadPoint = calculateUnitDirection(
        node.point,
        oppositeNode.point,
    );
    const width: number = getRoadWidth(segment.profile);
    const trim: number = Math.min(
        width / 2,
        calculateDistance(node.point, oppositeNode.point) * 0.4,
    );
    const centrePoint: RoadPoint = movePointToward(
        node.point,
        oppositeNode.point,
        trim,
    );
    const normal: RoadPoint = { x: -direction.z, z: direction.x };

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

function movePointToward(
    point: RoadPoint,
    targetPoint: RoadPoint,
    distance: number,
): RoadPoint {
    const direction: RoadPoint = calculateUnitDirection(point, targetPoint);

    return {
        x: point.x + direction.x * distance,
        z: point.z + direction.z * distance,
    };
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
