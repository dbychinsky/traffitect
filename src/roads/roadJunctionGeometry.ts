import {
    getRoadProfileDescriptor,
    type RoadPoint,
    type RoadProfile,
    type RoadProfileDefinition,
} from '#/roads/model';
import {
    resolveRoadSegmentPoints,
    type RoadNetwork,
    type RoadNode,
    type RoadSegment,
} from '#/roads/network';
import { createSegmentPath } from '#/roads/roadCurveGeometry';
import type {
    JunctionBoundaryArc,
    JunctionBoundaryBezier,
    JunctionBoundarySegment,
} from '#/roads/roadGeometryTypes';
import {
    calculatePolygonSignedArea,
    triangulateRoadPolygon,
} from '#/roads/roadGeometryPrimitives';
import {
    offsetPoint,
    calculateDistance,
    crossProduct,
    subtractPoints,
    isFiniteRoadPoint,
    normalizeArcAngle,
    calculateAngle,
    calculateUnitDirection,
    calculateRoadPathLength,
    getPointAtPathDistance,
} from '#/roads/roadNetworkPrimitives';

const POINT_EQUALITY_EPSILON: number = 0.000001;
const MINIMUM_JUNCTION_TRIM: number = 0.001;
const LINE_INTERSECTION_EPSILON: number = 0.0001;
const MINIMUM_CORNER_RETURN_ANGLE: number = (2 * Math.PI) / 180;
const MAXIMUM_CORNER_RETURN_ANGLE: number = Math.PI - 0.05;
const CORNER_RETURN_WIDTH_FACTOR: number = 0.4;
const MAXIMUM_JUNCTION_TRIM_WIDTH_FACTOR: number = 2;
/**
 * Two roads closer than 30 degrees to a straight line continue each other.
 */
/**
 * A road trimmed at both ends may use 40% of its length at each junction.
 * A road ending in a dead end is trimmed at one end only.
 */
const JUNCTION_TRIM_LENGTH_FACTOR: number = 0.4;
const DEAD_END_JUNCTION_TRIM_LENGTH_FACTOR: number = 0.8;
/**
 * Trim cap multipliers tried in order until a junction contour keeps every road
 * mouth as an opening.
 */
const JUNCTION_TRIM_CAP_SCALES: readonly number[] = [1, 1.5, 2, 3];
const STRAIGHT_CONTINUATION_COSINE: number = -Math.cos(Math.PI / 6);
/**
 * Identifies short road links that can visually merge nearby junctions.
 */
const COMPACT_JUNCTION_MAX_ROAD_LENGTH: number = 7;
/**
 * Keeps dense junction clusters close to their owning nodes.
 */
const COMPACT_JUNCTION_TRIM_LENGTH_FACTOR: number = 0.25;
const COMPACT_JUNCTION_TRIM_WIDTH_FACTOR: number = 0.4;
const ARC_RADIUS_EQUALITY_EPSILON: number = 0.0001;
const ARC_SAMPLE_LENGTH: number = 0.18;
const MAXIMUM_ARC_SAMPLES: number = 8;
const MAXIMUM_CORNER_RETURN_CONTROL_FACTOR: number = 3;
const MINIMUM_CORNER_RETURN_CONTROL_FACTOR: number = 0.15;

/**
 * Describes one approach whose path starts at its junction node.
 */
export interface IncidentRoad {
    readonly segmentId: string;
    readonly isCurve: boolean;
    readonly direction: RoadPoint;
    readonly length: number;
    readonly pathPoints: readonly RoadPoint[];
    readonly profile: RoadProfileDefinition;
    readonly leftBoundaryOffset: number;
    readonly rightBoundaryOffset: number;
}

interface NetworkIncidentRoad extends IncidentRoad {
    readonly profile: RoadProfile;
    /** True when the segment starts at the node, so its path leaves it. */
    readonly isStartingAtNode: boolean;
}

/**
 * Returns signed pavement boundaries oriented from a segment endpoint.
 */
export function getOrientedRoadBoundaryOffsets(
    profile: RoadProfileDefinition,
    isStartingAtNode: boolean,
): Pick<IncidentRoad, 'leftBoundaryOffset' | 'rightBoundaryOffset'> {
    const descriptor = getRoadProfileDescriptor(profile);

    return isStartingAtNode
        ? {
              leftBoundaryOffset: descriptor.leftBoundaryOffset,
              rightBoundaryOffset: descriptor.rightBoundaryOffset,
          }
        : {
              leftBoundaryOffset: -descriptor.rightBoundaryOffset,
              rightBoundaryOffset: -descriptor.leftBoundaryOffset,
          };
}

export interface MultiRoadJunction {
    readonly points: readonly RoadPoint[];
    readonly boundarySegments: readonly JunctionBoundarySegment[];
    /**
     * Marks a junction trimmed so tightly that road mouths may overlap.
     */
    readonly isCompact: boolean;
    readonly trimsBySegmentId: ReadonlyMap<string, number>;
}

