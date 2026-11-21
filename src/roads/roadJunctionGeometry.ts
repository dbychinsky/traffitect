import { getRoadWidth, type RoadPoint, type RoadProfile } from '#/roads/model';
import {
    resolveRoadSegmentPoints,
    type RoadNetwork,
    type RoadNode,
    type RoadSegment,
} from '#/roads/network';
import { createCurvedRoadPath } from '#/roads/roadCurveGeometry';
import {
    calculatePolygonSignedArea,
    crossProduct,
    offsetPoint,
    subtractPoints,
    triangulateRoadPolygon,
} from '#/roads/roadGeometryPrimitives';

const POINT_EQUALITY_EPSILON: number = 0.000001;
const MINIMUM_JUNCTION_TRIM: number = 0.001;
const LINE_INTERSECTION_EPSILON: number = 0.0001;

export interface IncidentRoad {
    readonly segmentId: string;
    readonly isCurve: boolean;
    readonly direction: RoadPoint;
    readonly length: number;
    readonly pathPoints: readonly RoadPoint[];
    readonly profile: RoadProfile;
}

export interface MultiRoadJunction {
    readonly points: readonly RoadPoint[];
    readonly trimsBySegmentId: ReadonlyMap<string, number>;
}

interface RoadEdgeIntersection {
    readonly firstDistance: number;
    readonly secondDistance: number;
}

