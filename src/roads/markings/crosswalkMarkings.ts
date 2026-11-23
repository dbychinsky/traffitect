import type { RoadPoint } from '#/roads/model';
import type {
    JunctionBoundarySegment,
    RoadJunctionPolygon,
    RoadRenderLayout,
} from '#/roads/roadGeometry';
import { sampleJunctionBoundarySegment } from '#/roads/roadJunctionGeometry';
import type { RoadsideTreatment } from '#/roads/roadsideTreatment';
import type { TrafficSign } from '#/roads/trafficSigns';
import type { RoadMarkingStandard } from '#/roads/markings/roadMarkingStandards';
import type { Lane, LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    createTrafficSignApproachAnchor,
    type TrafficSignApproachAnchor,
} from '#/traffic/signs/trafficSignPlacement';
import {
    getLaneEndTangent,
    getLaneStartTangent,
    type LaneTangent,
} from '#/traffic/lanes/laneTangents';

const GEOMETRY_EPSILON: number = 0.000001;
/**
 * Minimum boundary length needed for a pedestrian sidewalk corner.
 */
const MINIMUM_SIDEWALK_CORNER_LENGTH: number = 0.09;
/**
 * Prevents separate road mouths from competing for the same narrow sidewalk
 * corner.
 */
const MINIMUM_SIDEWALK_CORNER_ANGLE: number = Math.PI / 9;

/**
 * Identifies the road approach crossed by one automatic crosswalk.
 */
export interface CrosswalkApproach {
    readonly nodeId: string;
    readonly segmentId: string;
}

/**
 * Describes one semantic pedestrian crossing area.
 *
 * The crossing area is independent from the regional stripe presentation.
 * Its identity remains stable when the rendered stripe pattern changes.
 */
export interface RoadCrosswalk {
    readonly approach: CrosswalkApproach;
    readonly center: RoadPoint;
    readonly crossingDirection: RoadPoint;
    readonly crossingPolygon: readonly [
        RoadPoint,
        RoadPoint,
        RoadPoint,
        RoadPoint,
    ];
    readonly farEdgeDistance: number;
    readonly id: string;
    readonly junctionDirection: RoadPoint;
    readonly junctionId: string;
    readonly nearEdgeDistance: number;
    readonly roadEdgeOffsets: readonly [number, number];
    readonly sidewalkConnections: readonly [RoadPoint, RoadPoint] | null;
    readonly travelDirection: RoadPoint;
}

/**
 * Describes one rendered white bar derived from a semantic crosswalk.
 */
export interface CrosswalkStripeMarking {
    readonly corners: readonly [RoadPoint, RoadPoint, RoadPoint, RoadPoint];
    readonly crosswalkId: string;
    readonly id: string;
}

/**
 * Selects the inputs used to derive automatic crosswalks.
 */
export interface BuildCrosswalksOptions {
    readonly roadsideTreatment: RoadsideTreatment;
    readonly standard: RoadMarkingStandard;
    readonly trafficSigns?: readonly TrafficSign[];
}

interface ApproachLaneEndpoint {
    readonly lane: Lane;
    readonly point: RoadPoint;
}

interface ApproachCandidate {
    readonly allLaneEndpoints: readonly ApproachLaneEndpoint[];
    readonly incomingLanes: readonly Lane[];
    readonly outgoingLanes: readonly Lane[];
    readonly segmentId: string;
}

interface CrosswalkCandidate {
    readonly crosswalk: RoadCrosswalk;
    readonly polygon: readonly RoadPoint[];
}

/**
 * Builds semantic crosswalk areas for eligible multi-road junction approaches.
 *
 * Crosswalks are derived from the current lane graph and render layout.
 * No generated crosswalk is stored in the road network.
 */