interface RoadBoundaryEndpoint {
    readonly segmentId: string;
    readonly side: 'left' | 'right';
    readonly point: RoadPoint;
    readonly direction: RoadPoint;
}

interface JunctionBoundary {
    readonly points: readonly RoadPoint[];
    readonly segments: readonly JunctionBoundarySegment[];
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

        const roads: readonly IncidentRoad[] = [
            ...getIncidentRoads(network, node),
        ].sort(compareIncidentRoadAngles);
        const junction: MultiRoadJunction | null = createMultiRoadJunction(
            network,
            node,
            nodeDegrees,
            roads,
        );
        if (junction !== null) {
            junctions.set(node.id, junction);
        }
    }

    return junctions;
}

/**
 * Creates production junction geometry from roads already oriented outward.
 *
 * The road network pipeline and the deterministic geometry fixtures share
 * this entry point.
 */
export function createJunctionGeometryFromIncidentRoads(
    nodePoint: RoadPoint,
    roads: readonly IncidentRoad[],
): MultiRoadJunction | null {
    if (
        roads.length < 3 ||
        !isFiniteRoadPoint(nodePoint) ||
        roads.some((road) => !isValidIncidentRoad(nodePoint, road))
    ) {
        return null;
    }

    const orderedRoads: readonly IncidentRoad[] = [...roads].sort(
        compareIncidentRoadAngles,
    );

    for (const capScale of JUNCTION_TRIM_CAP_SCALES) {
        const junction: MultiRoadJunction | null = createJunctionWithTrims(
            nodePoint,
            orderedRoads,
            false,
            capScale,
            new Set(),
        );

        if (
            junction !== null &&
            countRoadOpenings(junction.boundarySegments) === orderedRoads.length
        ) {
            return junction;
        }
    }

    return null;
}

function isValidIncidentRoad(
    nodePoint: RoadPoint,
    road: IncidentRoad,
): boolean {
    return (
        road.pathPoints.length >= 2 &&
        road.pathPoints[0].x === nodePoint.x &&
        road.pathPoints[0].z === nodePoint.z &&
        road.length > POINT_EQUALITY_EPSILON &&
        Number.isFinite(road.length) &&
        Number.isFinite(road.leftBoundaryOffset) &&
        Number.isFinite(road.rightBoundaryOffset) &&
        isFiniteRoadPoint(road.direction) &&
        Math.abs(Math.hypot(road.direction.x, road.direction.z) - 1) <=
            POINT_EQUALITY_EPSILON &&
        road.pathPoints.every(isFiniteRoadPoint) &&
        hasDistinctPathPoints(road.pathPoints)
    );
}

function hasDistinctPathPoints(points: readonly RoadPoint[]): boolean {
    for (let index: number = 1; index < points.length; index += 1) {
        if (
            calculateDistance(points[index - 1], points[index]) <=
            POINT_EQUALITY_EPSILON
        ) {
            return false;
        }
    }

    return true;
}

function createMultiRoadJunction(
    network: RoadNetwork,
    node: RoadNode,
    nodeDegrees: ReadonlyMap<string, number>,
    roads: readonly IncidentRoad[],
): MultiRoadJunction | null {
    if (isCompactJunction(network, node, nodeDegrees, roads)) {
        return createJunctionWithTrims(node.point, roads, true, 1, new Set());
    }

    const deadEndSegmentIds: ReadonlySet<string> = findDeadEndSegmentIds(
        network,
        node,
        nodeDegrees,
        roads,
    );

    // At an acute crossing the regular trim caps can stop road mouths before
    // their edges meet. The mouths then cross and the fallback contour has no
    // road openings. The width cap is raised first; a short road that ends in
    // a dead end may then also use more of its length.
    let firstJunction: MultiRoadJunction | null = null;

    for (const relaxedSegmentIds of [new Set<string>(), deadEndSegmentIds]) {
        for (const capScale of JUNCTION_TRIM_CAP_SCALES) {
            const junction: MultiRoadJunction | null = createJunctionWithTrims(
                node.point,
                roads,
                false,
                capScale,
                relaxedSegmentIds,
            );

            if (
                junction !== null &&
                countRoadOpenings(junction.boundarySegments) === roads.length
            ) {
                return junction;
            }

            firstJunction ??= junction;
        }
    }

    return firstJunction;
}

function createJunctionWithTrims(
    nodePoint: RoadPoint,
    roads: readonly IncidentRoad[],
    compact: boolean,
    capScale: number,
    deadEndSegmentIds: ReadonlySet<string>,
): MultiRoadJunction | null {
    const trimsBySegmentId: Map<string, number> = createJunctionTrims(
        roads,
        compact,
        capScale,
        deadEndSegmentIds,
    );
    const boundaryEndpoints: readonly RoadBoundaryEndpoint[] = roads.flatMap(
        (road) => createRoadBoundaryEndpoints(road, trimsBySegmentId),
    );
    const boundary: JunctionBoundary | null = createJunctionBoundary(
        nodePoint,
        boundaryEndpoints,
    );

    return boundary === null
        ? null
        : {
              points: boundary.points,
              boundarySegments: boundary.segments,
              isCompact: compact,
              trimsBySegmentId,
          };
}

