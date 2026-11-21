import {
    canAppendRoadPoint,
    getRoadWidth,
    type RoadNodeId,
    type RoadPoint,
    type RoadProfile,
    type RoadSegmentId,
} from './model';

export interface RoadNode {
    readonly id: RoadNodeId;
    readonly point: RoadPoint;
}

export interface RoadSegment {
    readonly id: RoadSegmentId;
    readonly startNodeId: RoadNodeId;
    readonly endNodeId: RoadNodeId;
    readonly profile: RoadProfile;
    readonly controlPoint?: RoadPoint;
}

export interface RoadNetwork {
    readonly nodes: readonly RoadNode[];
    readonly segments: readonly RoadSegment[];
}

/**
 * Describes a point where a new road can connect to the network.
 *
 * A null node ID means that the point lies inside a segment and will create a
 * node when the road is committed.
 */
export interface RoadConnection {
    readonly point: RoadPoint;
    readonly nodeId: RoadNodeId | null;
}

/** Describes the closest point of a network segment to a scene pointer. */
export interface RoadSegmentHit {
    readonly segmentId: RoadSegmentId;
    readonly point: RoadPoint;
    readonly progress: number;
    readonly distance: number;
}

export type RemoveRoadSectionResult =
    | {
          readonly success: true;
          readonly network: RoadNetwork;
          readonly removedLength: number;
      }
    | {
          readonly success: false;
          readonly error: 'invalid-segment' | 'zero-length-removal';
      };

export type RoadNetworkError =
    'duplicate-segment' | 'invalid-node' | 'zero-length-segment';

export type AddRoadSegmentResult =
    | {
          readonly success: true;
          readonly network: RoadNetwork;
          readonly segment: RoadSegment;
      }
    | {
          readonly success: false;
          readonly error: RoadNetworkError;
      };

/** Result of inserting a segment and splitting every segment it crosses. */
export type InsertRoadSegmentResult =
    | {
          readonly success: true;
          readonly network: RoadNetwork;
          readonly segments: readonly RoadSegment[];
      }
    | {
          readonly success: false;
          readonly error: RoadNetworkError;
      };

/** A curved insertion uses the same atomic result contract as a straight one. */
export type InsertCurvedRoadSegmentResult = InsertRoadSegmentResult;

export const ROAD_ENDPOINT_SNAP_DISTANCE: number = 0.65;
export const ROAD_NODE_SNAP_DISTANCE: number = 0.85;
/** The direction magnet reaches this far from the paved edge of a road. */
export const ROAD_DIRECTION_SNAP_DISTANCE: number = 8;
export const DEFAULT_ROAD_DELETION_LENGTH: number = 4;
export const MAX_ROAD_DELETION_LENGTH: number = 6;

const GEOMETRY_EPSILON: number = 0.000001;
const CURVE_LENGTH_SUBDIVISIONS: number = 32;
const CROSSING_NODE_MERGE_DISTANCE: number = ROAD_NODE_SNAP_DISTANCE;

export function createRoadNetwork(): RoadNetwork {
    return { nodes: [], segments: [] };
}

export function addRoadSegment(
    network: RoadNetwork,
    startNodeId: RoadNodeId | null,
    startPoint: RoadPoint,
    endNodeId: RoadNodeId | null,
    endPoint: RoadPoint,
    profile: RoadProfile = 'two-lane',
): AddRoadSegmentResult {
    return addRoadSegmentWithControlPoint(
        network,
        startNodeId,
        startPoint,
        endNodeId,
        endPoint,
        profile,
    );
}

/** Adds a curved road segment whose endpoints can share existing network nodes. */
export function addCurvedRoadSegment(
    network: RoadNetwork,
    startNodeId: RoadNodeId | null,
    startPoint: RoadPoint,
    controlPoint: RoadPoint,
    endNodeId: RoadNodeId | null,
    endPoint: RoadPoint,
    profile: RoadProfile = 'two-lane',
): AddRoadSegmentResult {
    return addRoadSegmentWithControlPoint(
        network,
        startNodeId,
        startPoint,
        endNodeId,
        endPoint,
        profile,
        controlPoint,
    );
}

/**
 * Inserts a curved road with shared endpoints and exact straight crossings.
 */
export function insertCurvedRoadSegment(
    network: RoadNetwork,
    startNodeId: RoadNodeId | null,
    startPoint: RoadPoint,
    controlPoint: RoadPoint,
    endNodeId: RoadNodeId | null,
    endPoint: RoadPoint,
    profile: RoadProfile = 'two-lane',
): InsertCurvedRoadSegmentResult {
    if (
        !isValidNodeReference(network, startNodeId, startPoint) ||
        !isValidNodeReference(network, endNodeId, endPoint)
    ) {
        return { success: false, error: 'invalid-node' };
    }
    if (!canAppendRoadPoint(startPoint, endPoint)) {
        return { success: false, error: 'zero-length-segment' };
    }
    const curve: QuadraticCurve = { startPoint, controlPoint, endPoint };
    if (hasCurvedRoadOverlap(network, curve)) {
        return { success: false, error: 'duplicate-segment' };
    }
    const insertion: MutableRoadInsertion = createMutableRoadInsertion(network);
    const crossings: readonly ResolvedCrossing[] = resolveCrossingNodes(
        insertion,
        collectCurvedCrossings(network, curve),
    );
    splitCrossedSegments(insertion, crossings);
    const segments: readonly RoadSegment[] = appendInsertedSegments(
        insertion,
        startNodeId,
        startPoint,
        endNodeId,
        endPoint,
        crossings,
        profile,
        curve,
    );
    return {
        success: true,
        network: { nodes: insertion.nodes, segments: insertion.segments },
        segments,
    };
}

function addRoadSegmentWithControlPoint(
    network: RoadNetwork,
    startNodeId: RoadNodeId | null,
    startPoint: RoadPoint,
    endNodeId: RoadNodeId | null,
    endPoint: RoadPoint,
    profile: RoadProfile,
    controlPoint?: RoadPoint,
): AddRoadSegmentResult {
    const reservedNodeIds: Set<RoadNodeId> = new Set();
    const startNode = resolveNode(
        network,
        startNodeId,
        startPoint,
        reservedNodeIds,
    );

    if (!startNode.success) {
        return startNode;
    }

    if (startNode.isNew) {
        reservedNodeIds.add(startNode.node.id);
    }

    const endNode = resolveNode(network, endNodeId, endPoint, reservedNodeIds);

    if (!endNode.success) {
        return endNode;
    }

    if (!canAppendRoadPoint(startNode.node.point, endNode.node.point)) {
        return { success: false, error: 'zero-length-segment' };
    }

    if (
        hasDuplicateSegment(
            network.segments,
            startNode.node.id,
            endNode.node.id,
        )
    ) {
        return { success: false, error: 'duplicate-segment' };
    }

    const segment: RoadSegment = {
        id: createNextId(
            'segment',
            network.segments.map((item) => item.id),
        ),
        startNodeId: startNode.node.id,
        endNodeId: endNode.node.id,
        profile,
        ...(controlPoint === undefined ? {} : { controlPoint }),
    };
    const nodes: readonly RoadNode[] = appendNewNodes(
        network.nodes,
        startNode,
        endNode,
    );

    return {
        success: true,
        network: {
            nodes,
            segments: [...network.segments, segment],
        },
        segment,
    };
}

/**
 * Inserts a straight road and creates shared nodes at geometric crossings.
 *
 * Existing segment IDs remain stable for the first piece after a split.
 */