export function buildRoadCrosswalks(
    layout: RoadRenderLayout,
    laneGraph: LaneGraph,
    options: BuildCrosswalksOptions,
): readonly RoadCrosswalk[] {
    if (options.roadsideTreatment !== 'sidewalk') {
        return Object.freeze([]);
    }

    const crosswalks: CrosswalkCandidate[] = [];

    for (const junction of [...layout.junctions].sort(compareJunctions)) {
        if (junction.pathPoints !== null) {
            continue;
        }

        for (const approach of createApproachCandidates(junction, laneGraph)) {
            const crosswalk: RoadCrosswalk | null = createCrosswalk(
                junction,
                approach.segmentId,
                approach.incomingLanes,
                approach.outgoingLanes,
                approach.allLaneEndpoints,
                laneGraph,
                options,
            );

            if (
                crosswalk === null ||
                !hasUsableSidewalkCorners(junction, crosswalk) ||
                hasCrosswalkOverlap(crosswalks, crosswalk)
            ) {
                continue;
            }

            crosswalks.push({
                crosswalk,
                polygon: crosswalk.crossingPolygon,
            });
        }
    }

    return Object.freeze(
        crosswalks
            .sort((first, second) =>
                first.crosswalk.id.localeCompare(second.crosswalk.id),
            )
            .map(({ crosswalk }) => crosswalk),
    );
}

/**
 * Converts semantic crossing areas to the configured continental stripe bars.
 */
export function createCrosswalkStripeMarkings(
    crosswalks: readonly RoadCrosswalk[],
    standard: RoadMarkingStandard,
): readonly CrosswalkStripeMarking[] {
    return Object.freeze(
        [...crosswalks]
            .sort((first, second) => first.id.localeCompare(second.id))
            .flatMap((crosswalk) =>
                createCrosswalkStripes(crosswalk, standard),
            ),
    );
}

function createApproachCandidates(
    junction: RoadJunctionPolygon,
    laneGraph: LaneGraph,
): readonly ApproachCandidate[] {
    const lanesBySegment: Map<
        string,
        { readonly incomingLanes: Lane[]; readonly outgoingLanes: Lane[] }
    > = new Map();

    for (const lane of laneGraph.lanes) {
        if (
            lane.endNodeId !== junction.nodeId &&
            lane.startNodeId !== junction.nodeId
        ) {
            continue;
        }

        const segmentLanes = lanesBySegment.get(lane.segmentId) ?? {
            incomingLanes: [],
            outgoingLanes: [],
        };

        if (lane.endNodeId === junction.nodeId) {
            segmentLanes.incomingLanes.push(lane);
        } else {
            segmentLanes.outgoingLanes.push(lane);
        }
        lanesBySegment.set(lane.segmentId, segmentLanes);
    }

    return [...lanesBySegment.entries()]
        .sort(([firstId], [secondId]) => firstId.localeCompare(secondId))
        .map(([segmentId, segmentLanes]) => ({
            allLaneEndpoints: laneGraph.lanes
                .filter(
                    (lane) =>
                        lane.segmentId === segmentId &&
                        (lane.startNodeId === junction.nodeId ||
                            lane.endNodeId === junction.nodeId),
                )
                .flatMap((lane) => {
                    const point: RoadPoint | undefined =
                        lane.endNodeId === junction.nodeId
                            ? lane.centerline.at(-1)
                            : lane.startNodeId === junction.nodeId
                              ? lane.centerline[0]
                              : undefined;

                    return point === undefined ? [] : [{ lane, point }];
                }),
            incomingLanes: segmentLanes.incomingLanes,
            outgoingLanes: segmentLanes.outgoingLanes,
            segmentId,
        }))
        .filter(
            ({ incomingLanes, outgoingLanes }) =>
                incomingLanes.length > 0 || outgoingLanes.length > 0,
        );
}

