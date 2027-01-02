import {
    canAppendRoadPoint,
    getRoadMaximumPavementOffset,
    getRoadProfileDescriptor,
    type RoadNodeId,
    type RoadPoint,
    type RoadProfile,
    type RoadSegmentId,
} from '#/roads/model';
import {
    projectPointOntoCurve,
    splitQuadraticCurve,
    type QuadraticCurve,
    type SegmentCrossing,
} from '#/roads/roadCurveIntersections';
import {
    calculateRoadDistanceAtProgress,
    calculateRoadSegmentPathLength,
    getRetainedRoadRange,
    getRoadProgressAtDistance,
    getRoadSegmentDirection,
    getRoadSegmentPointAtProgress,
    getQuadraticCurveSubcurve,
    projectPointOntoRoadSegment,
} from '#/roads/roadNetworkPathGeometry';
import {
    collectCurvedRoadCrossings,
    collectSegmentCrossings,
    hasCollinearRoadOverlap,
    hasCurvedRoadOverlap,
} from '#/roads/roadNetworkCrossings';
import {
    calculateDistance,
    isSamePoint,
    projectPointOntoSegment,
    ROAD_GEOMETRY_EPSILON as GEOMETRY_EPSILON,
} from '#/roads/roadNetworkPrimitives';
import {
    createTrafficSignId,
    getTrafficSigns,
    pruneTrafficSigns,
    type TrafficSign,
} from '#/roads/trafficSigns';
import {
    pruneRoadMarkingConfiguration,
    remapMarkingsForJoinedSegments,
    remapSegmentCrosswalksForRetainedSegment,
    remapSegmentCrosswalksForSplitSegment,
    remapLongitudinalMarkingsForSplitSegment,
    remapPavementWordsForSplitSegment,
    remapCrosswalkOverridesForSplitSegment,
    type RoadMarkingConfiguration,
} from '#/roads/markings/roadMarkingConfiguration';
import { getKeptSegmentData, joinRoadSegments } from '#/roads/roadSegmentJoin';
import { getSidewalkTypeData, type SidewalkType } from '#/roads/sidewalkTypes';
import { remapTrafficSignalsForReplacedSegment } from '#/roads/trafficSignalRemap';
import type { JunctionTrafficSignalController } from '#/traffic/signals/trafficSignalProgram';

/**
 * Describes a junction or an end of roads at a fixed position.
 */
export interface RoadNode {
    readonly id: RoadNodeId;
    readonly point: RoadPoint;
}

/**
 * Connects two road nodes, straight or curved through a control point.
 */
export interface RoadSegment {
    readonly id: RoadSegmentId;
    readonly startNodeId: RoadNodeId;
    readonly endNodeId: RoadNodeId;
    readonly profile: RoadProfile;
    readonly controlPoint?: RoadPoint;
    /** The segment belongs to the paved turning area of a dead end. */
    readonly isTurningCircle?: true;
    /** Posted limit in miles per hour. Without it, the profile sets one. */
    readonly speedLimit?: number;
    /** Sidewalk on both sides. Without it, the road has an urban sidewalk. */
    readonly sidewalkType?: SidewalkType;
}

/**
 * Contains all nodes and segments of the road system.
 */