export function insertRoadSegment(
    network: RoadNetwork,
    startNodeId: RoadNodeId | null,
    startPoint: RoadPoint,
    endNodeId: RoadNodeId | null,
    endPoint: RoadPoint,
    profile: RoadProfile = 'two-lane',
): InsertRoadSegmentResult {
    const validationError: RoadNetworkError | null = validateRoadInsertion(
        network,
        startNodeId,
        startPoint,
        endNodeId,
        endPoint,
    );

    if (validationError !== null) {
        return { success: false, error: validationError };
    }

    const crossings: readonly SegmentCrossing[] = collectSegmentCrossings(
        network,
        startPoint,
        endPoint,
    );
    const insertion: MutableRoadInsertion = createMutableRoadInsertion(network);
    const resolvedCrossings: readonly ResolvedCrossing[] = resolveCrossingNodes(
        insertion,
        crossings,
    );

    splitCrossedSegments(insertion, resolvedCrossings);
    const insertedSegments: readonly RoadSegment[] = appendInsertedSegments(
        insertion,
        startNodeId,
        startPoint,
        endNodeId,
        endPoint,
        resolvedCrossings,
        profile,
    );

    return {
        success: true,
        network: { nodes: insertion.nodes, segments: insertion.segments },
        segments: insertedSegments,
    };
}

function collectCurvedCrossings(
    network: RoadNetwork,
    curve: QuadraticCurve,
): readonly SegmentCrossing[] {
    return network.segments.flatMap((segment) => {
        const points = resolveRoadSegmentPoints(network, segment);
        if (points === null) {
            return [];
        }
        if (segment.controlPoint !== undefined) {
            return findCurveEndpointCrossings(
                curve,
                {
                    startPoint: points[0],
                    controlPoint: segment.controlPoint,
                    endPoint: points[1],
                },
                segment.id,
            );
        }
        return findQuadraticLineCrossings(curve, points[0], points[1]).map(
            (crossing) => ({
                point: crossing.point,
                candidateProgress: crossing.progress,
                segmentId: segment.id,
                segmentProgress: calculatePointProgressOnSegment(
                    crossing.point,
                    points[0],
                    points[1],
                )!,
            }),
        );
    });
}

function hasCurvedRoadOverlap(
    network: RoadNetwork,
    curve: QuadraticCurve,
): boolean {
    const lineExtent: readonly [RoadPoint, RoadPoint] | null =
        getCollinearCurveExtent(curve);

    if (lineExtent !== null) {
        return hasCollinearRoadOverlap(network, lineExtent[0], lineExtent[1]);
    }

    return network.segments.some((segment) => {
        const points: readonly [RoadPoint, RoadPoint] | null =
            resolveRoadSegmentPoints(network, segment);
        return (
            points !== null &&
            segment.controlPoint !== undefined &&
            hasQuadraticCurveOverlap(
                curve,
                {
                    startPoint: points[0],
                    controlPoint: segment.controlPoint,
                    endPoint: points[1],
                },
                segment.id,
            )
        );
    });
}

function hasQuadraticCurveOverlap(
    candidate: QuadraticCurve,
    existing: QuadraticCurve,
    segmentId: RoadSegmentId,
): boolean {
    const boundaries: readonly SegmentCrossing[] = [
        ...findCurveEndpointCrossings(candidate, existing, segmentId),
    ].sort(
        (first, second) => first.candidateProgress - second.candidateProgress,
    );
    const start: SegmentCrossing | undefined = boundaries[0];
    const end: SegmentCrossing | undefined = boundaries.at(-1);

    if (
        start === undefined ||
        end === undefined ||
        arePointsEqual(start.point, end.point)
    ) {
        return false;
    }

    // Shared endpoints and a shared parametric midpoint define the same quadratic interval.
    return arePointsEqual(
        getQuadraticCurvePoint(
            candidate,
            (start.candidateProgress + end.candidateProgress) / 2,
        ),
        getQuadraticCurvePoint(
            existing,
            (start.segmentProgress + end.segmentProgress) / 2,
        ),
    );
}

function getCollinearCurveExtent(
    curve: QuadraticCurve,
): readonly [RoadPoint, RoadPoint] | null {
    const direction: RoadPoint = subtractPoints(
        curve.endPoint,
        curve.startPoint,
    );
    const controlOffset: RoadPoint = subtractPoints(
        curve.controlPoint,
        curve.startPoint,
    );
    const lengthSquared: number = dotProduct(direction, direction);

    if (lengthSquared === 0) {
        return [curve.startPoint, getQuadraticCurvePoint(curve, 0.5)];
    }

    if (
        Math.abs(crossProduct(direction, controlOffset)) >
        GEOMETRY_EPSILON * Math.sqrt(lengthSquared)
    ) {
        return null;
    }

    const controlProgress: number =
        dotProduct(controlOffset, direction) / lengthSquared;

    if (controlProgress >= 0 && controlProgress <= 1) {
        return [curve.startPoint, curve.endPoint];
    }

    const turningPoint: RoadPoint = getQuadraticCurvePoint(
        curve,
        controlProgress / (2 * controlProgress - 1),
    );

    return controlProgress < 0
        ? [turningPoint, curve.endPoint]
        : [curve.startPoint, turningPoint];
}

function findQuadraticLineCrossings(
    curve: QuadraticCurve,
    lineStart: RoadPoint,
    lineEnd: RoadPoint,
): readonly CurveStraightCrossing[] {
    const lineDirection: RoadPoint = subtractPoints(lineEnd, lineStart);
    const quadratic: RoadPoint = {
        x: curve.startPoint.x - 2 * curve.controlPoint.x + curve.endPoint.x,
        z: curve.startPoint.z - 2 * curve.controlPoint.z + curve.endPoint.z,
    };
    const linear: RoadPoint = {
        x: 2 * (curve.controlPoint.x - curve.startPoint.x),
        z: 2 * (curve.controlPoint.z - curve.startPoint.z),
    };
    const constant: RoadPoint = subtractPoints(curve.startPoint, lineStart);
    const roots: readonly number[] = solveQuadraticEquation(
        crossProduct(quadratic, lineDirection),
        crossProduct(linear, lineDirection),
        crossProduct(constant, lineDirection),
    );

    return deduplicateCurveCrossings(
        roots.flatMap((root) => {
            if (!isProgressOnSegment(root)) {
                return [];
            }
            const progress: number = clampProgress(root);
            const point: RoadPoint = getQuadraticCurvePoint(curve, progress);
            const lineProgress: number =
                dotProduct(subtractPoints(point, lineStart), lineDirection) /
                dotProduct(lineDirection, lineDirection);

            return lineProgress >= -GEOMETRY_EPSILON &&
                lineProgress <= 1 + GEOMETRY_EPSILON
                ? [{ point, progress }]
                : [];
        }),
    );
}

function solveQuadraticEquation(
    quadratic: number,
    linear: number,
    constant: number,
): readonly number[] {
    if (Math.abs(quadratic) <= GEOMETRY_EPSILON) {
        return Math.abs(linear) <= GEOMETRY_EPSILON ? [] : [-constant / linear];
    }

    const discriminant: number = linear * linear - 4 * quadratic * constant;

    if (discriminant < -GEOMETRY_EPSILON) {
        return [];
    }

    const root: number = Math.sqrt(Math.max(0, discriminant));

    return [
        (-linear - root) / (2 * quadratic),
        (-linear + root) / (2 * quadratic),
    ];
}