function createCrosswalk(
    junction: RoadJunctionPolygon,
    segmentId: string,
    incomingLanes: readonly Lane[],
    outgoingLanes: readonly Lane[],
    allLaneEndpoints: readonly ApproachLaneEndpoint[],
    laneGraph: LaneGraph,
    options: BuildCrosswalksOptions,
): RoadCrosswalk | null {
    const isIncomingApproach: boolean = incomingLanes.length > 0;
    const tangent: LaneTangent | null = isIncomingApproach
        ? averageLaneTangent(incomingLanes)
        : averageLaneStartTangent(outgoingLanes);

    if (tangent === null || allLaneEndpoints.length === 0) {
        return null;
    }

    const center: RoadPoint = averagePoints(
        allLaneEndpoints.map(({ point }) => point),
    );
    const crossingDirection: RoadPoint = {
        x: -tangent.z,
        z: tangent.x,
    };
    const junctionDirection: RoadPoint = isIncomingApproach
        ? { x: -tangent.x, z: -tangent.z }
        : tangent;
    const lateralCoordinates: readonly number[] = allLaneEndpoints.map(
        ({ point }) =>
            (point.x - center.x) * crossingDirection.x +
            (point.z - center.z) * crossingDirection.z,
    );
    const roadEdgeOffsets: readonly [number, number] = [
        Math.min(
            ...allLaneEndpoints.map(
                ({ lane }, index) => lateralCoordinates[index] - lane.width / 2,
            ),
        ),
        Math.max(
            ...allLaneEndpoints.map(
                ({ lane }, index) => lateralCoordinates[index] + lane.width / 2,
            ),
        ),
    ];
    const crossingDepth: number = options.standard.crosswalk.crossingDepth;
    const approachLanes: readonly Lane[] = [...incomingLanes, ...outgoingLanes];
    const preferredNearEdgeDistance: number = resolveNearEdgeDistance(
        junction.nodeId,
        segmentId,
        laneGraph,
        options,
    );
    const shortestApproachLength: number = Math.min(
        ...approachLanes.map((lane) => calculatePathLength(lane.centerline)),
    );
    // A traffic sign fixes the crossing position relative to its control marking.
    const nearEdgeDistance: number | null = hasTrafficSign(
        options,
        junction.nodeId,
        segmentId,
    )
        ? preferredNearEdgeDistance
        : findNearEdgeClearOfJunction(
              {
                  center,
                  crossingDepth,
                  crossingDirection,
                  junctionBoundary: createJunctionBoundaryPolygon(junction),
                  junctionDirection,
                  roadEdgeOffsets,
              },
              preferredNearEdgeDistance,
              shortestApproachLength -
                  options.standard.crosswalk.junctionClearance,
          );

    if (nearEdgeDistance === null) {
        return null;
    }

    const farEdgeDistance: number = nearEdgeDistance - crossingDepth;
    const minimumPathLength: number =
        nearEdgeDistance + options.standard.crosswalk.junctionClearance;

    if (
        !hasValidRoadEdges(roadEdgeOffsets) ||
        farEdgeDistance <
            options.standard.crosswalk.junctionClearance - GEOMETRY_EPSILON ||
        approachLanes.some(
            (lane) => calculatePathLength(lane.centerline) < minimumPathLength,
        )
    ) {
        return null;
    }

    const nearCenter: RoadPoint = moveAlongDirection(
        center,
        junctionDirection,
        nearEdgeDistance,
    );
    const farCenter: RoadPoint = moveAlongDirection(
        center,
        junctionDirection,
        farEdgeDistance,
    );
    const nearLeft: RoadPoint = moveAlongDirection(
        nearCenter,
        crossingDirection,
        roadEdgeOffsets[0],
    );
    const nearRight: RoadPoint = moveAlongDirection(
        nearCenter,
        crossingDirection,
        roadEdgeOffsets[1],
    );
    const farLeft: RoadPoint = moveAlongDirection(
        farCenter,
        crossingDirection,
        roadEdgeOffsets[0],
    );
    const farRight: RoadPoint = moveAlongDirection(
        farCenter,
        crossingDirection,
        roadEdgeOffsets[1],
    );
    const crossingPolygon: readonly [
        RoadPoint,
        RoadPoint,
        RoadPoint,
        RoadPoint,
    ] = [nearLeft, nearRight, farRight, farLeft];
    const sidewalkConnectionCenter: RoadPoint = moveAlongDirection(
        center,
        junctionDirection,
        (nearEdgeDistance + farEdgeDistance) / 2,
    );
    const sidewalkConnections: readonly [RoadPoint, RoadPoint] = [
        moveAlongDirection(
            sidewalkConnectionCenter,
            crossingDirection,
            roadEdgeOffsets[0],
        ),
        moveAlongDirection(
            sidewalkConnectionCenter,
            crossingDirection,
            roadEdgeOffsets[1],
        ),
    ];

    return Object.freeze({
        approach: Object.freeze({ nodeId: junction.nodeId, segmentId }),
        center: sidewalkConnectionCenter,
        crossingDirection: Object.freeze(crossingDirection),
        crossingPolygon: Object.freeze(crossingPolygon),
        farEdgeDistance,
        id: `crosswalk:${junction.nodeId}:${segmentId}`,
        junctionDirection: Object.freeze(junctionDirection),
        junctionId: junction.nodeId,
        nearEdgeDistance,
        roadEdgeOffsets,
        sidewalkConnections: Object.freeze(sidewalkConnections),
        travelDirection: Object.freeze(tangent),
    });
}