export interface RoadNetwork {
    readonly markingConfiguration?: RoadMarkingConfiguration;
    readonly nodes: readonly RoadNode[];
    readonly segments: readonly RoadSegment[];
    readonly trafficSignalControllers?: readonly JunctionTrafficSignalController[];
    readonly trafficSigns?: readonly TrafficSign[];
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

/**
 * Describes the closest point of a network segment to a scene pointer.
 */
export interface RoadSegmentHit {
    readonly segmentId: RoadSegmentId;
    readonly point: RoadPoint;
    readonly progress: number;
    readonly distance: number;
}

/**
 * Reports a removed road section or the reason why the removal failed.
 */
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

/**
 * Reports a road section with a new profile or the reason why nothing changed.
 */
export type ChangeRoadSectionResult =
    | {
          readonly success: true;
          readonly network: RoadNetwork;
          /** The road that contains the changed section. */
          readonly segment: RoadSegment;
      }
    | {
          readonly success: false;
          readonly error: 'invalid-segment' | 'same-profile';
      };

/**
 * Names the reasons why a road cannot be added to the network.
 */
export type RoadNetworkError =
    'duplicate-segment' | 'invalid-node' | 'zero-length-segment';

/**
 * Reports an added road segment or the reason why adding it failed.
 */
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

/**
 * Result of inserting a segment and splitting every segment it crosses.
 */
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

/**
 * A curved insertion uses the same atomic result contract as a straight one.
 */
export type InsertCurvedRoadSegmentResult = InsertRoadSegmentResult;

/**
 * Distance within which a road endpoint snaps to an existing node.
 */
export const ROAD_ENDPOINT_SNAP_DISTANCE: number = 0.65;
/**
 * Distance within which a crossing merges into an existing node.
 */
export const ROAD_NODE_SNAP_DISTANCE: number = 0.85;
/**
 * The direction magnet reaches this far from the paved edge of a road.
 */
export const ROAD_DIRECTION_SNAP_DISTANCE: number = 4;
/**
 * Length of road that one removal action deletes, in scene metres.
 */
export const DEFAULT_ROAD_DELETION_LENGTH: number = 6;
/**
 * Safety limit for the length of road that one removal may delete.
 */
export const MAX_ROAD_DELETION_LENGTH: number = 6;

const CROSSING_NODE_MERGE_DISTANCE: number = ROAD_NODE_SNAP_DISTANCE;

/**
 * Creates an empty road network.
 */
export function createRoadNetwork(): RoadNetwork {
    return { nodes: [], segments: [], trafficSigns: [] };
}

/**
 * Adds one road segment between two points without splitting crossed roads.
 */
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

/**
 * Adds a curved road segment whose endpoints can share existing network nodes.
 */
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
    sidewalkType?: SidewalkType,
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
    if (hasCurvedRoadOverlap(network.nodes, network.segments, curve)) {
        return { success: false, error: 'duplicate-segment' };
    }
    const insertion: MutableRoadInsertion = createMutableRoadInsertion(network);
    const crossings: readonly ResolvedCrossing[] = resolveCrossingNodes(
        insertion,
        collectCurvedRoadCrossings(network.nodes, network.segments, curve),
    );
    splitCrossedSegments(insertion, crossings);
    const segments: readonly RoadSegment[] = appendInsertedSegments(
        insertion,
        startNodeId,
        startPoint,
        endNodeId,
        endPoint,
        crossings,
        { profile, sidewalkType },
        curve,
    );
    return {
        success: true,
        network: createNetworkFromInsertion(insertion),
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
    const startNode: NodeResolution | NodeResolutionFailure = resolveNode(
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

    const endNode: NodeResolution | NodeResolutionFailure = resolveNode(
        network,
        endNodeId,
        endPoint,
        reservedNodeIds,
    );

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
            ...network,
            nodes,
            segments: [...network.segments, segment],
            trafficSigns: getTrafficSigns(network),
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
    sidewalkType?: SidewalkType,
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
        network.nodes,
        network.segments,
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
        { profile, sidewalkType },
    );

    return {
        success: true,
        network: createNetworkFromInsertion(insertion),
        segments: insertedSegments,
    };
}

/**
 * Finds the road node closest to a point within a maximum distance.
 */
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

/**
 * Finds the nearest endpoint or projected point inside a road segment.
 */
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
            maxDistance + getRoadMaximumPavementOffset(segment.profile);

        if (distance < nearestDistance && distance <= segmentSnapDistance) {
            nearestConnection = { point: projectedPoint, nodeId: null };
            nearestDistance = distance;
        }
    }

    // The pointer can be far from a junction at the edge of a wide road while
    // the road axis point is right next to it.
    const projectedNode: RoadNode | null =
        nearestConnection === null
            ? null
            : findNearestRoadNode(
                  network,
                  nearestConnection.point,
                  CROSSING_NODE_MERGE_DISTANCE,
              );

    return projectedNode === null
        ? nearestConnection
        : { point: projectedNode.point, nodeId: projectedNode.id };
}

/**
 * Returns the node with the given ID, or null when it does not exist.
 */