function deduplicateCurveCrossings(
    crossings: readonly CurveStraightCrossing[],
): readonly CurveStraightCrossing[] {
    const sortedCrossings: readonly CurveStraightCrossing[] = [
        ...crossings,
    ].sort((first, second) => first.progress - second.progress);

    return sortedCrossings.filter(
        (crossing, index) =>
            index === 0 ||
            Math.abs(crossing.progress - sortedCrossings[index - 1].progress) >
                GEOMETRY_EPSILON,
    );
}

function splitQuadraticCurve(
    curve: QuadraticCurve,
    progresses: readonly number[],
): readonly QuadraticCurve[] {
    const curves: QuadraticCurve[] = [];
    let remainingCurve: QuadraticCurve = curve;
    let previousProgress: number = 0;

    for (const progress of progresses) {
        const relativeProgress: number =
            (progress - previousProgress) / (1 - previousProgress);
        const [firstCurve, secondCurve] = splitQuadraticCurveAt(
            remainingCurve,
            relativeProgress,
        );

        curves.push(firstCurve);
        remainingCurve = secondCurve;
        previousProgress = progress;
    }

    curves.push(remainingCurve);

    return curves;
}

function splitQuadraticCurveAt(
    curve: QuadraticCurve,
    progress: number,
): readonly [QuadraticCurve, QuadraticCurve] {
    const startControlPoint: RoadPoint = interpolatePoint(
        curve.startPoint,
        curve.controlPoint,
        progress,
    );
    const controlEndPoint: RoadPoint = interpolatePoint(
        curve.controlPoint,
        curve.endPoint,
        progress,
    );
    const splitPoint: RoadPoint = interpolatePoint(
        startControlPoint,
        controlEndPoint,
        progress,
    );

    return [
        {
            startPoint: curve.startPoint,
            controlPoint: startControlPoint,
            endPoint: splitPoint,
        },
        {
            startPoint: splitPoint,
            controlPoint: controlEndPoint,
            endPoint: curve.endPoint,
        },
    ];
}

function getQuadraticCurvePoint(
    curve: QuadraticCurve,
    progress: number,
): RoadPoint {
    const inverseProgress: number = 1 - progress;

    return {
        x:
            inverseProgress ** 2 * curve.startPoint.x +
            2 * inverseProgress * progress * curve.controlPoint.x +
            progress ** 2 * curve.endPoint.x,
        z:
            inverseProgress ** 2 * curve.startPoint.z +
            2 * inverseProgress * progress * curve.controlPoint.z +
            progress ** 2 * curve.endPoint.z,
    };
}

function projectPointOntoCurve(
    curve: QuadraticCurve,
    point: RoadPoint,
): CurveStraightCrossing {
    const a: RoadPoint = {
        x: curve.startPoint.x - 2 * curve.controlPoint.x + curve.endPoint.x,
        z: curve.startPoint.z - 2 * curve.controlPoint.z + curve.endPoint.z,
    };
    const b: RoadPoint = {
        x: 2 * (curve.controlPoint.x - curve.startPoint.x),
        z: 2 * (curve.controlPoint.z - curve.startPoint.z),
    };
    const c: RoadPoint = subtractPoints(curve.startPoint, point);
    const coefficients: readonly [number, number, number, number] = [
        2 * dotProduct(a, a),
        3 * dotProduct(a, b),
        dotProduct(b, b) + 2 * dotProduct(a, c),
        dotProduct(b, c),
    ];
    const candidates: readonly number[] = [
        0,
        ...findUnitCubicRoots(coefficients),
        1,
    ];
    return candidates
        .map((progress) => ({
            progress,
            point: getQuadraticCurvePoint(curve, progress),
        }))
        .reduce((nearest, candidate) =>
            calculateDistance(candidate.point, point) <
            calculateDistance(nearest.point, point)
                ? candidate
                : nearest,
        );
}

function findUnitCubicRoots(
    coefficients: readonly [number, number, number, number],
): readonly number[] {
    const [a, b, c, d] = coefficients;
    if (Math.abs(a) <= GEOMETRY_EPSILON) {
        return solveQuadraticEquation(b, c, d)
            .filter(isProgressOnSegment)
            .map(clampProgress);
    }
    const boundaries: number[] = [
        0,
        ...solveQuadraticEquation(3 * a, 2 * b, c)
            .filter((t) => t > 0 && t < 1)
            .sort((x, y) => x - y),
        1,
    ];
    const value = (t: number): number => ((a * t + b) * t + c) * t + d;
    const roots: number[] = boundaries.filter(
        (t) => Math.abs(value(t)) < GEOMETRY_EPSILON,
    );
    for (let index: number = 1; index < boundaries.length; index += 1) {
        let low: number = boundaries[index - 1];
        let high: number = boundaries[index];
        if (value(low) * value(high) >= 0) {
            continue;
        }
        for (let iteration: number = 0; iteration < 48; iteration += 1) {
            const middle: number = (low + high) / 2;
            if (value(low) * value(middle) <= 0) {
                high = middle;
            } else {
                low = middle;
            }
        }
        roots.push((low + high) / 2);
    }
    return roots;
}

function findCurveEndpointCrossings(
    candidate: QuadraticCurve,
    existing: QuadraticCurve,
    segmentId: RoadSegmentId,
): readonly SegmentCrossing[] {
    const crossings: SegmentCrossing[] = [];
    for (const progress of [0, 1]) {
        const point: RoadPoint = getQuadraticCurvePoint(candidate, progress);
        const projected = projectPointOntoCurve(existing, point);
        if (arePointsEqual(point, projected.point)) {
            crossings.push({
                point,
                candidateProgress: progress,
                segmentId,
                segmentProgress: projected.progress,
            });
        }
        const existingPoint: RoadPoint = getQuadraticCurvePoint(
            existing,
            progress,
        );
        const projectedCandidate = projectPointOntoCurve(
            candidate,
            existingPoint,
        );
        if (arePointsEqual(existingPoint, projectedCandidate.point)) {
            crossings.push({
                point: existingPoint,
                candidateProgress: projectedCandidate.progress,
                segmentId,
                segmentProgress: progress,
            });
        }
    }
    return crossings;
}

export function findNearestRoadNode(
    network: RoadNetwork,
    pointerPoint: RoadPoint,
    maxDistance: number = ROAD_ENDPOINT_SNAP_DISTANCE,
): RoadNode | null {
    let nearestNode: RoadNode | null = null;
    let nearestDistance: number = maxDistance;

    for (const node of network.nodes) {
        const distance: number = calculateDistance(node.point, pointerPoint);

        if (distance <= nearestDistance) {
            nearestNode = node;
            nearestDistance = distance;
        }
    }

    return nearestNode;
}