function hasUsableSidewalkCorners(
    junction: RoadJunctionPolygon,
    crosswalk: RoadCrosswalk,
): boolean {
    const openingIndex: number | null = findRoadOpeningIndex(
        junction,
        crosswalk,
    );

    if (openingIndex === null) {
        return false;
    }

    const boundarySegments: readonly JunctionBoundarySegment[] =
        junction.boundarySegments;
    const previousIndex: number =
        (openingIndex - 1 + boundarySegments.length) % boundarySegments.length;
    const nextIndex: number = (openingIndex + 1) % boundarySegments.length;
    return (
        hasAdequateSidewalkCornerLength(boundarySegments[previousIndex]) &&
        hasAdequateSidewalkCornerLength(boundarySegments[nextIndex]) &&
        hasAdequateApproachAngles(junction, crosswalk, openingIndex)
    );
}

function hasAdequateSidewalkCornerLength(
    segment: JunctionBoundarySegment,
): boolean {
    const length: number = calculateBoundarySegmentLength(segment);

    return (
        length <= GEOMETRY_EPSILON || length >= MINIMUM_SIDEWALK_CORNER_LENGTH
    );
}

function hasAdequateApproachAngles(
    junction: RoadJunctionPolygon,
    crosswalk: RoadCrosswalk,
    openingIndex: number,
): boolean {
    const origin: RoadPoint = moveAlongDirection(
        crosswalk.center,
        crosswalk.junctionDirection,
        -((crosswalk.nearEdgeDistance + crosswalk.farEdgeDistance) / 2),
    );
    const openingDirection: RoadPoint = crosswalk.junctionDirection;

    const result: boolean = junction.boundarySegments.every(
        (segment, index) => {
            if (segment.kind !== 'line' || !segment.isRoadOpening) {
                return true;
            }

            const otherMidpoint: RoadPoint =
                getBoundarySegmentMidpoint(segment);
            const otherDirection: RoadPoint = {
                x: otherMidpoint.x - origin.x,
                z: otherMidpoint.z - origin.z,
            };
            const otherLength: number = Math.hypot(
                otherDirection.x,
                otherDirection.z,
            );

            if (index === openingIndex || otherLength <= GEOMETRY_EPSILON) {
                return true;
            }

            return (
                Math.abs(
                    Math.atan2(
                        openingDirection.x * otherDirection.z -
                            openingDirection.z * otherDirection.x,
                        openingDirection.x * otherDirection.x +
                            openingDirection.z * otherDirection.z,
                    ),
                ) >= MINIMUM_SIDEWALK_CORNER_ANGLE
            );
        },
    );

    return result;
}

function getBoundarySegmentMidpoint(
    segment: JunctionBoundarySegment,
): RoadPoint {
    return averagePoints(sampleJunctionBoundarySegment(segment));
}

