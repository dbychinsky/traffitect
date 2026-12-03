import {
    getRoadProfileDescriptor,
    isOneWayRoadProfile,
    type RoadPoint,
    type RoadProfileDescriptor,
    type RoadProfile,
} from '#/roads/model';
import type {
    JunctionBoundarySegment,
    RoadJunctionPolygon,
    RoadRenderLayout,
} from '#/roads/roadGeometry';
import { sampleJunctionBoundarySegment } from '#/roads/roadJunctionGeometry';
import type { RoadsideTreatment } from '#/roads/roadsideTreatment';
import type { RoadMarkingStandard } from '#/roads/markings/roadMarkingStandards';
import type { Lane, LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    getLaneEndTangent,
    getLaneStartTangent,
    type LaneTangent,
} from '#/traffic/lanes/laneTangents';
import { type RoadPathPose } from '#/roads/markings/roadMarkingPathGeometry';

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
 * Identifies the semantic owner of a generated crossing.
 */
export type CrosswalkOwner =
    | {
          readonly nodeId: string;
          readonly segmentId: string;
          readonly type: 'junction';
      }
    | {
          readonly distanceAlongSegment: number;
          readonly segmentId: string;
          readonly type: 'segment';
      };

/**
 * Creates the stable semantic identity for one junction road-mouth crosswalk.
 */
export function createRoadCrosswalkId(approach: CrosswalkApproach): string {
    return `crosswalk:${approach.nodeId}:${approach.segmentId}`;
}

/**
 * Describes one semantic pedestrian crossing area.
 *
 * The crossing area is independent from the regional stripe presentation.
 * Its identity remains stable when the rendered stripe pattern changes.
 */