/** Finds the nearest endpoint or projected point inside a road segment. */
export function findNearestRoadConnection(
    network: RoadNetwork,
    pointerPoint: RoadPoint,
    maxDistance: number = ROAD_ENDPOINT_SNAP_DISTANCE,
): RoadConnection | null {
    const nearestNode: RoadNode | null = findNearestRoadNode(
        network,
        pointerPoint,
        Math.max(maxDistance, ROAD_NODE_SNAP_DISTANCE),
    );

    if (nearestNode !== null) {
        return { point: nearestNode.point, nodeId: nearestNode.id };
    }

    let nearestConnection: RoadConnection | null = null;
    let nearestDistance: number = Number.POSITIVE_INFINITY;

    for (const segment of network.segments) {
        const points: readonly [RoadPoint, RoadPoint] | null =
            resolveRoadSegmentPoints(network, segment);

        if (points === null) {
            continue;
        }

        const projectedPoint: RoadPoint =
            segment.controlPoint === undefined
                ? projectPointOntoSegment(pointerPoint, points[0], points[1])
                : projectPointOntoCurve(
                      {
                          startPoint: points[0],
                          controlPoint: segment.controlPoint,
                          endPoint: points[1],
                      },
                      pointerPoint,
                  ).point;
        const distance: number = calculateDistance(
            pointerPoint,
            projectedPoint,
        );

        const segmentSnapDistance: number =
            maxDistance + getRoadWidth(segment.profile) / 2;

        if (distance < nearestDistance && distance <= segmentSnapDistance) {
            nearestConnection = { point: projectedPoint, nodeId: null };
            nearestDistance = distance;
        }
    }

    return nearestConnection;
}

export function getRoadNode(
    network: RoadNetwork,
    nodeId: RoadNodeId,
): RoadNode | null {
    return network.nodes.find((node) => node.id === nodeId) ?? null;
}

export function resolveRoadSegmentPoints(
    network: RoadNetwork,
    segment: RoadSegment,
): readonly [RoadPoint, RoadPoint] | null {
    const startNode: RoadNode | null = getRoadNode(
        network,
        segment.startNodeId,
    );
    const endNode: RoadNode | null = getRoadNode(network, segment.endNodeId);

    if (startNode === null || endNode === null) {
        return null;
    }

    return [startNode.point, endNode.point];
}

function projectPointOntoRoadSegment(
    segment: RoadSegment,
    points: readonly [RoadPoint, RoadPoint],
    pointerPoint: RoadPoint,
): { readonly point: RoadPoint; readonly progress: number } {
    if (segment.controlPoint === undefined) {
        const point: RoadPoint = projectPointOntoSegment(
            pointerPoint,
            points[0],
            points[1],
        );
        const direction: RoadPoint = subtractPoints(points[1], points[0]);
        const progress: number = clampProgress(
            dotProduct(subtractPoints(point, points[0]), direction) /
                dotProduct(direction, direction),
        );

        return { point, progress };
    }

    return projectPointOntoCurve(
        {
            startPoint: points[0],
            controlPoint: segment.controlPoint,
            endPoint: points[1],
        },
        pointerPoint,
    );
}

function getRoadSegmentDirection(
    segment: RoadSegment,
    points: readonly [RoadPoint, RoadPoint],
    progress: number,
): RoadPoint {
    if (segment.controlPoint === undefined) {
        return normalizeRoadPoint(subtractPoints(points[1], points[0]));
    }

    const firstTangent: RoadPoint = subtractPoints(
        segment.controlPoint,
        points[0],
    );
    const secondTangent: RoadPoint = subtractPoints(
        points[1],
        segment.controlPoint,
    );
    const tangent: RoadPoint = {
        x: (1 - progress) * firstTangent.x + progress * secondTangent.x,
        z: (1 - progress) * firstTangent.z + progress * secondTangent.z,
    };

    return Math.hypot(tangent.x, tangent.z) <= GEOMETRY_EPSILON
        ? normalizeRoadPoint(subtractPoints(points[1], points[0]))
        : normalizeRoadPoint(tangent);
}

function calculateRoadSegmentPathLength(
    segment: RoadSegment,
    points: readonly [RoadPoint, RoadPoint],
): number {
    if (segment.controlPoint === undefined) {
        return calculateDistance(points[0], points[1]);
    }

    return calculateQuadraticCurveLength({
        startPoint: points[0],
        controlPoint: segment.controlPoint,
        endPoint: points[1],
    });
}

function calculateRoadDistanceAtProgress(
    segment: RoadSegment,
    points: readonly [RoadPoint, RoadPoint],
    progress: number,
): number {
    if (segment.controlPoint === undefined) {
        return calculateDistance(points[0], points[1]) * progress;
    }

    return calculateQuadraticCurveLength(
        {
            startPoint: points[0],
            controlPoint: segment.controlPoint,
            endPoint: points[1],
        },
        progress,
    );
}

function getRoadProgressAtDistance(
    segment: RoadSegment,
    points: readonly [RoadPoint, RoadPoint],
    distance: number,
): number {
    const pathLength: number = calculateRoadSegmentPathLength(segment, points);
    const targetDistance: number = Math.max(0, Math.min(pathLength, distance));

    if (segment.controlPoint === undefined || targetDistance === 0) {
        return pathLength === 0 ? 0 : targetDistance / pathLength;
    }

    const curve: QuadraticCurve = {
        startPoint: points[0],
        controlPoint: segment.controlPoint,
        endPoint: points[1],
    };
    let previousPoint: RoadPoint = getQuadraticCurvePoint(curve, 0);
    let travelledDistance: number = 0;

    for (
        let index: number = 1;
        index <= CURVE_LENGTH_SUBDIVISIONS;
        index += 1
    ) {
        const progress: number = index / CURVE_LENGTH_SUBDIVISIONS;
        const currentPoint: RoadPoint = getQuadraticCurvePoint(curve, progress);
        const sectionLength: number = calculateDistance(
            previousPoint,
            currentPoint,
        );

        if (travelledDistance + sectionLength >= targetDistance) {
            const sectionProgress: number =
                sectionLength === 0
                    ? 0
                    : (targetDistance - travelledDistance) / sectionLength;
            return (index - 1 + sectionProgress) / CURVE_LENGTH_SUBDIVISIONS;
        }

        travelledDistance += sectionLength;
        previousPoint = currentPoint;
    }

    return 1;
}

function getRetainedRoadRange(
    clickProgress: number,
    boundaryProgress: number,
    removeTowardStart: boolean,
): readonly [number, number] {
    if (removeTowardStart) {
        return clickProgress >= 1 - GEOMETRY_EPSILON
            ? [0, boundaryProgress]
            : [clickProgress, 1];
    }

    return clickProgress <= GEOMETRY_EPSILON
        ? [boundaryProgress, 1]
        : [0, clickProgress];
}

function createRetainedRoadSegment(
    insertion: MutableRoadInsertion,
    segment: RoadSegment,
    points: readonly [RoadPoint, RoadPoint],
    startProgress: number,
    endProgress: number,
): RoadSegment | null {
    if (endProgress - startProgress <= GEOMETRY_EPSILON) {
        return null;
    }

    const startPoint: RoadPoint = getRoadSegmentPointAtProgress(
        segment,
        points,
        startProgress,
    );
    const endPoint: RoadPoint = getRoadSegmentPointAtProgress(
        segment,
        points,
        endProgress,
    );
    const startNode: RoadNode = resolveProgressNode(
        insertion,
        segment.startNodeId,
        startPoint,
        startProgress,
    );
    const endNode: RoadNode = resolveProgressNode(
        insertion,
        segment.endNodeId,
        endPoint,
        endProgress,
    );
    const retainedCurve: QuadraticCurve | null =
        segment.controlPoint === undefined
            ? null
            : getQuadraticCurveSubcurve(
                  {
                      startPoint: points[0],
                      controlPoint: segment.controlPoint,
                      endPoint: points[1],
                  },
                  startProgress,
                  endProgress,
              );

    return {
        id: segment.id,
        startNodeId: startNode.id,
        endNodeId: endNode.id,
        profile: segment.profile,
        ...(retainedCurve === null
            ? {}
            : { controlPoint: retainedCurve.controlPoint }),
    };
}