function findRoadOpeningIndex(
    junction: RoadJunctionPolygon,
    crosswalk: RoadCrosswalk,
): number | null {
    const origin: RoadPoint = moveAlongDirection(
        crosswalk.center,
        crosswalk.junctionDirection,
        -((crosswalk.nearEdgeDistance + crosswalk.farEdgeDistance) / 2),
    );
    const expectedStart: RoadPoint = moveAlongDirection(
        origin,
        crosswalk.crossingDirection,
        crosswalk.roadEdgeOffsets[0],
    );
    const expectedEnd: RoadPoint = moveAlongDirection(
        origin,
        crosswalk.crossingDirection,
        crosswalk.roadEdgeOffsets[1],
    );
    let nearestIndex: number | null = null;
    let nearestScore: number = Number.POSITIVE_INFINITY;

    junction.boundarySegments.forEach((segment, index) => {
        if (segment.kind !== 'line' || !segment.isRoadOpening) {
            return;
        }

        const score: number =
            distanceToSegment(expectedStart, segment.start, segment.end) +
            distanceToSegment(expectedEnd, segment.start, segment.end);

        if (score < nearestScore) {
            nearestIndex = index;
            nearestScore = score;
        }
    });

    return nearestIndex;
}

function calculateBoundarySegmentLength(
    segment: JunctionBoundarySegment,
): number {
    return calculatePathLength(sampleJunctionBoundarySegment(segment));
}

function distanceToSegment(
    point: RoadPoint,
    start: RoadPoint,
    end: RoadPoint,
): number {
    const dx: number = end.x - start.x;
    const dz: number = end.z - start.z;
    const lengthSquared: number = dx * dx + dz * dz;
    const progress: number =
        lengthSquared <= GEOMETRY_EPSILON
            ? 0
            : Math.max(
                  0,
                  Math.min(
                      1,
                      ((point.x - start.x) * dx + (point.z - start.z) * dz) /
                          lengthSquared,
                  ),
              );

    return Math.hypot(
        point.x - start.x - progress * dx,
        point.z - start.z - progress * dz,
    );
}

interface CrossingFrame {
    readonly center: RoadPoint;
    readonly crossingDepth: number;
    readonly crossingDirection: RoadPoint;
    readonly junctionBoundary: readonly RoadPoint[];
    readonly junctionDirection: RoadPoint;
    readonly roadEdgeOffsets: readonly [number, number];
}

const CROSSING_CLEARANCE_SEARCH_STEP: number = 0.02;
/**
 * Keeps a crossing visibly on the road instead of touching a slanted junction
 * boundary.
 */
const CROSSING_JUNCTION_MARGIN: number = 0.1;
const CROSSING_CLEARANCE_SAMPLES: number = 5;

function hasTrafficSign(
    options: BuildCrosswalksOptions,
    nodeId: string,
    segmentId: string,
): boolean {
    return (
        options.trafficSigns?.some(
            (candidate) =>
                candidate.nodeId === nodeId &&
                candidate.segmentId === segmentId,
        ) ?? false
    );
}

/**
 * Moves a crossing away from the junction until it lies on the road.
 *
 * An approach that meets the junction at an acute angle has a slanted pavement
 * boundary, so a crossing placed at the lane end can reach into the junction.
 * The search returns null when the crossing does not fit before the limit.
 */
function findNearEdgeClearOfJunction(
    frame: CrossingFrame,
    preferredNearEdgeDistance: number,
    maximumNearEdgeDistance: number,
): number | null {
    for (
        let distance: number = preferredNearEdgeDistance;
        distance <= maximumNearEdgeDistance + GEOMETRY_EPSILON;
        distance += CROSSING_CLEARANCE_SEARCH_STEP
    ) {
        if (isCrossingClearOfJunction(frame, distance)) {
            return distance;
        }
    }

    return null;
}

/**
 * Returns the junction pavement boundary including sampled arcs and curves.
 */