export function getRoadNode(
    network: RoadNetwork,
    nodeId: RoadNodeId,
): RoadNode | null {
    return network.nodes.find((node) => node.id === nodeId) ?? null;
}

/**
 * Returns the start and end points of a segment, or null when a node is
 * missing.
 */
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
        ...getKeptSegmentData(segment),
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

/**
 * Returns the IDs of all nodes that a node reaches through road segments.
 */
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

/**
 * Returns the width of the shoulder beside the outer lane of a road segment.
 */
export function getSegmentShoulderWidth(
    network: RoadNetwork,
    segmentId: RoadSegmentId,
): number {
    const segment: RoadSegment | undefined = network.segments.find(
        ({ id }) => id === segmentId,
    );

    return segment === undefined
        ? 0
        : getRoadProfileDescriptor(segment.profile).shoulderWidth;
}

/**
 * Finds the nearest paved segment and its parametric position.
 */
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

        const projection: {
            readonly point: RoadPoint;
            readonly progress: number;
        } = projectPointOntoRoadSegment(segment, points, pointerPoint);
        const distance: number = calculateDistance(
            pointerPoint,
            projection.point,
        );
        const segmentSnapDistance: number =
            maxDistance + getRoadMaximumPavementOffset(segment.profile);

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

/**
 * Finds the direction of the nearest nearby road for parallel construction.
 */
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

/**
 * Returns the local tangent for an already selected road projection.
 */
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

/** Length of road that one change of the profile covers, in scene metres. */
export const ROAD_CHANGE_LENGTH: number = 8;
/** A shorter rest has no room for a smooth change of the width. */
const MINIMUM_UNCHANGED_LENGTH: number = 5;

/**
 * Returns the section around a point that a change of the profile covers, as
 * progress along the road.
 *
 * The section reaches to the end of the road when only a short rest would
 * remain there.
 */
export function getRoadChangeRange(
    segment: RoadSegment,
    points: readonly [RoadPoint, RoadPoint],
    progress: number,
): readonly [start: number, end: number] {
    const length: number = calculateRoadSegmentPathLength(segment, points);
    const center: number = calculateRoadDistanceAtProgress(
        segment,
        points,
        progress,
    );
    const start: number = Math.max(
        0,
        Math.min(center - ROAD_CHANGE_LENGTH / 2, length - ROAD_CHANGE_LENGTH),
    );
    const end: number = Math.min(length, start + ROAD_CHANGE_LENGTH);

    return [
        start < MINIMUM_UNCHANGED_LENGTH
            ? 0
            : getRoadProgressAtDistance(segment, points, start),
        length - end < MINIMUM_UNCHANGED_LENGTH
            ? 1
            : getRoadProgressAtDistance(segment, points, end),
    ];
}

/**
 * Returns the centre line of the section that a change of the profile covers.
 */
export function createRoadChangePath(
    network: RoadNetwork,
    hit: Pick<RoadSegmentHit, 'progress' | 'segmentId'>,
): readonly RoadPoint[] | null {
    const segment: RoadSegment | undefined = network.segments.find(
        ({ id }) => id === hit.segmentId,
    );
    const points: readonly [RoadPoint, RoadPoint] | null =
        segment === undefined
            ? null
            : resolveRoadSegmentPoints(network, segment);
    if (segment === undefined || points === null) return null;

    return createRoadRangePath(
        segment,
        points,
        getRoadChangeRange(segment, points, hit.progress),
    );
}

/** Returns the centre line of a part of a road. */
export function createRoadRangePath(
    segment: RoadSegment,
    points: readonly [RoadPoint, RoadPoint],
    [start, end]: readonly [start: number, end: number],
): readonly RoadPoint[] {
    const intervals: number = segment.controlPoint === undefined ? 1 : 24;

    return Array.from({ length: intervals + 1 }, (_, index) =>
        getRoadSegmentPointAtProgress(
            segment,
            points,
            start + ((end - start) * index) / intervals,
        ),
    );
}

/**
 * Gives a section of a road another profile. The rest of the road keeps its
 * profile, and a neighbour with the new profile becomes one road with it.
 */