export function calculateNodeDegrees(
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

export function createMultiRoadJunctions(
    network: RoadNetwork,
    nodeDegrees: ReadonlyMap<string, number>,
): ReadonlyMap<string, MultiRoadJunction> {
    const junctions: Map<string, MultiRoadJunction> = new Map();

    for (const node of network.nodes) {
        if ((nodeDegrees.get(node.id) ?? 0) <= 2) {
            continue;
        }

        const junction: MultiRoadJunction | null = createMultiRoadJunction(
            network,
            node,
        );
        if (junction !== null) {
            junctions.set(node.id, junction);
        }
    }

    return junctions;
}

function createMultiRoadJunction(
    network: RoadNetwork,
    node: RoadNode,
): MultiRoadJunction | null {
    const roads: readonly IncidentRoad[] = [
        ...getIncidentRoads(network, node),
    ].sort(compareIncidentRoadAngles);
    const trimsBySegmentId: Map<string, number> = createJunctionTrims(roads);
    const boundaryPoints: readonly RoadPoint[] = roads.flatMap((road) =>
        createRoadBoundaryEndpoints(road, trimsBySegmentId),
    );
    const contour: readonly RoadPoint[] = createValidJunctionContour(
        node.point,
        boundaryPoints,
    );

    return contour.length < 3
        ? null
        : {
              points: contour,
              trimsBySegmentId,
          };
}

function compareIncidentRoadAngles(
    first: IncidentRoad,
    second: IncidentRoad,
): number {
    return (
        calculateAngle({ x: 0, z: 0 }, first.direction) -
        calculateAngle({ x: 0, z: 0 }, second.direction)
    );
}

function createJunctionTrims(
    roads: readonly IncidentRoad[],
): Map<string, number> {
    const trimsBySegmentId: Map<string, number> = new Map(
        roads.map((road) => [
            road.segmentId,
            calculateMinimumJunctionTrim(
                getRoadWidth(road.profile),
                road.length,
            ),
        ]),
    );

    for (let index: number = 0; index < roads.length; index += 1) {
        const firstRoad: IncidentRoad = roads[index];
        const secondRoad: IncidentRoad = roads[(index + 1) % roads.length];
        const intersection: RoadEdgeIntersection | null =
            calculateAdjacentRoadEdgeIntersection(firstRoad, secondRoad);

        if (intersection !== null) {
            updateJunctionTrim(
                trimsBySegmentId,
                firstRoad,
                intersection.firstDistance,
            );
            updateJunctionTrim(
                trimsBySegmentId,
                secondRoad,
                intersection.secondDistance,
            );
        }
    }

    return trimsBySegmentId;
}

export function calculateMinimumJunctionTrim(
    width: number,
    availableLength: number,
): number {
    return Math.min(
        Math.max(MINIMUM_JUNCTION_TRIM, width / 2),
        availableLength * 0.4,
    );
}

function calculateAdjacentRoadEdgeIntersection(
    firstRoad: IncidentRoad,
    secondRoad: IncidentRoad,
): RoadEdgeIntersection | null {
    const firstNormal: RoadPoint = createLeftNormal(firstRoad.direction);
    const secondNormal: RoadPoint = createLeftNormal(secondRoad.direction);
    const firstEdge: RoadPoint = offsetPoint(
        firstRoad.pathPoints[0],
        firstNormal,
        getRoadWidth(firstRoad.profile) / 2,
    );
    const secondEdge: RoadPoint = offsetPoint(
        secondRoad.pathPoints[0],
        secondNormal,
        -getRoadWidth(secondRoad.profile) / 2,
    );

    return calculateForwardLineIntersection(
        firstEdge,
        firstRoad.direction,
        secondEdge,
        secondRoad.direction,
    );
}

function calculateForwardLineIntersection(
    firstPoint: RoadPoint,
    firstDirection: RoadPoint,
    secondPoint: RoadPoint,
    secondDirection: RoadPoint,
): RoadEdgeIntersection | null {
    const denominator: number = crossProduct(firstDirection, secondDirection);

    if (Math.abs(denominator) <= LINE_INTERSECTION_EPSILON) {
        return null;
    }

    const offset: RoadPoint = subtractPoints(secondPoint, firstPoint);
    const firstDistance: number =
        crossProduct(offset, secondDirection) / denominator;
    const secondDistance: number =
        crossProduct(offset, firstDirection) / denominator;

    return firstDistance >= -POINT_EQUALITY_EPSILON &&
        secondDistance >= -POINT_EQUALITY_EPSILON
        ? {
              firstDistance: Math.max(0, firstDistance),
              secondDistance: Math.max(0, secondDistance),
          }
        : null;
}

function updateJunctionTrim(
    trimsBySegmentId: Map<string, number>,
    road: IncidentRoad,
    requestedTrim: number,
): void {
    const maximumTrim: number = road.length * 0.4;
    const currentTrim: number =
        trimsBySegmentId.get(road.segmentId) ?? maximumTrim;
    const boundedTrim: number = Math.min(maximumTrim, requestedTrim);

    trimsBySegmentId.set(road.segmentId, Math.max(currentTrim, boundedTrim));
}

function createRoadBoundaryEndpoints(
    road: IncidentRoad,
    trimsBySegmentId: ReadonlyMap<string, number>,
): readonly [RoadPoint, RoadPoint] {
    const trim: number = trimsBySegmentId.get(road.segmentId) ?? 0;
    const centrePoint: RoadPoint = getPointAtPathDistance(
        road.pathPoints,
        trim,
    );
    const direction: RoadPoint = getPathDirectionAtDistance(
        road.pathPoints,
        trim,
    );
    const normal: RoadPoint = createLeftNormal(direction);
    const halfWidth: number = getRoadWidth(road.profile) / 2;

    return [
        offsetPoint(centrePoint, normal, -halfWidth),
        offsetPoint(centrePoint, normal, halfWidth),
    ];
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

function getPathDirectionAtDistance(
    points: readonly RoadPoint[],
    targetDistance: number,
): RoadPoint {
    let travelledDistance: number = 0;

    for (let index: number = 0; index < points.length - 1; index += 1) {
        const startPoint: RoadPoint = points[index];
        const endPoint: RoadPoint = points[index + 1];
        const segmentLength: number = calculateDistance(startPoint, endPoint);

        if (targetDistance <= travelledDistance + segmentLength) {
            return calculateUnitDirection(startPoint, endPoint);
        }

        travelledDistance += segmentLength;
    }

    return calculateUnitDirection(points.at(-2)!, points.at(-1)!);
}

function createLeftNormal(direction: RoadPoint): RoadPoint {
    return { x: -direction.z, z: direction.x };
}

function createValidJunctionContour(
    nodePoint: RoadPoint,
    boundaryPoints: readonly RoadPoint[],
): readonly RoadPoint[] {
    const convexFallback: readonly RoadPoint[] =
        createConvexFallbackContour(boundaryPoints);

    if (isValidJunctionContour(convexFallback)) {
        return convexFallback;
    }

    const orderedPoints: readonly RoadPoint[] =
        deduplicateAdjacentPoints(boundaryPoints);

    if (isValidJunctionContour(orderedPoints)) {
        return orderedPoints;
    }

    const fallbackPoints: readonly RoadPoint[] = sortPointsAroundNode(
        nodePoint,
        boundaryPoints,
    );

    if (isValidJunctionContour(fallbackPoints)) {
        return fallbackPoints;
    }

    return [];
}

function deduplicateAdjacentPoints(
    points: readonly RoadPoint[],
): readonly RoadPoint[] {
    const deduplicatedPoints: RoadPoint[] = [];

    for (const point of points) {
        if (
            deduplicatedPoints.length === 0 ||
            !isSamePoint(point, deduplicatedPoints.at(-1)!)
        ) {
            deduplicatedPoints.push(point);
        }
    }

    if (
        deduplicatedPoints.length > 1 &&
        isSamePoint(deduplicatedPoints[0], deduplicatedPoints.at(-1)!)
    ) {
        deduplicatedPoints.pop();
    }

    return deduplicatedPoints;
}

function sortPointsAroundNode(
    nodePoint: RoadPoint,
    points: readonly RoadPoint[],
): readonly RoadPoint[] {
    const sortedPoints: readonly RoadPoint[] = [...points].sort(
        (firstPoint, secondPoint) =>
            calculateAngle(nodePoint, firstPoint) -
            calculateAngle(nodePoint, secondPoint),
    );

    return deduplicateAdjacentPoints(sortedPoints);
}

function createConvexFallbackContour(
    boundaryPoints: readonly RoadPoint[],
): readonly RoadPoint[] {
    const sortedPoints: readonly RoadPoint[] = [...boundaryPoints]
        .sort((firstPoint, secondPoint) =>
            firstPoint.x === secondPoint.x
                ? firstPoint.z - secondPoint.z
                : firstPoint.x - secondPoint.x,
        )
        .filter(
            (point, index, points) =>
                index === 0 || !isSamePoint(point, points[index - 1]),
        );

    if (sortedPoints.length < 3) {
        return sortedPoints;
    }

    const lowerHull: RoadPoint[] = createConvexHullHalf(sortedPoints);
    const upperHull: RoadPoint[] = createConvexHullHalf(
        [...sortedPoints].reverse(),
    );

    return [...lowerHull.slice(0, -1), ...upperHull.slice(0, -1)];
}

function createConvexHullHalf(points: readonly RoadPoint[]): RoadPoint[] {
    const hull: RoadPoint[] = [];

    for (const point of points) {
        while (
            hull.length >= 2 &&
            crossProduct(
                subtractPoints(hull.at(-1)!, hull.at(-2)!),
                subtractPoints(point, hull.at(-1)!),
            ) <= POINT_EQUALITY_EPSILON
        ) {
            hull.pop();
        }

        hull.push(point);
    }

    return hull;
}

function isValidJunctionContour(points: readonly RoadPoint[]): boolean {
    if (
        points.length < 3 ||
        Math.abs(calculatePolygonSignedArea(points)) <= POINT_EQUALITY_EPSILON
    ) {
        return false;
    }

    return (
        !hasContourSelfIntersection(points) &&
        hasOnlyNonDegenerateTriangles(points)
    );
}

function hasContourSelfIntersection(points: readonly RoadPoint[]): boolean {
    for (
        let firstIndex: number = 0;
        firstIndex < points.length;
        firstIndex += 1
    ) {
        const firstNextIndex: number = (firstIndex + 1) % points.length;

        for (
            let secondIndex: number = firstIndex + 1;
            secondIndex < points.length;
            secondIndex += 1
        ) {
            const secondNextIndex: number = (secondIndex + 1) % points.length;

            if (
                firstIndex === secondIndex ||
                firstNextIndex === secondIndex ||
                secondNextIndex === firstIndex
            ) {
                continue;
            }

            if (
                isLineSegmentIntersecting(
                    points[firstIndex],
                    points[firstNextIndex],
                    points[secondIndex],
                    points[secondNextIndex],
                )
            ) {
                return true;
            }
        }
    }

    return false;
}

function isLineSegmentIntersecting(
    firstStart: RoadPoint,
    firstEnd: RoadPoint,
    secondStart: RoadPoint,
    secondEnd: RoadPoint,
): boolean {
    const firstDirection: RoadPoint = subtractPoints(firstEnd, firstStart);
    const secondDirection: RoadPoint = subtractPoints(secondEnd, secondStart);
    const denominator: number = crossProduct(firstDirection, secondDirection);

    if (Math.abs(denominator) <= LINE_INTERSECTION_EPSILON) {
        return false;
    }

    const offset: RoadPoint = subtractPoints(secondStart, firstStart);
    const firstProgress: number =
        crossProduct(offset, secondDirection) / denominator;
    const secondProgress: number =
        crossProduct(offset, firstDirection) / denominator;

    return (
        firstProgress > POINT_EQUALITY_EPSILON &&
        firstProgress < 1 - POINT_EQUALITY_EPSILON &&
        secondProgress > POINT_EQUALITY_EPSILON &&
        secondProgress < 1 - POINT_EQUALITY_EPSILON
    );
}

function hasOnlyNonDegenerateTriangles(points: readonly RoadPoint[]): boolean {
    const indices: readonly number[] = triangulateRoadPolygon(points);

    if (indices.length !== (points.length - 2) * 3) {
        return false;
    }

    for (let index: number = 0; index < indices.length; index += 3) {
        const firstPoint: RoadPoint = points[indices[index]];
        const secondPoint: RoadPoint = points[indices[index + 1]];
        const thirdPoint: RoadPoint = points[indices[index + 2]];

        if (
            Math.abs(
                crossProduct(
                    subtractPoints(secondPoint, firstPoint),
                    subtractPoints(thirdPoint, firstPoint),
                ),
            ) <= POINT_EQUALITY_EPSILON
        ) {
            return false;
        }
    }

    return true;
}

export function getIncidentRoads(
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
    const isStartingAtNode: boolean = segment.startNodeId === node.id;
    const pathPoints: readonly RoadPoint[] = isStartingAtNode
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
        segmentId: segment.id,
        isCurve: segment.controlPoint !== undefined,
        direction,
        length: calculateRoadPathLength(pathPoints),
        pathPoints,
        profile: segment.profile,
    };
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

function createSegmentPath(
    points: readonly [RoadPoint, RoadPoint],
    segment: RoadSegment,
): readonly RoadPoint[] {
    return segment.controlPoint === undefined
        ? points
        : createCurvedRoadPath([points[0], segment.controlPoint, points[1]]);
}

function calculateRoadPathLength(points: readonly RoadPoint[]): number {
    let length: number = 0;

    for (let index: number = 0; index < points.length - 1; index += 1) {
        length += calculateDistance(points[index], points[index + 1]);
    }

    return length;
}

function calculateDistance(from: RoadPoint, to: RoadPoint): number {
    return Math.hypot(to.x - from.x, to.z - from.z);
}

function calculateUnitDirection(from: RoadPoint, to: RoadPoint): RoadPoint {
    const distance: number = calculateDistance(from, to);

    return { x: (to.x - from.x) / distance, z: (to.z - from.z) / distance };
}

function calculateAngle(centrePoint: RoadPoint, point: RoadPoint): number {
    return Math.atan2(point.z - centrePoint.z, point.x - centrePoint.x);
}

function isSamePoint(firstPoint: RoadPoint, secondPoint: RoadPoint): boolean {
    return (
        Math.abs(firstPoint.x - secondPoint.x) <= POINT_EQUALITY_EPSILON &&
        Math.abs(firstPoint.z - secondPoint.z) <= POINT_EQUALITY_EPSILON
    );
}