function createJunctionBoundaryPolygon(
    junction: RoadJunctionPolygon,
): readonly RoadPoint[] {
    return junction.boundarySegments.length === 0
        ? junction.points
        : junction.boundarySegments.flatMap((segment) =>
              sampleJunctionBoundarySegment(segment).slice(0, -1),
          );
}

function calculateDistanceToPolygon(
    point: RoadPoint,
    polygon: readonly RoadPoint[],
): number {
    let nearestDistance: number = Number.POSITIVE_INFINITY;

    for (let index: number = 0; index < polygon.length; index += 1) {
        const start: RoadPoint = polygon[index];
        const end: RoadPoint = polygon[(index + 1) % polygon.length];
        const dx: number = end.x - start.x;
        const dz: number = end.z - start.z;
        const lengthSquared: number = dx * dx + dz * dz;
        const progress: number =
            lengthSquared <= GEOMETRY_EPSILON
                ? 0
                : Math.max(
                      0,
                      Math.min(
                          1,
                          ((point.x - start.x) * dx +
                              (point.z - start.z) * dz) /
                              lengthSquared,
                      ),
                  );

        nearestDistance = Math.min(
            nearestDistance,
            Math.hypot(
                point.x - start.x - progress * dx,
                point.z - start.z - progress * dz,
            ),
        );
    }

    return nearestDistance;
}

function isCrossingClearOfJunction(
    frame: CrossingFrame,
    nearEdgeDistance: number,
): boolean {
    if (frame.junctionBoundary.length < 3) {
        return true;
    }

    for (let depthIndex: number = 0; depthIndex < 2; depthIndex += 1) {
        const distance: number =
            nearEdgeDistance - frame.crossingDepth * depthIndex;
        const rowCenter: RoadPoint = moveAlongDirection(
            frame.center,
            frame.junctionDirection,
            distance,
        );

        for (
            let sample: number = 0;
            sample < CROSSING_CLEARANCE_SAMPLES;
            sample += 1
        ) {
            const lateral: number =
                frame.roadEdgeOffsets[0] +
                ((frame.roadEdgeOffsets[1] - frame.roadEdgeOffsets[0]) *
                    sample) /
                    (CROSSING_CLEARANCE_SAMPLES - 1);
            const point: RoadPoint = moveAlongDirection(
                rowCenter,
                frame.crossingDirection,
                lateral,
            );

            if (
                isPointInsidePolygon(point, frame.junctionBoundary) ||
                calculateDistanceToPolygon(point, frame.junctionBoundary) <
                    CROSSING_JUNCTION_MARGIN
            ) {
                return false;
            }
        }
    }

    return true;
}

function resolveNearEdgeDistance(
    nodeId: string,
    segmentId: string,
    laneGraph: LaneGraph,
    options: BuildCrosswalksOptions,
): number {
    const defaultNearEdgeDistance: number =
        options.standard.crosswalk.junctionClearance +
        options.standard.crosswalk.crossingDepth;
    const sign: TrafficSign | undefined = options.trafficSigns?.find(
        (candidate) =>
            candidate.nodeId === nodeId && candidate.segmentId === segmentId,
    );

    if (sign === undefined) {
        return defaultNearEdgeDistance;
    }

    const anchor: TrafficSignApproachAnchor | null =
        createTrafficSignApproachAnchor(laneGraph, sign);

    if (anchor === null) {
        return defaultNearEdgeDistance;
    }

    const nearestControlDistance: number =
        Math.min(...anchor.lanes.map((lane) => lane.distanceFromLaneEnd)) -
        (sign.type === 'yield'
            ? options.standard.trafficControl.yieldTriangleHeight / 2
            : 0);

    return Math.min(
        defaultNearEdgeDistance,
        nearestControlDistance - options.standard.crosswalk.controlMarkingGap,
    );
}