function resolveProgressNode(
    insertion: MutableRoadInsertion,
    endpointNodeId: RoadNodeId,
    point: RoadPoint,
    progress: number,
): RoadNode {
    if (progress <= GEOMETRY_EPSILON) {
        return getRoadNode(insertion, endpointNodeId)!;
    }

    if (progress >= 1 - GEOMETRY_EPSILON) {
        return getRoadNode(insertion, endpointNodeId)!;
    }

    return getOrCreateNode(insertion, point);
}

function getRoadSegmentPointAtProgress(
    segment: RoadSegment,
    points: readonly [RoadPoint, RoadPoint],
    progress: number,
): RoadPoint {
    return segment.controlPoint === undefined
        ? interpolatePoint(points[0], points[1], progress)
        : getQuadraticCurvePoint(
              {
                  startPoint: points[0],
                  controlPoint: segment.controlPoint,
                  endPoint: points[1],
              },
              progress,
          );
}

function calculateQuadraticCurveLength(
    curve: QuadraticCurve,
    endProgress: number = 1,
): number {
    let length: number = 0;
    let previousPoint: RoadPoint = getQuadraticCurvePoint(curve, 0);
    const endIndex: number = Math.ceil(endProgress * CURVE_LENGTH_SUBDIVISIONS);

    for (let index: number = 1; index <= endIndex; index += 1) {
        const progress: number = Math.min(
            endProgress,
            index / CURVE_LENGTH_SUBDIVISIONS,
        );
        const currentPoint: RoadPoint = getQuadraticCurvePoint(curve, progress);
        length += calculateDistance(previousPoint, currentPoint);
        previousPoint = currentPoint;
    }

    return length;
}

function getQuadraticCurveSubcurve(
    curve: QuadraticCurve,
    startProgress: number,
    endProgress: number,
): QuadraticCurve {
    const [beforeEnd] = splitQuadraticCurveAt(curve, endProgress);

    if (startProgress <= GEOMETRY_EPSILON) {
        return beforeEnd;
    }

    const relativeStart: number = startProgress / endProgress;
    return splitQuadraticCurveAt(beforeEnd, relativeStart)[1];
}

function pruneOrphanNodes(insertion: MutableRoadInsertion): void {
    const connectedNodeIds: Set<RoadNodeId> = new Set(
        insertion.segments.flatMap((segment) => [
            segment.startNodeId,
            segment.endNodeId,
        ]),
    );
    insertion.nodes.splice(
        0,
        insertion.nodes.length,
        ...insertion.nodes.filter((node) => connectedNodeIds.has(node.id)),
    );
}

export function getConnectedNodeIds(
    network: RoadNetwork,
    nodeId: RoadNodeId,
): readonly RoadNodeId[] {
    if (getRoadNode(network, nodeId) === null) {
        return [];
    }

    const connectedNodeIds: Set<RoadNodeId> = new Set([nodeId]);
    const pendingNodeIds: RoadNodeId[] = [nodeId];

    while (pendingNodeIds.length > 0) {
        const currentNodeId: RoadNodeId = pendingNodeIds.shift()!;

        for (const segment of network.segments) {
            const neighborNodeId: RoadNodeId | null = getNeighborNodeId(
                segment,
                currentNodeId,
            );

            if (
                neighborNodeId !== null &&
                !connectedNodeIds.has(neighborNodeId)
            ) {
                connectedNodeIds.add(neighborNodeId);
                pendingNodeIds.push(neighborNodeId);
            }
        }
    }

    return [...connectedNodeIds];
}

/** Finds the nearest paved segment and its parametric position. */
export function findNearestRoadSegment(
    network: RoadNetwork,
    pointerPoint: RoadPoint,
    maxDistance: number = ROAD_ENDPOINT_SNAP_DISTANCE,
): RoadSegmentHit | null {
    let nearestHit: RoadSegmentHit | null = null;

    for (const segment of network.segments) {
        const points: readonly [RoadPoint, RoadPoint] | null =
            resolveRoadSegmentPoints(network, segment);

        if (points === null) {
            continue;
        }

        const projection = projectPointOntoRoadSegment(
            segment,
            points,
            pointerPoint,
        );
        const distance: number = calculateDistance(
            pointerPoint,
            projection.point,
        );
        const segmentSnapDistance: number =
            maxDistance + getRoadWidth(segment.profile) / 2;

        if (
            distance <= segmentSnapDistance &&
            (nearestHit === null || distance < nearestHit.distance)
        ) {
            nearestHit = {
                segmentId: segment.id,
                point: projection.point,
                progress: projection.progress,
                distance,
            };
        }
    }

    return nearestHit;
}

/** Finds the direction of the nearest nearby road for parallel construction. */
export function findNearestRoadDirection(
    network: RoadNetwork,
    pointerPoint: RoadPoint,
    maxDistance: number = ROAD_DIRECTION_SNAP_DISTANCE,
): number | null {
    const hit: RoadSegmentHit | null = findNearestRoadSegment(
        network,
        pointerPoint,
        maxDistance,
    );

    return hit === null ? null : findRoadDirectionAtHit(network, hit);
}

/** Returns the local tangent for an already selected road projection. */
export function findRoadDirectionAtHit(
    network: RoadNetwork,
    hit: RoadSegmentHit,
): number | null {
    const segment: RoadSegment | undefined = network.segments.find(
        (item) => item.id === hit.segmentId,
    );
    const points: readonly [RoadPoint, RoadPoint] | null =
        segment === undefined
            ? null
            : resolveRoadSegmentPoints(network, segment);

    if (segment === undefined || points === null) {
        return null;
    }

    const direction: RoadPoint = getRoadSegmentDirection(
        segment,
        points,
        hit.progress,
    );

    return Math.atan2(direction.z, direction.x);
}

/** Removes a fixed-length section from a segment toward its nearest node. */
export function removeRoadSection(
    network: RoadNetwork,
    segmentId: RoadSegmentId,
    pointerPoint: RoadPoint,
    requestedLength: number = DEFAULT_ROAD_DELETION_LENGTH,
): RemoveRoadSectionResult {
    const segment: RoadSegment | undefined = network.segments.find(
        (item) => item.id === segmentId,
    );
    const points: readonly [RoadPoint, RoadPoint] | null =
        segment === undefined
            ? null
            : resolveRoadSegmentPoints(network, segment);

    if (segment === undefined || points === null) {
        return { success: false, error: 'invalid-segment' };
    }

    const projection = projectPointOntoRoadSegment(
        segment,
        points,
        pointerPoint,
    );
    const pathLength: number = calculateRoadSegmentPathLength(segment, points);
    const deletionLimit: number = Math.min(
        Math.max(0, requestedLength),
        MAX_ROAD_DELETION_LENGTH,
    );

    if (pathLength <= deletionLimit + GEOMETRY_EPSILON) {
        const insertion: MutableRoadInsertion =
            createMutableRoadInsertion(network);
        removeSegmentFromInsertion(insertion, segmentId);
        pruneOrphanNodes(insertion);

        return {
            success: true,
            network: { nodes: insertion.nodes, segments: insertion.segments },
            removedLength: pathLength,
        };
    }

    const clickDistance: number = calculateRoadDistanceAtProgress(
        segment,
        points,
        projection.progress,
    );
    const distanceToStart: number = clickDistance;
    const distanceToEnd: number = pathLength - clickDistance;
    const removeTowardStart: boolean =
        projection.progress >= 1 - GEOMETRY_EPSILON ||
        (projection.progress > GEOMETRY_EPSILON &&
            distanceToStart <= distanceToEnd);
    const availableLength: number = removeTowardStart
        ? distanceToStart
        : distanceToEnd;
    const removalLength: number = Math.min(deletionLimit, availableLength);

    if (removalLength <= GEOMETRY_EPSILON) {
        return { success: false, error: 'zero-length-removal' };
    }

    const boundaryDistance: number = removeTowardStart
        ? clickDistance - removalLength
        : clickDistance + removalLength;
    const boundaryProgress: number = getRoadProgressAtDistance(
        segment,
        points,
        boundaryDistance,
    );
    const retainedRange = getRetainedRoadRange(
        projection.progress,
        boundaryProgress,
        removeTowardStart,
    );
    const insertion: MutableRoadInsertion = createMutableRoadInsertion(network);
    const replacement: RoadSegment | null = createRetainedRoadSegment(
        insertion,
        segment,
        points,
        retainedRange[0],
        retainedRange[1],
    );
    removeSegmentFromInsertion(insertion, segmentId, replacement);
    pruneOrphanNodes(insertion);

    return {
        success: true,
        network: { nodes: insertion.nodes, segments: insertion.segments },
        removedLength: removalLength,
    };
}