export interface RoadCrosswalk {
    readonly kind: 'junction' | 'segment';
    readonly owner: CrosswalkOwner;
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
    readonly distanceAlongSegment: number | null;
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
                options,
                crosswalks.map(({ polygon }) => polygon),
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
 * Creates a crosswalk perpendicular to a road path at a physical distance.
 */
export function createSegmentRoadCrosswalk(
    id: string,
    segmentId: string,
    profile: RoadProfile,
    pathPoints: readonly RoadPoint[],
    distanceAlongSegment: number,
    standard: RoadMarkingStandard,
): RoadCrosswalk | null {
    const pathLength: number = calculatePathLength(pathPoints);

    if (
        pathLength <= GEOMETRY_EPSILON ||
        distanceAlongSegment < GEOMETRY_EPSILON ||
        distanceAlongSegment > pathLength - GEOMETRY_EPSILON
    ) {
        return null;
    }

    const pose: RoadPathPose | null = getPathPoseAtDistance(
        pathPoints,
        distanceAlongSegment,
    );
    if (pose === null) {
        return null;
    }

    const crossingDepth: number = standard.crosswalk.crossingDepth;
    const crossingDirection: RoadPoint = {
        x: -pose.direction.z,
        z: pose.direction.x,
    };
    const descriptor: RoadProfileDescriptor = getRoadProfileDescriptor(profile);
    const roadEdgeOffsets: readonly [number, number] = [
        descriptor.leftBoundaryOffset,
        descriptor.rightBoundaryOffset,
    ];
    const nearEdgeDistance: number = crossingDepth / 2;
    const farEdgeDistance: number = -crossingDepth / 2;
    const crossingPolygon = createCrossingPolygon(
        {
            center: pose.point,
            crossingDepth,
            crossingDirection,
            junctionDirection: pose.direction,
            roadEdgeOffsets,
        },
        nearEdgeDistance,
    );

    return Object.freeze({
        approach: Object.freeze({ nodeId: '', segmentId }),
        center: Object.freeze(pose.point),
        crossingDirection: Object.freeze(crossingDirection),
        crossingPolygon: Object.freeze(crossingPolygon),
        distanceAlongSegment,
        farEdgeDistance,
        id,
        junctionDirection: Object.freeze(pose.direction),
        junctionId: '',
        kind: 'segment' as const,
        nearEdgeDistance,
        owner: Object.freeze({
            distanceAlongSegment,
            segmentId,
            type: 'segment' as const,
        }),
        roadEdgeOffsets: Object.freeze(roadEdgeOffsets),
        sidewalkConnections: Object.freeze([
            moveAlongDirection(
                pose.point,
                crossingDirection,
                roadEdgeOffsets[0],
            ),
            moveAlongDirection(
                pose.point,
                crossingDirection,
                roadEdgeOffsets[1],
            ),
        ] as const),
        travelDirection: Object.freeze(pose.direction),
    });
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
        .sort(compareApproachEntries)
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

function compareApproachEntries(
    first: readonly [
        string,
        { readonly incomingLanes: Lane[]; readonly outgoingLanes: Lane[] },
    ],
    second: readonly [
        string,
        { readonly incomingLanes: Lane[]; readonly outgoingLanes: Lane[] },
    ],
): number {
    const firstIsOneWay: boolean = isApproachOneWay(first[1]);
    const secondIsOneWay: boolean = isApproachOneWay(second[1]);

    if (firstIsOneWay !== secondIsOneWay) {
        return firstIsOneWay ? -1 : 1;
    }

    return first[0].localeCompare(second[0]);
}

function isApproachOneWay(approach: {
    readonly incomingLanes: readonly Lane[];
    readonly outgoingLanes: readonly Lane[];
}): boolean {
    const lane: Lane | undefined =
        approach.incomingLanes[0] ?? approach.outgoingLanes[0];

    return lane !== undefined && isOneWayRoadProfile(lane.roadProfile);
}

function createCrosswalk(
    junction: RoadJunctionPolygon,
    segmentId: string,
    incomingLanes: readonly Lane[],
    outgoingLanes: readonly Lane[],
    allLaneEndpoints: readonly ApproachLaneEndpoint[],
    options: BuildCrosswalksOptions,
    occupiedPolygons: readonly (readonly RoadPoint[])[],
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
    const { minimumStripeCount, stripeWidth, stripeGap } =
        options.standard.crosswalk;
    const minimumPaintWidth: number =
        minimumStripeCount * stripeWidth + (minimumStripeCount - 1) * stripeGap;

    if (
        roadEdgeOffsets[1] -
            roadEdgeOffsets[0] -
            2 * options.standard.edgeInset <
        minimumPaintWidth
    ) {
        return null;
    }
    const approachLanes: readonly Lane[] = [...incomingLanes, ...outgoingLanes];
    const preferredNearEdgeDistance: number =
        options.standard.crosswalk.junctionClearance + crossingDepth;
    const shortestApproachLength: number = Math.min(
        ...approachLanes.map((lane) => calculatePathLength(lane.centerline)),
    );
    // A STOP or YIELD line is placed behind the crossing, so a sign does not
    // move the crossing itself.
    const nearEdgeDistance: number | null = findNearEdgeClearOfJunction(
        {
            center,
            crossingDepth,
            crossingDirection,
            junctionBoundary: createJunctionBoundaryPolygon(junction),
            junctionClearance: options.standard.crosswalk.junctionClearance,
            junctionDirection,
            occupiedPolygons,
            roadEdgeOffsets,
        },
        preferredNearEdgeDistance,
        shortestApproachLength - options.standard.crosswalk.junctionClearance,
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

    const crossingPolygon: readonly [
        RoadPoint,
        RoadPoint,
        RoadPoint,
        RoadPoint,
    ] = createCrossingPolygon(
        {
            center,
            crossingDepth,
            crossingDirection,
            junctionDirection,
            roadEdgeOffsets,
        },
        nearEdgeDistance,
    );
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
        distanceAlongSegment: null,
        farEdgeDistance,
        id: createRoadCrosswalkId({
            nodeId: junction.nodeId,
            segmentId,
        }),
        junctionDirection: Object.freeze(junctionDirection),
        junctionId: junction.nodeId,
        kind: 'junction' as const,
        nearEdgeDistance,
        owner: Object.freeze({
            nodeId: junction.nodeId,
            segmentId,
            type: 'junction' as const,
        }),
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
        // Overlapping road mouths of a compact junction leave no opening.
        return junction.isCompact;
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
    /**
     * Minimum distance from every crossing corner to the junction boundary.
     * It equals the regular gap at a road mouth, so a perpendicular mouth keeps
     * the standard position and only a slanted one moves the crossing.
     */
    readonly junctionClearance: number;
    readonly junctionDirection: RoadPoint;
    /**
     * Crossing areas already generated at this or a neighbouring junction.
     */
    readonly occupiedPolygons: readonly (readonly RoadPoint[])[];
    readonly roadEdgeOffsets: readonly [number, number];
}

const CROSSING_CLEARANCE_SEARCH_STEP: number = 0.02;
const CROSSING_CLEARANCE_SAMPLES: number = 5;

/**
 * Moves a crossing away from the junction until it lies on the road and does
 * not overlap another crossing.
 *
 * An approach that meets the junction at an acute angle has a slanted pavement
 * boundary, so a crossing placed at the lane end can reach into the junction.
 * Two approaches with a small angle between them would also share the narrow
 * corner between their crossings.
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
        if (
            isCrossingClearOfJunction(frame, distance) &&
            !frame.occupiedPolygons.some((polygon) =>
                polygonsOverlap(
                    polygon,
                    createCrossingPolygon(frame, distance),
                ),
            )
        ) {
            return distance;
        }
    }

    return null;
}

/**
 * Returns the crossing area corners with the junction-side edge first.
 */
function createCrossingPolygon(
    frame: Pick<
        CrossingFrame,
        | 'center'
        | 'crossingDepth'
        | 'crossingDirection'
        | 'junctionDirection'
        | 'roadEdgeOffsets'
    >,
    nearEdgeDistance: number,
): readonly [RoadPoint, RoadPoint, RoadPoint, RoadPoint] {
    const nearCenter: RoadPoint = moveAlongDirection(
        frame.center,
        frame.junctionDirection,
        nearEdgeDistance,
    );
    const farCenter: RoadPoint = moveAlongDirection(
        frame.center,
        frame.junctionDirection,
        nearEdgeDistance - frame.crossingDepth,
    );

    return [
        moveAlongDirection(
            nearCenter,
            frame.crossingDirection,
            frame.roadEdgeOffsets[0],
        ),
        moveAlongDirection(
            nearCenter,
            frame.crossingDirection,
            frame.roadEdgeOffsets[1],
        ),
        moveAlongDirection(
            farCenter,
            frame.crossingDirection,
            frame.roadEdgeOffsets[1],
        ),
        moveAlongDirection(
            farCenter,
            frame.crossingDirection,
            frame.roadEdgeOffsets[0],
        ),
    ];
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
                    frame.junctionClearance - GEOMETRY_EPSILON
            ) {
                return false;
            }
        }
    }