function createCrosswalkStripes(
    crosswalk: RoadCrosswalk,
    standard: RoadMarkingStandard,
): readonly CrosswalkStripeMarking[] {
    const presentation = standard.crosswalk;
    const usableLeft: number =
        crosswalk.roadEdgeOffsets[0] + standard.edgeInset;
    const usableRight: number =
        crosswalk.roadEdgeOffsets[1] - standard.edgeInset;
    const usableWidth: number = usableRight - usableLeft;

    if (usableWidth <= GEOMETRY_EPSILON) {
        return [];
    }

    const stripeCount: number = Math.max(
        1,
        Math.floor(
            (usableWidth + presentation.stripeGap) /
                (presentation.stripeWidth + presentation.stripeGap),
        ),
    );
    const stripeWidth: number = Math.min(
        presentation.stripeWidth,
        usableWidth / stripeCount,
    );
    const rowWidth: number =
        stripeCount * stripeWidth + (stripeCount - 1) * presentation.stripeGap;
    const rowStart: number = (usableLeft + usableRight - rowWidth) / 2;
    const nearCenter: RoadPoint = moveAlongDirection(
        crosswalk.center,
        crosswalk.junctionDirection,
        crosswalk.nearEdgeDistance -
            (crosswalk.nearEdgeDistance + crosswalk.farEdgeDistance) / 2,
    );
    const farCenter: RoadPoint = moveAlongDirection(
        crosswalk.center,
        crosswalk.junctionDirection,
        crosswalk.farEdgeDistance -
            (crosswalk.nearEdgeDistance + crosswalk.farEdgeDistance) / 2,
    );

    return Object.freeze(
        Array.from({ length: stripeCount }, (_, index) => {
            const startOffset: number =
                rowStart + index * (stripeWidth + presentation.stripeGap);
            const endOffset: number = startOffset + stripeWidth;
            const nearStart: RoadPoint = moveAlongDirection(
                nearCenter,
                crosswalk.crossingDirection,
                startOffset,
            );
            const nearEnd: RoadPoint = moveAlongDirection(
                nearCenter,
                crosswalk.crossingDirection,
                endOffset,
            );
            const farStart: RoadPoint = moveAlongDirection(
                farCenter,
                crosswalk.crossingDirection,
                startOffset,
            );
            const farEnd: RoadPoint = moveAlongDirection(
                farCenter,
                crosswalk.crossingDirection,
                endOffset,
            );
            const corners: readonly [
                RoadPoint,
                RoadPoint,
                RoadPoint,
                RoadPoint,
            ] = [nearStart, nearEnd, farEnd, farStart];

            return Object.freeze({
                corners: Object.freeze(corners),
                crosswalkId: crosswalk.id,
                id: `${crosswalk.id}:stripe:${index}`,
            });
        }),
    );
}

function averageLaneTangent(lanes: readonly Lane[]): LaneTangent | null {
    const tangents: readonly LaneTangent[] = lanes.flatMap((lane) => {
        const tangent: LaneTangent | null = getLaneEndTangent(lane);
        return tangent === null ? [] : [tangent];
    });

    return averageTangents(tangents);
}

function averageLaneStartTangent(lanes: readonly Lane[]): LaneTangent | null {
    const tangents: readonly LaneTangent[] = lanes.flatMap((lane) => {
        const tangent: LaneTangent | null = getLaneStartTangent(lane);
        return tangent === null ? [] : [tangent];
    });

    return averageTangents(tangents);
}

function averageTangents(tangents: readonly LaneTangent[]): LaneTangent | null {
    if (tangents.length === 0) {
        return null;
    }

    const x: number = tangents.reduce((sum, tangent) => sum + tangent.x, 0);
    const z: number = tangents.reduce((sum, tangent) => sum + tangent.z, 0);
    const length: number = Math.hypot(x, z);

    return length <= GEOMETRY_EPSILON ? null : { x: x / length, z: z / length };
}

function averagePoints(points: readonly RoadPoint[]): RoadPoint {
    return {
        x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
        z: points.reduce((sum, point) => sum + point.z, 0) / points.length,
    };
}