/**
 * Returns the roads whose other end is a dead end. Only this junction trims
 * them, so they may use more of their length.
 */
function findDeadEndSegmentIds(
    network: RoadNetwork,
    node: RoadNode,
    nodeDegrees: ReadonlyMap<string, number>,
    roads: readonly IncidentRoad[],
): ReadonlySet<string> {
    return new Set(
        roads
            .filter((road) => {
                const segment: RoadSegment | undefined = network.segments.find(
                    (candidate) => candidate.id === road.segmentId,
                );

                if (segment === undefined) {
                    return false;
                }

                const otherNodeId: string =
                    segment.startNodeId === node.id
                        ? segment.endNodeId
                        : segment.startNodeId;

                return (nodeDegrees.get(otherNodeId) ?? 0) <= 1;
            })
            .map((road) => road.segmentId),
    );
}

function countRoadOpenings(
    segments: readonly JunctionBoundarySegment[],
): number {
    return segments.filter(
        (segment) => segment.kind === 'line' && segment.isRoadOpening,
    ).length;
}

function isCompactJunction(
    network: RoadNetwork,
    node: RoadNode,
    nodeDegrees: ReadonlyMap<string, number>,
    roads: readonly IncidentRoad[],
): boolean {
    if ((nodeDegrees.get(node.id) ?? 0) < 4) {
        return false;
    }

    const wideRoadCount: number = roads.filter(
        (road) => getRoadProfileDescriptor(road.profile).totalLaneCount >= 4,
    ).length;

    if (wideRoadCount < 4) {
        return false;
    }

    return roads.some((road) => {
        if (
            getRoadProfileDescriptor(road.profile).totalLaneCount < 4 ||
            road.length > COMPACT_JUNCTION_MAX_ROAD_LENGTH
        ) {
            return false;
        }

        const segment: RoadSegment | undefined = network.segments.find(
            (candidate) => candidate.id === road.segmentId,
        );
        if (segment === undefined) {
            return false;
        }

        const otherNodeId: string =
            segment.startNodeId === node.id
                ? segment.endNodeId
                : segment.startNodeId;

        return (nodeDegrees.get(otherNodeId) ?? 0) >= 4;
    });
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
    compact: boolean,
    capScale: number,
    deadEndSegmentIds: ReadonlySet<string>,
): Map<string, number> {
    const maximumTrims: ReadonlyMap<string, number> = new Map(
        roads.map((road, index) => [
            road.segmentId,
            calculateMaximumJunctionTrim(
                road,
                compact,
                calculateWidestAdjacentRoadWidth(roads, index),
                capScale,
                deadEndSegmentIds.has(road.segmentId),
            ),
        ]),
    );
    const trimsBySegmentId: Map<string, number> = new Map(
        roads.map((road, index) => [
            road.segmentId,
            Math.min(
                calculateMinimumJunctionTrim(
                    Math.min(
                        getIncidentRoadWidth(road),
                        calculateWidestAdjacentRoadWidth(roads, index),
                    ),
                    road.length,
                ),
                maximumTrims.get(road.segmentId) ?? 0,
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
                maximumTrims,
            );
            updateJunctionTrim(
                trimsBySegmentId,
                secondRoad,
                intersection.secondDistance,
                maximumTrims,
            );
            updateJunctionTrimsForCornerReturn(
                trimsBySegmentId,
                firstRoad,
                secondRoad,
                intersection,
                maximumTrims,
            );
        } else {
            updateJunctionTrimsForOuterEdge(
                trimsBySegmentId,
                firstRoad,
                secondRoad,
                maximumTrims,
            );
        }
    }

    return trimsBySegmentId;
}

/**
 * Moves the mouth of a road out of a wider road that it continues at an angle.
 *
 * The edge of the wider road, extended past the node, crosses the edge of the
 * other road. A mouth before that point would leave a dent in the outer edge.
 * A crossing beyond the maximum trim belongs to an almost straight pair, which
 * an edge transition joins instead.
 */
function updateJunctionTrimsForOuterEdge(
    trimsBySegmentId: Map<string, number>,
    firstRoad: IncidentRoad,
    secondRoad: IncidentRoad,
    maximumTrims: ReadonlyMap<string, number>,
): void {
    const cornerAngle: number = calculateCounterClockwiseAngle(
        firstRoad.direction,
        secondRoad.direction,
    );
    const crossing: RoadEdgeIntersection | null =
        calculateAdjacentRoadEdgeLineIntersection(firstRoad, secondRoad);

    if (
        crossing === null ||
        cornerAngle <= Math.PI / 2 ||
        cornerAngle >= Math.PI
    ) {
        return;
    }

    for (const [road, distance] of [
        [firstRoad, crossing.firstDistance],
        [secondRoad, crossing.secondDistance],
    ] as const) {
        if (
            distance > 0 &&
            distance <= (maximumTrims.get(road.segmentId) ?? 0)
        ) {
            updateJunctionTrim(
                trimsBySegmentId,
                road,
                distance + getIncidentRoadWidth(road) / 2,
                maximumTrims,
            );
        }
    }
}

/**
 * Returns the width of the wider road next to a road in angle order.
 *
 * A wide road only needs to clear the roads next to it, so narrow neighbours
 * keep its junction trim short. A narrow road must clear a wide neighbour, so
 * the neighbour also raises its maximum trim. A neighbour that continues the
 * road almost straight on does not cross it and is ignored.
 */
function calculateWidestAdjacentRoadWidth(
    roads: readonly IncidentRoad[],
    index: number,
): number {
    const road: IncidentRoad = roads[index];
    const crossingWidths: readonly number[] = [
        roads[(index - 1 + roads.length) % roads.length],
        roads[(index + 1) % roads.length],
    ]
        .filter(
            (neighbour) =>
                neighbour.direction.x * road.direction.x +
                    neighbour.direction.z * road.direction.z >
                STRAIGHT_CONTINUATION_COSINE,
        )
        .map(getIncidentRoadWidth);

    return crossingWidths.length === 0
        ? getIncidentRoadWidth(road)
        : Math.max(...crossingWidths);
}

function updateJunctionTrimsForCornerReturn(
    trimsBySegmentId: Map<string, number>,
    firstRoad: IncidentRoad,
    secondRoad: IncidentRoad,
    intersection: RoadEdgeIntersection,
    maximumTrims: ReadonlyMap<string, number>,
): void {
    const radius: number = calculateCornerReturnRadius(
        trimsBySegmentId,
        firstRoad,
        secondRoad,
        intersection,
        maximumTrims,
    );

    if (radius <= POINT_EQUALITY_EPSILON) {
        return;
    }

    const angle: number = calculateCounterClockwiseAngle(
        firstRoad.direction,
        secondRoad.direction,
    );
    const tangentDistance: number = radius / Math.tan(angle / 2);

    updateJunctionTrim(
        trimsBySegmentId,
        firstRoad,
        intersection.firstDistance + tangentDistance,
        maximumTrims,
    );
    updateJunctionTrim(
        trimsBySegmentId,
        secondRoad,
        intersection.secondDistance + tangentDistance,
        maximumTrims,
    );
}

function calculateCornerReturnRadius(
    trimsBySegmentId: ReadonlyMap<string, number>,
    firstRoad: IncidentRoad,
    secondRoad: IncidentRoad,
    intersection: RoadEdgeIntersection,
    maximumTrims: ReadonlyMap<string, number>,
): number {
    const angle: number = calculateCounterClockwiseAngle(
        firstRoad.direction,
        secondRoad.direction,
    );

    if (
        angle <= MINIMUM_CORNER_RETURN_ANGLE ||
        angle >= MAXIMUM_CORNER_RETURN_ANGLE
    ) {
        return 0;
    }

    const tangentFactor: number = Math.tan(angle / 2);
    const firstAvailableTrim: number = Math.max(
        0,
        (maximumTrims.get(firstRoad.segmentId) ?? 0) -
            intersection.firstDistance,
    );
    const secondAvailableTrim: number = Math.max(
        0,
        (maximumTrims.get(secondRoad.segmentId) ?? 0) -
            intersection.secondDistance,
    );
    const desiredRadius: number =
        Math.min(
            getIncidentRoadWidth(firstRoad),
            getIncidentRoadWidth(secondRoad),
        ) * CORNER_RETURN_WIDTH_FACTOR;
    const currentFirstTrim: number =
        trimsBySegmentId.get(firstRoad.segmentId) ?? 0;
    const currentSecondTrim: number =
        trimsBySegmentId.get(secondRoad.segmentId) ?? 0;
    const minimumRadius: number = Math.max(
        desiredRadius,
        currentFirstTrim - intersection.firstDistance,
        currentSecondTrim - intersection.secondDistance,
    );

    return Math.min(
        minimumRadius,
        firstAvailableTrim * tangentFactor,
        secondAvailableTrim * tangentFactor,
    );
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
    return keepForwardIntersection(
        calculateAdjacentRoadEdgeLineIntersection(firstRoad, secondRoad),
    );
}

/** Returns signed distances along both roads to the crossing of their edges. */
function calculateAdjacentRoadEdgeLineIntersection(
    firstRoad: IncidentRoad,
    secondRoad: IncidentRoad,
): RoadEdgeIntersection | null {
    const firstNormal: RoadPoint = createLeftNormal(firstRoad.direction);
    const secondNormal: RoadPoint = createLeftNormal(secondRoad.direction);

    return calculateLineIntersection(
        offsetPoint(
            firstRoad.pathPoints[0],
            firstNormal,
            firstRoad.rightBoundaryOffset,
        ),
        firstRoad.direction,
        offsetPoint(
            secondRoad.pathPoints[0],
            secondNormal,
            secondRoad.leftBoundaryOffset,
        ),
        secondRoad.direction,
    );
}

function calculateForwardLineIntersection(
    firstPoint: RoadPoint,
    firstDirection: RoadPoint,
    secondPoint: RoadPoint,
    secondDirection: RoadPoint,
): RoadEdgeIntersection | null {
    return keepForwardIntersection(
        calculateLineIntersection(
            firstPoint,
            firstDirection,
            secondPoint,
            secondDirection,
        ),
    );
}

function keepForwardIntersection(
    intersection: RoadEdgeIntersection | null,
): RoadEdgeIntersection | null {
    return intersection !== null &&
        intersection.firstDistance >= -POINT_EQUALITY_EPSILON &&
        intersection.secondDistance >= -POINT_EQUALITY_EPSILON
        ? {
              firstDistance: Math.max(0, intersection.firstDistance),
              secondDistance: Math.max(0, intersection.secondDistance),
          }
        : null;
}

function calculateLineIntersection(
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

    return { firstDistance, secondDistance };
}

function updateJunctionTrim(
    trimsBySegmentId: Map<string, number>,
    road: IncidentRoad,
    requestedTrim: number,
    maximumTrims: ReadonlyMap<string, number>,
): void {
    const maximumTrim: number = maximumTrims.get(road.segmentId) ?? 0;
    const currentTrim: number =
        trimsBySegmentId.get(road.segmentId) ?? maximumTrim;
    const boundedTrim: number = Math.min(maximumTrim, requestedTrim);

    trimsBySegmentId.set(road.segmentId, Math.max(currentTrim, boundedTrim));
}

function calculateMaximumJunctionTrim(
    road: IncidentRoad,
    compact: boolean,
    widestAdjacentRoadWidth: number,
    capScale: number,
    isDeadEndRoad: boolean,
): number {
    const width: number = getIncidentRoadWidth(road);

    if (compact) {
        return Math.min(
            road.length * COMPACT_JUNCTION_TRIM_LENGTH_FACTOR,
            width * COMPACT_JUNCTION_TRIM_WIDTH_FACTOR,
        );
    }

    // A narrow road next to a wide one needs room to clear the wide road and
    // still fit a corner return.
    return Math.min(
        road.length *
            (isDeadEndRoad
                ? DEAD_END_JUNCTION_TRIM_LENGTH_FACTOR
                : JUNCTION_TRIM_LENGTH_FACTOR),
        Math.max(
            width * MAXIMUM_JUNCTION_TRIM_WIDTH_FACTOR,
            widestAdjacentRoadWidth / 2 + width,
        ) * capScale,
    );
}

function createRoadBoundaryEndpoints(
    road: IncidentRoad,
    trimsBySegmentId: ReadonlyMap<string, number>,
): readonly [RoadBoundaryEndpoint, RoadBoundaryEndpoint] {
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
    return [
        {
            segmentId: road.segmentId,
            side: 'right',
            point: offsetPoint(centrePoint, normal, road.leftBoundaryOffset),
            direction,
        },
        {
            segmentId: road.segmentId,
            side: 'left',
            point: offsetPoint(centrePoint, normal, road.rightBoundaryOffset),
            direction,
        },
    ];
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

function createRightNormal(direction: RoadPoint): RoadPoint {
    return { x: direction.z, z: -direction.x };
}

function calculateCounterClockwiseAngle(
    firstDirection: RoadPoint,
    secondDirection: RoadPoint,
): number {
    const firstAngle: number = Math.atan2(firstDirection.z, firstDirection.x);
    const secondAngle: number = Math.atan2(
        secondDirection.z,
        secondDirection.x,
    );
    const angle: number = secondAngle - firstAngle;

    return angle < 0 ? angle + Math.PI * 2 : angle;
}

function createJunctionBoundary(
    nodePoint: RoadPoint,
    boundaryEndpoints: readonly RoadBoundaryEndpoint[],
): JunctionBoundary | null {
    const roundedBoundary: JunctionBoundary =
        createRoundedJunctionBoundary(boundaryEndpoints);

    if (isValidJunctionContour(roundedBoundary.points)) {
        return roundedBoundary;
    }

    const orderedEndpoints: readonly RoadBoundaryEndpoint[] =
        sortBoundaryEndpointsAroundNode(nodePoint, boundaryEndpoints);
    const orderedPoints: readonly RoadPoint[] = deduplicateAdjacentPoints(
        orderedEndpoints.map((endpoint) => endpoint.point),
    );

    if (isValidJunctionContour(orderedPoints)) {
        return {
            points: orderedPoints,
            segments: createLineBoundarySegments(orderedEndpoints),
        };
    }

    const fallbackPoints: readonly RoadPoint[] = sortPointsAroundNode(
        nodePoint,
        boundaryEndpoints.map((endpoint) => endpoint.point),
    );

    if (isValidJunctionContour(fallbackPoints)) {
        return {
            points: fallbackPoints,
            segments: createLineBoundarySegmentsFromPoints(
                fallbackPoints,
                boundaryEndpoints,
            ),
        };
    }

    const convexFallback: readonly RoadPoint[] = createConvexHull(
        boundaryEndpoints.map((endpoint) => endpoint.point),
    );

    return isValidJunctionContour(convexFallback)
        ? {
              points: convexFallback,
              segments: createLineBoundarySegmentsFromPoints(
                  convexFallback,
                  boundaryEndpoints,
              ),
          }
        : null;
}

function sortBoundaryEndpointsAroundNode(
    nodePoint: RoadPoint,
    endpoints: readonly RoadBoundaryEndpoint[],
): readonly RoadBoundaryEndpoint[] {
    return [...endpoints].sort((first, second) => {
        const angleDifference: number =
            calculateAngle(nodePoint, first.point) -
            calculateAngle(nodePoint, second.point);

        if (Math.abs(angleDifference) > POINT_EQUALITY_EPSILON) {
            return angleDifference;
        }

        const distanceDifference: number =
            calculateDistance(nodePoint, first.point) -
            calculateDistance(nodePoint, second.point);

        if (Math.abs(distanceDifference) > POINT_EQUALITY_EPSILON) {
            return distanceDifference;
        }

        return first.segmentId === second.segmentId
            ? first.side.localeCompare(second.side)
            : first.segmentId.localeCompare(second.segmentId);
    });
}

function createRoundedJunctionBoundary(
    endpoints: readonly RoadBoundaryEndpoint[],
): JunctionBoundary {
    let segments: readonly JunctionBoundarySegment[] =
        createLineBoundarySegments(endpoints);

    for (let index: number = 0; index < endpoints.length; index += 1) {
        const start: RoadBoundaryEndpoint = endpoints[index];
        const end: RoadBoundaryEndpoint =
            endpoints[(index + 1) % endpoints.length];
        const candidate: JunctionBoundarySegment = createBoundarySegment(
            start,
            end,
        );

        if (candidate.kind === 'line') {
            continue;
        }

        const candidateSegments: readonly JunctionBoundarySegment[] =
            segments.map((segment, segmentIndex) =>
                segmentIndex === index ? candidate : segment,
            );
        const candidatePoints: readonly RoadPoint[] =
            sampleBoundarySegments(candidateSegments);

        if (isValidJunctionContour(candidatePoints)) {
            segments = candidateSegments;
        }
    }

    return {
        segments,
        points: sampleBoundarySegments(segments),
    };
}

function createBoundarySegment(
    start: RoadBoundaryEndpoint,
    end: RoadBoundaryEndpoint,
): JunctionBoundarySegment {
    const cornerReturn: JunctionBoundaryArc | null = createCornerReturn(
        start,
        end,
    );

    return (
        cornerReturn ??
        createConstrainedCornerReturn(start, end) ?? {
            kind: 'line',
            isRoadOpening: start.segmentId === end.segmentId,
            start: start.point,
            end: end.point,
        }
    );
}

function createCornerReturn(
    start: RoadBoundaryEndpoint,
    end: RoadBoundaryEndpoint,
): JunctionBoundaryArc | null {
    if (!isCornerReturnPair(start, end)) {
        return null;
    }

    const cornerAngle: number = calculateCounterClockwiseAngle(
        start.direction,
        end.direction,
    );

    if (
        cornerAngle <= MINIMUM_CORNER_RETURN_ANGLE ||
        cornerAngle >= MAXIMUM_CORNER_RETURN_ANGLE
    ) {
        return null;
    }

    const centerIntersection: RoadEdgeIntersection | null =
        calculateForwardLineIntersection(
            start.point,
            createLeftNormal(start.direction),
            end.point,
            createRightNormal(end.direction),
        );

    if (
        centerIntersection === null ||
        Math.abs(
            centerIntersection.firstDistance -
                centerIntersection.secondDistance,
        ) > ARC_RADIUS_EQUALITY_EPSILON
    ) {
        return null;
    }

    const radius: number = centerIntersection.firstDistance;

    if (radius <= POINT_EQUALITY_EPSILON) {
        return null;
    }

    return {
        kind: 'arc',
        start: start.point,
        end: end.point,
        center: offsetPoint(
            start.point,
            createLeftNormal(start.direction),
            radius,
        ),
        radius,
        clockwise: true,
        startTangent: start.direction,
        endTangent: end.direction,
    };
}

function createConstrainedCornerReturn(
    start: RoadBoundaryEndpoint,
    end: RoadBoundaryEndpoint,
): JunctionBoundaryBezier | null {
    if (!isCornerReturnPair(start, end)) {
        return null;
    }

    const cornerAngle: number = calculateCounterClockwiseAngle(
        start.direction,
        end.direction,
    );

    if (cornerAngle <= MINIMUM_CORNER_RETURN_ANGLE) {
        return null;
    }

    const tangentIntersection: RoadEdgeIntersection | null =
        calculateLineIntersection(
            start.point,
            start.direction,
            end.point,
            end.direction,
        );

    const chordLength: number = calculateDistance(start.point, end.point);
    const minimumControlDistance: number =
        chordLength * MINIMUM_CORNER_RETURN_CONTROL_FACTOR;

    // Road edges that nearly continue each other at different offsets meet far
    // along one of the roads. A curve through that point would leave the
    // junction and return as a wedge beside the road. If they meet right at a
    // mouth, the curve would turn there at once.
    if (
        cornerAngle > Math.PI / 2 &&
        (tangentIntersection === null ||
            tangentIntersection.firstDistance > -minimumControlDistance ||
            tangentIntersection.secondDistance > -minimumControlDistance)
    ) {
        return createEdgeTransition(start, end);
    }

    if (tangentIntersection === null) {
        return null;
    }

    const controlPoint: RoadPoint = offsetPoint(
        start.point,
        start.direction,
        tangentIntersection.firstDistance,
    );

    if (
        calculateDistance(start.point, controlPoint) >
            chordLength * MAXIMUM_CORNER_RETURN_CONTROL_FACTOR ||
        calculateDistance(end.point, controlPoint) >
            chordLength * MAXIMUM_CORNER_RETURN_CONTROL_FACTOR
    ) {
        return null;
    }

    const candidate: JunctionBoundaryBezier = {
        kind: 'bezier',
        start: start.point,
        control1: interpolatePoints(start.point, controlPoint, 2 / 3),
        control2: interpolatePoints(end.point, controlPoint, 2 / 3),
        end: end.point,
    };

    return isOneSidedCornerReturn(candidate) ? candidate : null;
}

/**
 * Leads one road edge into another edge that lies further in or out.
 *
 * The curve leaves both mouths towards the junction, so it never passes them.
 * Edges on one line need no curve.
 */
function createEdgeTransition(
    start: RoadBoundaryEndpoint,
    end: RoadBoundaryEndpoint,
): JunctionBoundaryBezier | null {
    const chord: RoadPoint = subtractPoints(end.point, start.point);

    if (
        [start, end].every(
            ({ direction }) =>
                Math.abs(crossProduct(chord, direction)) <=
                POINT_EQUALITY_EPSILON,
        )
    ) {
        return null;
    }

    const handleLength: number = calculateDistance(start.point, end.point) / 3;

    return {
        kind: 'bezier',
        start: start.point,
        control1: offsetPoint(start.point, start.direction, -handleLength),
        control2: offsetPoint(end.point, end.direction, -handleLength),
        end: end.point,
    };
}

function interpolatePoints(
    first: RoadPoint,
    second: RoadPoint,
    progress: number,
): RoadPoint {
    return {
        x: first.x + (second.x - first.x) * progress,
        z: first.z + (second.z - first.z) * progress,
    };
}

function isOneSidedCornerReturn(bezier: JunctionBoundaryBezier): boolean {
    const chord: RoadPoint = subtractPoints(bezier.end, bezier.start);
    const startSide: number = crossProduct(
        chord,
        subtractPoints(bezier.control1, bezier.start),
    );

    if (Math.abs(startSide) <= POINT_EQUALITY_EPSILON) {
        return false;
    }

    return sampleBezierInteriorPoints(bezier).every((point) => {
        const pointSide: number = crossProduct(
            chord,
            subtractPoints(point, bezier.start),
        );

        return startSide > 0
            ? pointSide >= -POINT_EQUALITY_EPSILON
            : pointSide <= POINT_EQUALITY_EPSILON;
    });
}

function isCornerReturnPair(
    start: RoadBoundaryEndpoint,
    end: RoadBoundaryEndpoint,
): boolean {
    return (
        start.segmentId !== end.segmentId &&
        start.side === 'left' &&
        end.side === 'right'
    );
}

function sampleBoundarySegments(
    segments: readonly JunctionBoundarySegment[],
): readonly RoadPoint[] {
    const points: RoadPoint[] = [];

    for (const segment of segments) {
        points.push(segment.start);

        if (segment.kind === 'arc') {
            points.push(...sampleArcInteriorPoints(segment));
        } else if (segment.kind === 'bezier') {
            points.push(...sampleBezierInteriorPoints(segment));
        }
    }

    return deduplicateAdjacentPoints(points);
}

function sampleBezierInteriorPoints(
    bezier: JunctionBoundaryBezier,
): readonly RoadPoint[] {
    const length: number =
        calculateDistance(bezier.start, bezier.control1) +
        calculateDistance(bezier.control1, bezier.control2) +
        calculateDistance(bezier.control2, bezier.end);
    const sampleCount: number = Math.min(
        MAXIMUM_ARC_SAMPLES,
        Math.max(2, Math.ceil(length / ARC_SAMPLE_LENGTH)),
    );
    const points: RoadPoint[] = [];

    for (let index: number = 1; index < sampleCount; index += 1) {
        const progress: number = index / sampleCount;
        const inverseProgress: number = 1 - progress;
        points.push({
            x:
                inverseProgress ** 3 * bezier.start.x +
                3 * inverseProgress ** 2 * progress * bezier.control1.x +
                3 * inverseProgress * progress ** 2 * bezier.control2.x +
                progress ** 3 * bezier.end.x,
            z:
                inverseProgress ** 3 * bezier.start.z +
                3 * inverseProgress ** 2 * progress * bezier.control1.z +
                3 * inverseProgress * progress ** 2 * bezier.control2.z +
                progress ** 3 * bezier.end.z,
        });
    }

    return points;
}

function sampleArcInteriorPoints(
    arc: JunctionBoundaryArc,
): readonly RoadPoint[] {
    const startAngle: number = calculateAngle(arc.center, arc.start);
    const endAngle: number = calculateAngle(arc.center, arc.end);
    const angleDelta: number = normalizeArcAngle(
        endAngle - startAngle,
        arc.clockwise,
    );
    const sampleCount: number = Math.min(
        MAXIMUM_ARC_SAMPLES,
        Math.max(
            2,
            Math.ceil((arc.radius * Math.abs(angleDelta)) / ARC_SAMPLE_LENGTH),
        ),
    );
    const points: RoadPoint[] = [];

    for (let index: number = 1; index < sampleCount; index += 1) {
        const angle: number = startAngle + (angleDelta * index) / sampleCount;
        points.push({
            x: arc.center.x + Math.cos(angle) * arc.radius,
            z: arc.center.z + Math.sin(angle) * arc.radius,
        });
    }

    return points;
}

/**
 * Samples one authoritative junction boundary segment, including both ends.
 */
export function sampleJunctionBoundarySegment(
    segment: JunctionBoundarySegment,
): readonly RoadPoint[] {
    return [
        segment.start,
        ...(segment.kind === 'arc'
            ? sampleArcInteriorPoints(segment)
            : segment.kind === 'bezier'
              ? sampleBezierInteriorPoints(segment)
              : []),
        segment.end,
    ];
}

function createLineBoundarySegments(
    endpoints: readonly RoadBoundaryEndpoint[],
): readonly JunctionBoundarySegment[] {
    return endpoints.map((start, index) => {
        const end: RoadBoundaryEndpoint =
            endpoints[(index + 1) % endpoints.length];

        return {
            kind: 'line',
            isRoadOpening: start.segmentId === end.segmentId,
            start: start.point,
            end: end.point,
        };
    });
}

function createLineBoundarySegmentsFromPoints(
    points: readonly RoadPoint[],
    boundaryEndpoints: readonly RoadBoundaryEndpoint[] = [],
): readonly JunctionBoundarySegment[] {
    return points.map((start, index) => {
        const end: RoadPoint = points[(index + 1) % points.length];
        const startEndpoint: RoadBoundaryEndpoint | undefined =
            findBoundaryEndpoint(start, boundaryEndpoints);
        const endEndpoint: RoadBoundaryEndpoint | undefined =
            findBoundaryEndpoint(end, boundaryEndpoints);

        return {
            kind: 'line',
            isRoadOpening:
                startEndpoint !== undefined &&
                endEndpoint !== undefined &&
                startEndpoint.segmentId === endEndpoint.segmentId,
            start,
            end,
        };
    });
}

function findBoundaryEndpoint(
    point: RoadPoint,
    endpoints: readonly RoadBoundaryEndpoint[],
): RoadBoundaryEndpoint | undefined {
    return endpoints.find((endpoint) => isSamePoint(endpoint.point, point));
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

/** Returns the smallest convex polygon around points. */
export function createConvexHull(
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

/**
 * Returns all segments incident to a network node as outward-oriented roads.
 */
export function getIncidentRoads(
    network: RoadNetwork,
    node: RoadNode,
): readonly NetworkIncidentRoad[] {
    return network.segments.flatMap((segment) => {
        const incidentRoad: NetworkIncidentRoad | null = createIncidentRoad(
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
): NetworkIncidentRoad | null {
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
    const { leftBoundaryOffset, rightBoundaryOffset } =
        getOrientedRoadBoundaryOffsets(segment.profile, isStartingAtNode);

    return {
        segmentId: segment.id,
        isCurve: segment.controlPoint !== undefined,
        direction,
        length: calculateRoadPathLength(pathPoints),
        pathPoints,
        profile: segment.profile,
        isStartingAtNode,
        leftBoundaryOffset,
        rightBoundaryOffset,
    };
}

function getIncidentRoadWidth(road: IncidentRoad): number {
    return (
        Math.abs(road.leftBoundaryOffset) + Math.abs(road.rightBoundaryOffset)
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

function isSamePoint(firstPoint: RoadPoint, secondPoint: RoadPoint): boolean {
    return (
        Math.abs(firstPoint.x - secondPoint.x) <= POINT_EQUALITY_EPSILON &&
        Math.abs(firstPoint.z - secondPoint.z) <= POINT_EQUALITY_EPSILON
    );
}