function removeSegmentFromInsertion(
    insertion: MutableRoadInsertion,
    segmentId: RoadSegmentId,
    replacement: RoadSegment | null = null,
): void {
    const segmentIndex: number = insertion.segments.findIndex(
        (item) => item.id === segmentId,
    );

    insertion.segments.splice(
        segmentIndex,
        1,
        ...(replacement === null ? [] : [replacement]),
    );
}

interface SegmentCrossing {
    readonly point: RoadPoint;
    readonly candidateProgress: number;
    readonly segmentId: RoadSegmentId;
    readonly segmentProgress: number;
}

interface ResolvedCrossing extends SegmentCrossing {
    readonly nodeId: RoadNodeId;
}

interface MutableRoadInsertion {
    readonly nodes: RoadNode[];
    segments: RoadSegment[];
}

interface CurveStraightCrossing {
    readonly point: RoadPoint;
    readonly progress: number;
}

interface QuadraticCurve {
    readonly startPoint: RoadPoint;
    readonly controlPoint: RoadPoint;
    readonly endPoint: RoadPoint;
}

interface SegmentPoint {
    readonly nodeId: RoadNodeId;
    readonly progress: number;
}

function validateRoadInsertion(
    network: RoadNetwork,
    startNodeId: RoadNodeId | null,
    startPoint: RoadPoint,
    endNodeId: RoadNodeId | null,
    endPoint: RoadPoint,
): RoadNetworkError | null {
    if (!canAppendRoadPoint(startPoint, endPoint)) {
        return 'zero-length-segment';
    }

    if (
        !isValidNodeReference(network, startNodeId, startPoint) ||
        !isValidNodeReference(network, endNodeId, endPoint)
    ) {
        return 'invalid-node';
    }

    return hasCollinearRoadOverlap(network, startPoint, endPoint)
        ? 'duplicate-segment'
        : null;
}

function isValidNodeReference(
    network: RoadNetwork,
    nodeId: RoadNodeId | null,
    point: RoadPoint,
): boolean {
    if (nodeId === null) {
        return true;
    }

    const node: RoadNode | null = getRoadNode(network, nodeId);

    return node !== null && arePointsEqual(node.point, point);
}

function hasCollinearRoadOverlap(
    network: RoadNetwork,
    startPoint: RoadPoint,
    endPoint: RoadPoint,
): boolean {
    return network.segments.some((segment) => {
        const points: readonly [RoadPoint, RoadPoint] | null =
            resolveRoadSegmentPoints(network, segment);
        const lineExtent: readonly [RoadPoint, RoadPoint] | null =
            points === null || segment.controlPoint === undefined
                ? points
                : getCollinearCurveExtent({
                      startPoint: points[0],
                      controlPoint: segment.controlPoint,
                      endPoint: points[1],
                  });

        return (
            lineExtent !== null &&
            calculateCollinearOverlap(
                startPoint,
                endPoint,
                lineExtent[0],
                lineExtent[1],
            ) > GEOMETRY_EPSILON
        );
    });
}

function calculateCollinearOverlap(
    firstStart: RoadPoint,
    firstEnd: RoadPoint,
    secondStart: RoadPoint,
    secondEnd: RoadPoint,
): number {
    const firstDirection: RoadPoint = subtractPoints(firstEnd, firstStart);
    const secondOffset: RoadPoint = subtractPoints(secondStart, firstStart);
    const secondEndOffset: RoadPoint = subtractPoints(secondEnd, firstStart);

    if (
        Math.abs(crossProduct(firstDirection, secondOffset)) >
            GEOMETRY_EPSILON ||
        Math.abs(crossProduct(firstDirection, secondEndOffset)) >
            GEOMETRY_EPSILON
    ) {
        return 0;
    }

    const lengthSquared: number = dotProduct(firstDirection, firstDirection);
    const firstProgress: number =
        dotProduct(secondOffset, firstDirection) / lengthSquared;
    const secondProgress: number =
        dotProduct(secondEndOffset, firstDirection) / lengthSquared;
    const overlapStart: number = Math.max(
        0,
        Math.min(firstProgress, secondProgress),
    );
    const overlapEnd: number = Math.min(
        1,
        Math.max(firstProgress, secondProgress),
    );

    return Math.max(0, overlapEnd - overlapStart) * Math.sqrt(lengthSquared);
}

function collectSegmentCrossings(
    network: RoadNetwork,
    startPoint: RoadPoint,
    endPoint: RoadPoint,
): readonly SegmentCrossing[] {
    const crossings: SegmentCrossing[] = [];

    for (const segment of network.segments) {
        const points: readonly [RoadPoint, RoadPoint] | null =
            resolveRoadSegmentPoints(network, segment);

        if (points === null) {
            continue;
        }

        if (segment.controlPoint !== undefined) {
            const curve: QuadraticCurve = {
                startPoint: points[0],
                controlPoint: segment.controlPoint,
                endPoint: points[1],
            };
            crossings.push(
                ...findQuadraticLineCrossings(curve, startPoint, endPoint).map(
                    (crossing) => ({
                        point: crossing.point,
                        segmentId: segment.id,
                        segmentProgress: crossing.progress,
                        candidateProgress: calculatePointProgressOnSegment(
                            crossing.point,
                            startPoint,
                            endPoint,
                        )!,
                    }),
                ),
            );
            continue;
        }

        const crossing: SegmentCrossing | null = calculateSegmentCrossing(
            startPoint,
            endPoint,
            segment.id,
            points[0],
            points[1],
        );

        if (crossing !== null) {
            crossings.push(crossing);
            continue;
        }

        appendCollinearEndpointCrossings(
            crossings,
            startPoint,
            endPoint,
            segment,
            points,
        );
    }

    return crossings;
}