function calculatePathLength(points: readonly RoadPoint[]): number {
    let length: number = 0;

    for (let index: number = 1; index < points.length; index += 1) {
        length += Math.hypot(
            points[index].x - points[index - 1].x,
            points[index].z - points[index - 1].z,
        );
    }

    return length;
}

function hasValidRoadEdges(edges: readonly [number, number]): boolean {
    return (
        edges.every(Number.isFinite) && edges[1] - edges[0] > GEOMETRY_EPSILON
    );
}

function moveAlongDirection(
    point: RoadPoint,
    direction: RoadPoint,
    distance: number,
): RoadPoint {
    return {
        x: point.x + direction.x * distance,
        z: point.z + direction.z * distance,
    };
}

function hasCrosswalkOverlap(
    candidates: readonly CrosswalkCandidate[],
    crosswalk: RoadCrosswalk,
): boolean {
    return candidates.some((candidate) =>
        polygonsOverlap(candidate.polygon, crosswalk.crossingPolygon),
    );
}

function polygonsOverlap(
    first: readonly RoadPoint[],
    second: readonly RoadPoint[],
): boolean {
    for (
        let firstIndex: number = 0;
        firstIndex < first.length;
        firstIndex += 1
    ) {
        const firstStart: RoadPoint = first[firstIndex];
        const firstEnd: RoadPoint = first[(firstIndex + 1) % first.length];

        for (
            let secondIndex: number = 0;
            secondIndex < second.length;
            secondIndex += 1
        ) {
            if (
                hasProperSegmentIntersection(
                    firstStart,
                    firstEnd,
                    second[secondIndex],
                    second[(secondIndex + 1) % second.length],
                )
            ) {
                return true;
            }
        }
    }

    return (
        isPointInsidePolygon(first[0], second) ||
        isPointInsidePolygon(second[0], first)
    );
}

function hasProperSegmentIntersection(
    firstStart: RoadPoint,
    firstEnd: RoadPoint,
    secondStart: RoadPoint,
    secondEnd: RoadPoint,
): boolean {
    const firstDirection: RoadPoint = {
        x: firstEnd.x - firstStart.x,
        z: firstEnd.z - firstStart.z,
    };
    const secondDirection: RoadPoint = {
        x: secondEnd.x - secondStart.x,
        z: secondEnd.z - secondStart.z,
    };
    const denominator: number =
        firstDirection.x * secondDirection.z -
        firstDirection.z * secondDirection.x;

    if (Math.abs(denominator) <= GEOMETRY_EPSILON) {
        return false;
    }

    const offset: RoadPoint = {
        x: secondStart.x - firstStart.x,
        z: secondStart.z - firstStart.z,
    };
    const firstProgress: number =
        (offset.x * secondDirection.z - offset.z * secondDirection.x) /
        denominator;
    const secondProgress: number =
        (offset.x * firstDirection.z - offset.z * firstDirection.x) /
        denominator;

    return (
        firstProgress > GEOMETRY_EPSILON &&
        firstProgress < 1 - GEOMETRY_EPSILON &&
        secondProgress > GEOMETRY_EPSILON &&
        secondProgress < 1 - GEOMETRY_EPSILON
    );
}

function isPointInsidePolygon(
    point: RoadPoint,
    polygon: readonly RoadPoint[],
): boolean {
    let isInside: boolean = false;

    for (
        let index: number = 0, previousIndex = polygon.length - 1;
        index < polygon.length;
        previousIndex = index, index += 1
    ) {
        const current: RoadPoint = polygon[index];
        const previous: RoadPoint = polygon[previousIndex];
        const intersects: boolean =
            current.z > point.z !== previous.z > point.z &&
            point.x <
                ((previous.x - current.x) * (point.z - current.z)) /
                    (previous.z - current.z) +
                    current.x;

        if (intersects) {
            isInside = !isInside;
        }
    }

    return isInside;
}

function compareJunctions(
    first: RoadJunctionPolygon,
    second: RoadJunctionPolygon,
): number {
    return first.nodeId.localeCompare(second.nodeId);
}