export function changeRoadSectionProfile(
    network: RoadNetwork,
    segmentId: RoadSegmentId,
    pointerPoint: RoadPoint,
    profile: RoadProfile,
): ChangeRoadSectionResult {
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

    return changeRoadRangeProfile(
        network,
        segmentId,
        getRoadChangeRange(
            segment,
            points,
            projectPointOntoRoadSegment(segment, points, pointerPoint).progress,
        ),
        profile,
    );
}

/** Gives the part of a road between two progress values another profile. */
export function changeRoadRangeProfile(
    network: RoadNetwork,
    segmentId: RoadSegmentId,
    range: readonly [start: number, end: number],
    profile: RoadProfile,
): ChangeRoadSectionResult {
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
    if (segment.profile === profile) {
        return { success: false, error: 'same-profile' };
    }

    const insertion: MutableRoadInsertion = createMutableRoadInsertion(network);
    const [startNodeId, endNodeId] = range.map(
        (progress, index) =>
            resolveProgressNode(
                insertion,
                index === 0 ? segment.startNodeId : segment.endNodeId,
                getRoadSegmentPointAtProgress(segment, points, progress),
                progress,
            ).id,
    );
    const splits = [startNodeId, endNodeId]
        .map((nodeId, index) => ({
            nodeId,
            segmentProgress: range[index],
        }))
        .filter(
            ({ segmentProgress }) => segmentProgress > 0 && segmentProgress < 1,
        );
    if (splits.length > 0) {
        replaceSegmentWithPieces(insertion, segment, splits);
    }

    const section: RoadSegment = insertion.segments.find(
        (item) =>
            item.startNodeId === startNodeId &&
            item.endNodeId === endNodeId &&
            item.profile === segment.profile,
    )!;
    removeSegmentFromInsertion(insertion, section.id, { ...section, profile });
    joinSplitSegments(insertion, section);
    const changedNetwork: RoadNetwork = createNetworkFromInsertion(insertion);
    const changedId: RoadSegmentId | undefined = findNearestRoadSegment(
        changedNetwork,
        getRoadSegmentPointAtProgress(
            segment,
            points,
            (range[0] + range[1]) / 2,
        ),
    )?.segmentId;

    return {
        success: true,
        network: changedNetwork,
        segment: changedNetwork.segments.find(({ id }) => id === changedId)!,
    };
}