function calculateSegmentCrossing(
    candidateStart: RoadPoint,
    candidateEnd: RoadPoint,
    segmentId: RoadSegmentId,
    segmentStart: RoadPoint,
    segmentEnd: RoadPoint,
): SegmentCrossing | null {
    const candidateDirection: RoadPoint = subtractPoints(
        candidateEnd,
        candidateStart,
    );
    const segmentDirection: RoadPoint = subtractPoints(
        segmentEnd,
        segmentStart,
    );
    const denominator: number = crossProduct(
        candidateDirection,
        segmentDirection,
    );

    if (Math.abs(denominator) <= GEOMETRY_EPSILON) {
        return null;
    }

    const offset: RoadPoint = subtractPoints(segmentStart, candidateStart);
    const candidateProgress: number =
        crossProduct(offset, segmentDirection) / denominator;
    const segmentProgress: number =
        crossProduct(offset, candidateDirection) / denominator;

    if (
        !isProgressOnSegment(candidateProgress) ||
        !isProgressOnSegment(segmentProgress)
    ) {
        return null;
    }

    return {
        point: interpolatePoint(
            candidateStart,
            candidateEnd,
            candidateProgress,
        ),
        candidateProgress: clampProgress(candidateProgress),
        segmentId,
        segmentProgress: clampProgress(segmentProgress),
    };
}

function appendCollinearEndpointCrossings(
    crossings: SegmentCrossing[],
    candidateStart: RoadPoint,
    candidateEnd: RoadPoint,
    segment: RoadSegment,
    segmentPoints: readonly [RoadPoint, RoadPoint],
): void {
    appendEndpointCrossing(
        crossings,
        candidateStart,
        0,
        segment,
        segmentPoints,
    );
    appendEndpointCrossing(crossings, candidateEnd, 1, segment, segmentPoints);
}

function appendEndpointCrossing(
    crossings: SegmentCrossing[],
    point: RoadPoint,
    candidateProgress: number,
    segment: RoadSegment,
    segmentPoints: readonly [RoadPoint, RoadPoint],
): void {
    const segmentProgress: number | null = calculatePointProgressOnSegment(
        point,
        segmentPoints[0],
        segmentPoints[1],
    );

    if (segmentProgress === null) {
        return;
    }

    crossings.push({
        point,
        candidateProgress,
        segmentId: segment.id,
        segmentProgress,
    });
}

function createMutableRoadInsertion(
    network: RoadNetwork,
): MutableRoadInsertion {
    return { nodes: [...network.nodes], segments: [...network.segments] };
}

function resolveCrossingNodes(
    insertion: MutableRoadInsertion,
    crossings: readonly SegmentCrossing[],
): readonly ResolvedCrossing[] {
    return crossings.map((crossing) => ({
        ...crossing,
        nodeId: resolveCrossingNodeId(insertion, crossing),
    }));
}

function resolveCrossingNodeId(
    insertion: MutableRoadInsertion,
    crossing: SegmentCrossing,
): RoadNodeId {
    const segment: RoadSegment | undefined = insertion.segments.find(
        (item) => item.id === crossing.segmentId,
    );

    if (segment !== undefined && crossing.segmentProgress <= GEOMETRY_EPSILON) {
        return segment.startNodeId;
    }

    if (
        segment !== undefined &&
        crossing.segmentProgress >= 1 - GEOMETRY_EPSILON
    ) {
        return segment.endNodeId;
    }

    return getOrCreateCrossingNode(insertion, crossing.point).id;
}

function splitCrossedSegments(
    insertion: MutableRoadInsertion,
    crossings: readonly ResolvedCrossing[],
): void {
    const originalSegments: readonly RoadSegment[] = [...insertion.segments];

    for (const segment of originalSegments) {
        const segmentCrossings: readonly ResolvedCrossing[] = crossings.filter(
            (crossing) =>
                crossing.segmentId === segment.id &&
                crossing.segmentProgress > GEOMETRY_EPSILON &&
                crossing.segmentProgress < 1 - GEOMETRY_EPSILON,
        );

        if (segmentCrossings.length > 0) {
            replaceSegmentWithPieces(insertion, segment, segmentCrossings);
        }
    }
}

function replaceSegmentWithPieces(
    insertion: MutableRoadInsertion,
    segment: RoadSegment,
    crossings: readonly ResolvedCrossing[],
): void {
    const points: readonly SegmentPoint[] = deduplicateSegmentPoints([
        { nodeId: segment.startNodeId, progress: 0 },
        ...crossings.map((crossing) => ({
            nodeId: crossing.nodeId,
            progress: crossing.segmentProgress,
        })),
        { nodeId: segment.endNodeId, progress: 1 },
    ]);
    const segmentIndex: number = insertion.segments.findIndex(
        (item) => item.id === segment.id,
    );
    const pieces: readonly RoadSegment[] = createSegmentPieces(
        insertion,
        points,
        segment.id,
        segment.profile,
        segment.controlPoint === undefined
            ? undefined
            : {
                  startPoint: getRoadNode(insertion, segment.startNodeId)!
                      .point,
                  controlPoint: segment.controlPoint,
                  endPoint: getRoadNode(insertion, segment.endNodeId)!.point,
              },
    );

    insertion.segments.splice(segmentIndex, 1, ...pieces);
}

function appendInsertedSegments(
    insertion: MutableRoadInsertion,
    startNodeId: RoadNodeId | null,
    startPoint: RoadPoint,
    endNodeId: RoadNodeId | null,
    endPoint: RoadPoint,
    crossings: readonly ResolvedCrossing[],
    profile: RoadProfile,
    curve?: QuadraticCurve,
): readonly RoadSegment[] {
    const startNode: RoadNode = resolveInsertionEndpoint(
        insertion,
        startNodeId,
        startPoint,
    );
    const endNode: RoadNode = resolveInsertionEndpoint(
        insertion,
        endNodeId,
        endPoint,
    );
    const points: readonly SegmentPoint[] = deduplicateSegmentPoints([
        { nodeId: startNode.id, progress: 0 },
        ...crossings.map((crossing) => ({
            nodeId: crossing.nodeId,
            progress: crossing.candidateProgress,
        })),
        { nodeId: endNode.id, progress: 1 },
    ]);
    const firstSegmentId: RoadSegmentId = createNextSegmentId(insertion);
    const segments: readonly RoadSegment[] = createSegmentPieces(
        insertion,
        points,
        firstSegmentId,
        profile,
        curve,
    );

    insertion.segments.push(...segments);

    return segments;
}

function resolveInsertionEndpoint(
    insertion: MutableRoadInsertion,
    nodeId: RoadNodeId | null,
    point: RoadPoint,
): RoadNode {
    if (nodeId !== null) {
        const existingNode: RoadNode | undefined = insertion.nodes.find(
            (node) => node.id === nodeId,
        );

        if (existingNode !== undefined) {
            return existingNode;
        }
    }

    return getOrCreateNode(insertion, point);
}

function getOrCreateNode(
    insertion: MutableRoadInsertion,
    point: RoadPoint,
): RoadNode {
    const existingNode: RoadNode | undefined = insertion.nodes.find((node) =>
        arePointsEqual(node.point, point),
    );

    if (existingNode !== undefined) {
        return existingNode;
    }

    const node: RoadNode = {
        id: createNextId(
            'node',
            insertion.nodes.map((item) => item.id),
        ),
        point,
    };
    insertion.nodes.push(node);

    return node;
}

function getOrCreateCrossingNode(
    insertion: MutableRoadInsertion,
    point: RoadPoint,
): RoadNode {
    const nearbyNode: RoadNode | undefined = insertion.nodes.find(
        (node) =>
            calculateDistance(node.point, point) <=
            CROSSING_NODE_MERGE_DISTANCE,
    );

    return nearbyNode ?? getOrCreateNode(insertion, point);
}