    return true;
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

    const stripeCount: number = Math.floor(
        (usableWidth + presentation.stripeGap) /
            (presentation.stripeWidth + presentation.stripeGap),
    );

    if (stripeCount < presentation.minimumStripeCount) {
        return [];
    }

    const stripeWidth: number = presentation.stripeWidth;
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

function getPathPoseAtDistance(
    points: readonly RoadPoint[],
    targetDistance: number,
): RoadPathPose | null {
    let travelled = 0;

    for (let index = 0; index < points.length - 1; index += 1) {
        const start = points[index];
        const end = points[index + 1];
        const length = Math.hypot(end.x - start.x, end.z - start.z);

        if (length <= GEOMETRY_EPSILON) {
            continue;
        }
        if (travelled + length >= targetDistance) {
            const progress = (targetDistance - travelled) / length;
            return {
                direction: {
                    x: (end.x - start.x) / length,
                    z: (end.z - start.z) / length,
                },
                point: {
                    x: start.x + (end.x - start.x) * progress,
                    z: start.z + (end.z - start.z) * progress,
                },
            };
        }
        travelled += length;
    }

    const start = points.at(-2);
    const end = points.at(-1);
    if (start === undefined || end === undefined) {
        return null;
    }
    const length = Math.hypot(end.x - start.x, end.z - start.z);
    return length <= GEOMETRY_EPSILON
        ? null
        : {
              direction: {
                  x: (end.x - start.x) / length,
                  z: (end.z - start.z) / length,
              },
              point: end,
          };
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