/**
 * Removes a fixed-length section from a segment toward its nearest node.
 */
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

    const projection: { readonly point: RoadPoint; readonly progress: number } =
        projectPointOntoRoadSegment(segment, points, pointerPoint);
    const pathLength: number = calculateRoadSegmentPathLength(segment, points);
    const deletionLimit: number = Math.min(
        Math.max(0, requestedLength),
        MAX_ROAD_DELETION_LENGTH,
    );

    if (pathLength <= deletionLimit + GEOMETRY_EPSILON) {
        const insertion: MutableRoadInsertion =
            createMutableRoadInsertion(network);
        removeSegmentFromInsertion(insertion, segmentId);
        joinSplitSegments(insertion, segment);
        pruneOrphanNodes(insertion);

        return {
            success: true,
            network: createNetworkFromInsertion(insertion),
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
    const isRemovingTowardStart: boolean =
        projection.progress >= 1 - GEOMETRY_EPSILON ||
        (projection.progress > GEOMETRY_EPSILON &&
            distanceToStart <= distanceToEnd);
    const availableLength: number = isRemovingTowardStart
        ? distanceToStart
        : distanceToEnd;
    const removalLength: number = Math.min(deletionLimit, availableLength);

    if (removalLength <= GEOMETRY_EPSILON) {
        return { success: false, error: 'zero-length-removal' };
    }

    const boundaryDistance: number = isRemovingTowardStart
        ? clickDistance - removalLength
        : clickDistance + removalLength;
    const boundaryProgress: number = getRoadProgressAtDistance(
        segment,
        points,
        boundaryDistance,
    );
    const retainedRange: readonly [number, number] = getRetainedRoadRange(
        projection.progress,
        boundaryProgress,
        isRemovingTowardStart,
    );
    const insertion: MutableRoadInsertion = createMutableRoadInsertion(network);
    const replacement: RoadSegment | null = createRetainedRoadSegment(
        insertion,
        segment,
        points,
        retainedRange[0],
        retainedRange[1],
    );
    insertion.markingConfiguration = remapSegmentCrosswalksForRetainedSegment(
        insertion.markingConfiguration,
        segment,
        replacement,
        points,
        retainedRange[0],
        retainedRange[1],
    );
    removeSegmentFromInsertion(insertion, segmentId, replacement);
    joinSplitSegments(insertion, segment);
    pruneOrphanNodes(insertion);

    return {
        success: true,
        network: createNetworkFromInsertion(insertion),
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

/**
 * Joins the roads that a removed road had split at its ends.
 *
 * Otherwise a road would keep a junction without a side road, which interrupts
 * its markings.
 */
function joinSplitSegments(
    insertion: MutableRoadInsertion,
    removedSegment: RoadSegment,
): void {
    for (const nodeId of [
        removedSegment.startNodeId,
        removedSegment.endNodeId,
    ]) {
        const connected: readonly RoadSegment[] = insertion.segments.filter(
            (segment) =>
                segment.startNodeId === nodeId || segment.endNodeId === nodeId,
        );
        const first: RoadSegment | undefined = connected.find(
            (segment) => segment.endNodeId === nodeId,
        );
        const second: RoadSegment | undefined = connected.find(
            (segment) => segment.startNodeId === nodeId,
        );
        if (
            connected.length !== 2 ||
            first === undefined ||
            second === undefined
        ) {
            continue;
        }

        const firstPoints = resolveRoadSegmentPoints(insertion, first);
        const secondPoints = resolveRoadSegmentPoints(insertion, second);
        if (firstPoints === null || secondPoints === null) {
            continue;
        }

        const joined: RoadSegment | null = joinRoadSegments(first, second, [
            firstPoints[0],
            firstPoints[1],
            secondPoints[1],
        ]);
        if (joined === null) {
            continue;
        }

        removeSegmentFromInsertion(insertion, second.id);
        removeSegmentFromInsertion(insertion, first.id, joined);
        insertion.markingConfiguration = remapMarkingsForJoinedSegments(
            insertion.markingConfiguration,
            second,
            joined,
            calculateRoadSegmentPathLength(first, firstPoints),
        );
        remapTrafficControlForReplacedSegment(insertion, second, [joined]);
    }
}

interface ResolvedCrossing extends SegmentCrossing {
    readonly nodeId: RoadNodeId;
}

interface MutableRoadInsertion {
    markingConfiguration?: RoadMarkingConfiguration;
    readonly nodes: RoadNode[];
    segments: RoadSegment[];
    trafficSignalControllers: readonly JunctionTrafficSignalController[];
    trafficSigns: TrafficSign[];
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

    return hasCollinearRoadOverlap(
        network.nodes,
        network.segments,
        startPoint,
        endPoint,
    )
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

    return node !== null && isSamePoint(node.point, point);
}

function createMutableRoadInsertion(
    network: RoadNetwork,
): MutableRoadInsertion {
    return {
        markingConfiguration: network.markingConfiguration,
        nodes: [...network.nodes],
        segments: [...network.segments],
        trafficSignalControllers: network.trafficSignalControllers ?? [],
        trafficSigns: [...getTrafficSigns(network)],
    };
}

function createNetworkFromInsertion(
    insertion: MutableRoadInsertion,
): RoadNetwork {
    const markingConfiguration: RoadMarkingConfiguration | undefined =
        pruneRoadMarkingConfiguration({
            markingConfiguration: insertion.markingConfiguration,
            nodes: insertion.nodes,
            segments: insertion.segments,
        });

    return {
        nodes: insertion.nodes,
        segments: insertion.segments,
        trafficSigns: pruneTrafficSigns({
            nodes: insertion.nodes,
            segments: insertion.segments,
            trafficSigns: insertion.trafficSigns,
        }),
        ...(markingConfiguration === undefined ? {} : { markingConfiguration }),
        ...(insertion.trafficSignalControllers.every(
            (controller) =>
                !insertion.nodes.some((node) => node.id === controller.nodeId),
        )
            ? {}
            : {
                  trafficSignalControllers:
                      insertion.trafficSignalControllers.filter((controller) =>
                          insertion.nodes.some(
                              (node) => node.id === controller.nodeId,
                          ),
                      ),
              }),
    };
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
    crossings: readonly Pick<ResolvedCrossing, 'nodeId' | 'segmentProgress'>[],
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
    ).map((piece) => ({ ...piece, ...getKeptSegmentData(segment) }));

    insertion.segments.splice(segmentIndex, 1, ...pieces);
    insertion.markingConfiguration = remapCrosswalkOverridesForSplitSegment(
        insertion.markingConfiguration,
        segment,
        pieces,
    );
    insertion.markingConfiguration = remapSegmentCrosswalksForSplitSegment(
        insertion.markingConfiguration,
        segment,
        pieces,
        insertion.nodes,
    );
    insertion.markingConfiguration = remapLongitudinalMarkingsForSplitSegment(
        insertion.markingConfiguration,
        segment,
        pieces,
        insertion.nodes,
    );
    insertion.markingConfiguration = remapPavementWordsForSplitSegment(
        insertion.markingConfiguration,
        segment,
        pieces,
        insertion.nodes,
    );
    remapTrafficControlForReplacedSegment(insertion, segment, pieces);
}

function remapTrafficControlForReplacedSegment(
    insertion: MutableRoadInsertion,
    originalSegment: RoadSegment,
    replacementSegments: readonly RoadSegment[],
): void {
    remapTrafficSignsForSplitSegment(
        insertion,
        originalSegment,
        replacementSegments,
    );
    insertion.trafficSignalControllers = remapTrafficSignalsForReplacedSegment(
        insertion.trafficSignalControllers,
        originalSegment,
        replacementSegments,
    );
}

function remapTrafficSignsForSplitSegment(
    insertion: MutableRoadInsertion,
    originalSegment: RoadSegment,
    replacementSegments: readonly RoadSegment[],
): void {
    const firstReplacement: RoadSegment | undefined = replacementSegments[0];
    const lastReplacement: RoadSegment | undefined = replacementSegments.at(-1);

    if (firstReplacement === undefined || lastReplacement === undefined) {
        return;
    }

    insertion.trafficSigns.splice(
        0,
        insertion.trafficSigns.length,
        ...insertion.trafficSigns.map((sign) => {
            const replacementSegment: RoadSegment | null =
                sign.segmentId !== originalSegment.id
                    ? null
                    : sign.nodeId === originalSegment.startNodeId
                      ? firstReplacement
                      : sign.nodeId === originalSegment.endNodeId
                        ? lastReplacement
                        : null;

            if (replacementSegment === null) {
                return sign;
            }

            return {
                ...sign,
                id: createTrafficSignId({
                    nodeId: sign.nodeId,
                    segmentId: replacementSegment.id,
                }),
                segmentId: replacementSegment.id,
            };
        }),
    );
}

function appendInsertedSegments(
    insertion: MutableRoadInsertion,
    startNodeId: RoadNodeId | null,
    startPoint: RoadPoint,
    endNodeId: RoadNodeId | null,
    endPoint: RoadPoint,
    crossings: readonly ResolvedCrossing[],
    { profile, sidewalkType }: Pick<RoadSegment, 'profile' | 'sidewalkType'>,
    curve?: QuadraticCurve,
): readonly RoadSegment[] {
    // An end on an existing road uses the node of that crossing. The node can be
    // a nearby junction, so the end point alone would not find it.
    const startNode: RoadNode = resolveInsertionEndpoint(
        insertion,
        startNodeId ??
            crossings.find(
                (crossing) => crossing.candidateProgress <= GEOMETRY_EPSILON,
            )?.nodeId ??
            null,
        startPoint,
    );
    const endNode: RoadNode = resolveInsertionEndpoint(
        insertion,
        endNodeId ??
            crossings.find(
                (crossing) =>
                    crossing.candidateProgress >= 1 - GEOMETRY_EPSILON,
            )?.nodeId ??
            null,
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
    ).map((piece) => ({ ...piece, ...getSidewalkTypeData(sidewalkType) }));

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
        isSamePoint(node.point, point),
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

    if (existingNode === null || !isSamePoint(existingNode.point, point)) {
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