function deduplicateSegmentPoints(
    points: readonly SegmentPoint[],
): readonly SegmentPoint[] {
    const sortedPoints: readonly SegmentPoint[] = [...points].sort(
        (first, second) => first.progress - second.progress,
    );

    return sortedPoints.filter(
        (point, index) =>
            index === 0 ||
            (point.nodeId !== sortedPoints[index - 1].nodeId &&
                Math.abs(point.progress - sortedPoints[index - 1].progress) >
                    GEOMETRY_EPSILON),
    );
}

function createSegmentPieces(
    insertion: MutableRoadInsertion,
    points: readonly SegmentPoint[],
    firstSegmentId: RoadSegmentId,
    profile: RoadProfile,
    curve?: QuadraticCurve,
): readonly RoadSegment[] {
    const pieces: RoadSegment[] = [];
    const curves: readonly QuadraticCurve[] =
        curve === undefined
            ? []
            : splitQuadraticCurve(
                  curve,
                  points.slice(1, -1).map((point) => point.progress),
              );

    for (let index: number = 0; index < points.length - 1; index += 1) {
        pieces.push({
            id:
                index === 0
                    ? firstSegmentId
                    : createNextSegmentId(insertion, pieces),
            startNodeId: points[index].nodeId,
            endNodeId: points[index + 1].nodeId,
            profile,
            ...(curve === undefined
                ? {}
                : { controlPoint: curves[index].controlPoint }),
        });
    }

    return pieces;
}

function createNextSegmentId(
    insertion: MutableRoadInsertion,
    pendingSegments: readonly RoadSegment[] = [],
): RoadSegmentId {
    return createNextId('segment', [
        ...insertion.segments.map((item) => item.id),
        ...pendingSegments.map((item) => item.id),
    ]);
}

interface NodeResolution {
    readonly success: true;
    readonly node: RoadNode;
    readonly isNew: boolean;
}

interface NodeResolutionFailure {
    readonly success: false;
    readonly error: 'invalid-node';
}

function resolveNode(
    network: RoadNetwork,
    nodeId: RoadNodeId | null,
    point: RoadPoint,
    reservedNodeIds: ReadonlySet<RoadNodeId>,
): NodeResolution | NodeResolutionFailure {
    if (nodeId === null) {
        return {
            success: true,
            node: {
                id: createNextId('node', [
                    ...network.nodes.map((item) => item.id),
                    ...reservedNodeIds,
                ]),
                point,
            },
            isNew: true,
        };
    }

    const existingNode: RoadNode | null = getRoadNode(network, nodeId);

    if (existingNode === null || !arePointsEqual(existingNode.point, point)) {
        return { success: false, error: 'invalid-node' };
    }

    return { success: true, node: existingNode, isNew: false };
}

function appendNewNodes(
    existingNodes: readonly RoadNode[],
    startNode: NodeResolution,
    endNode: NodeResolution,
): readonly RoadNode[] {
    const nodes: RoadNode[] = [...existingNodes];

    if (startNode.isNew) {
        nodes.push(startNode.node);
    }

    if (endNode.isNew) {
        nodes.push(endNode.node);
    }

    return nodes;
}

function hasDuplicateSegment(
    segments: readonly RoadSegment[],
    startNodeId: RoadNodeId,
    endNodeId: RoadNodeId,
): boolean {
    return segments.some(
        (segment) =>
            (segment.startNodeId === startNodeId &&
                segment.endNodeId === endNodeId) ||
            (segment.startNodeId === endNodeId &&
                segment.endNodeId === startNodeId),
    );
}

function getNeighborNodeId(
    segment: RoadSegment,
    nodeId: RoadNodeId,
): RoadNodeId | null {
    if (segment.startNodeId === nodeId) {
        return segment.endNodeId;
    }

    if (segment.endNodeId === nodeId) {
        return segment.startNodeId;
    }

    return null;
}

function createNextId(prefix: string, existingIds: readonly string[]): string {
    const ids: ReadonlySet<string> = new Set(existingIds);
    let sequence: number = 1;
    let id: string = `${prefix}-${sequence}`;

    while (ids.has(id)) {
        sequence += 1;
        id = `${prefix}-${sequence}`;
    }

    return id;
}

function arePointsEqual(
    firstPoint: RoadPoint,
    secondPoint: RoadPoint,
): boolean {
    return (
        Math.abs(firstPoint.x - secondPoint.x) <= GEOMETRY_EPSILON &&
        Math.abs(firstPoint.z - secondPoint.z) <= GEOMETRY_EPSILON
    );
}

function calculateDistance(
    firstPoint: RoadPoint,
    secondPoint: RoadPoint,
): number {
    return Math.hypot(
        secondPoint.x - firstPoint.x,
        secondPoint.z - firstPoint.z,
    );
}

function projectPointOntoSegment(
    point: RoadPoint,
    startPoint: RoadPoint,
    endPoint: RoadPoint,
): RoadPoint {
    const direction: RoadPoint = subtractPoints(endPoint, startPoint);
    const lengthSquared: number = dotProduct(direction, direction);
    const offset: RoadPoint = subtractPoints(point, startPoint);
    const progress: number = clampProgress(
        dotProduct(offset, direction) / lengthSquared,
    );

    return interpolatePoint(startPoint, endPoint, progress);
}

function calculatePointProgressOnSegment(
    point: RoadPoint,
    startPoint: RoadPoint,
    endPoint: RoadPoint,
): number | null {
    const projectedPoint: RoadPoint = projectPointOntoSegment(
        point,
        startPoint,
        endPoint,
    );

    if (!arePointsEqual(point, projectedPoint)) {
        return null;
    }

    const direction: RoadPoint = subtractPoints(endPoint, startPoint);
    const lengthSquared: number = dotProduct(direction, direction);

    return clampProgress(
        dotProduct(subtractPoints(point, startPoint), direction) /
            lengthSquared,
    );
}

function subtractPoints(
    firstPoint: RoadPoint,
    secondPoint: RoadPoint,
): RoadPoint {
    return {
        x: firstPoint.x - secondPoint.x,
        z: firstPoint.z - secondPoint.z,
    };
}

function interpolatePoint(
    startPoint: RoadPoint,
    endPoint: RoadPoint,
    progress: number,
): RoadPoint {
    return {
        x: startPoint.x + (endPoint.x - startPoint.x) * progress,
        z: startPoint.z + (endPoint.z - startPoint.z) * progress,
    };
}

function dotProduct(firstPoint: RoadPoint, secondPoint: RoadPoint): number {
    return firstPoint.x * secondPoint.x + firstPoint.z * secondPoint.z;
}

function normalizeRoadPoint(point: RoadPoint): RoadPoint {
    const length: number = Math.hypot(point.x, point.z);

    return length <= GEOMETRY_EPSILON
        ? { x: 1, z: 0 }
        : { x: point.x / length, z: point.z / length };
}

function crossProduct(firstPoint: RoadPoint, secondPoint: RoadPoint): number {
    return firstPoint.x * secondPoint.z - firstPoint.z * secondPoint.x;
}

function isProgressOnSegment(progress: number): boolean {
    return progress >= -GEOMETRY_EPSILON && progress <= 1 + GEOMETRY_EPSILON;
}

function clampProgress(progress: number): number {
    return Math.max(0, Math.min(1, progress));
}
