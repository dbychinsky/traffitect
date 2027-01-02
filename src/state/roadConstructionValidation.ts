import {
    findNearestRoadNode,
    findNearestRoadSegment,
    insertCurvedRoadSegment,
    insertRoadSegment,
    type RoadNetwork,
    type RoadNetworkError,
    type RoadSegment,
    type RoadSegmentHit,
} from '#/roads/network';
import type {
    RoadPoint,
    RoadPreviewValidation,
    RoadProfile,
    RoadSegmentId,
    RoadNodeId,
} from '#/roads/model';
import { findRoadProfileSupportIssues } from '#/roads/roadProfileSupport';
import {
    buildLaneGraph,
    type Lane,
    type LaneGraph,
} from '#/traffic/lanes/laneGraph';
import { getRoadLayout } from '#/roadService/roadsidePlacement';
import { isTransitionTooShort } from '#/roads/widening/roadTransition';
import type { RoadServiceDepot } from '#/roadService/depot';
import type { SceneryObject } from '#/scenery/scenery';
import { findTerritoryConflict } from '#/scenery/territory';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import { findAcuteJunctionNodeIds } from '#/roads/junctionAngle';
import type { SidewalkType } from '#/roads/sidewalkTypes';
import { calculateRoadPathLength } from '#/roads/roadNetworkPrimitives';

/**
 * Treats an unsnapped endpoint as lying on a node only when it coincides with
 * it.
 */
const NODE_COINCIDENCE_DISTANCE: number = 1e-6;

/**
 * Defines the road geometry that is being checked before commit.
 */
export interface RoadConstructionCandidate {
    readonly controlPoint?: RoadPoint;
    readonly endNodeId: RoadNodeId | null;
    readonly endPoint: RoadPoint;
    readonly profile: RoadProfile;
    readonly sidewalkType?: SidewalkType;
    readonly startNodeId: RoadNodeId | null;
    readonly startPoint: RoadPoint;
}

/**
 * Validates network insertion, the land beside the road, and lane-level
 * reachability for a road preview.
 */
export function validateRoadConstruction(
    network: RoadNetwork,
    candidate: RoadConstructionCandidate,
    scenery: readonly SceneryObject[] = [],
    depots: readonly RoadServiceDepot[] = [],
): RoadPreviewValidation {
    if (
        candidate.controlPoint !== undefined &&
        isSameRoadSegmentConnection(network, candidate)
    ) {
        return { isValid: false, reason: 'same-road-segment' };
    }

    const insertion: CandidateInsertionResult = insertCandidateRoad(
        network,
        candidate,
    );

    if (!insertion.success) {
        return { isValid: false, reason: insertion.error };
    }

    return validateChangedRoads(
        network,
        insertion.network,
        insertion.segments,
        scenery,
        depots,
    );
}

/**
 * Checks the roads that an edit has added or changed: their geometry, the land
 * beside them, and the routes over their lanes.
 */
export function validateChangedRoads(
    network: RoadNetwork,
    changedNetwork: RoadNetwork,
    changedSegments: readonly RoadSegment[],
    scenery: readonly SceneryObject[] = [],
    depots: readonly RoadServiceDepot[] = [],
): RoadPreviewValidation {
    const changedSegmentIds: ReadonlySet<RoadSegmentId> = new Set(
        changedSegments.map((segment) => segment.id),
    );

    if (
        findAcuteJunctionNodeIds(changedNetwork, changedSegmentIds).length > 0
    ) {
        return { isValid: false, reason: 'junction-too-acute' };
    }

    if (findRoadProfileSupportIssues(changedNetwork).length > 0) {
        return { isValid: false, reason: 'unsupported-profile-geometry' };
    }

    if (addsShortTransition(network, changedNetwork)) {
        return { isValid: false, reason: 'transition-too-short' };
    }

    const conflict = findTerritoryConflict(
        network,
        changedNetwork,
        changedSegments,
        scenery,
        depots,
    );
    if (conflict !== null) {
        return { isValid: false, reason: conflict.reason };
    }

    const laneGraph: LaneGraph = buildLaneGraph(changedNetwork);

    return hasReachableInsertedRoute(laneGraph, changedSegmentIds)
        ? { isValid: true }
        : { isValid: false, reason: 'invalid-route' };
}

/**
 * Returns whether an edit leaves a road too little space to change its width.
 *
 * A short transition of an older map does not block other edits.
 */
function addsShortTransition(
    network: RoadNetwork,
    changedNetwork: RoadNetwork,
): boolean {
    const findShortJoins = (candidate: RoadNetwork): readonly string[] =>
        getRoadLayout(candidate)
            .junctions.filter(isTransitionTooShort)
            .map(({ nodeId, pathProfiles }) =>
                [nodeId, ...(pathProfiles ?? [])].join(),
            );
    const shortJoins: readonly string[] = findShortJoins(changedNetwork);
    if (shortJoins.length === 0) return false;
    const previousJoins: readonly string[] = findShortJoins(network);

    return shortJoins.some((join) => !previousJoins.includes(join));
}

/**
 * Creates a validator that reuses the last result while the network and the
 * resolved candidate stay the same.
 * Road previews call validation on every pointer move, while the snapped
 * endpoint often does not change.
 */
export function createMemoizedRoadConstructionValidator(
    validate: typeof validateRoadConstruction = validateRoadConstruction,
): typeof validateRoadConstruction {
    let lastNetwork: RoadNetwork | null = null;
    let lastCandidate: RoadConstructionCandidate | null = null;
    let lastResult: RoadPreviewValidation | null = null;
    let lastScenery: readonly SceneryObject[] | undefined;
    let lastDepots: readonly RoadServiceDepot[] | undefined;

    return (network, candidate, scenery, depots) => {
        if (
            lastResult !== null &&
            lastCandidate !== null &&
            network === lastNetwork &&
            scenery === lastScenery &&
            depots === lastDepots &&
            isSameCandidate(lastCandidate, candidate)
        ) {
            return lastResult;
        }

        const result: RoadPreviewValidation = validate(
            network,
            candidate,
            scenery,
            depots,
        );
        lastNetwork = network;
        lastScenery = scenery;
        lastDepots = depots;
        lastCandidate = candidate;
        lastResult = result;

        return result;
    };
}

function isSameCandidate(
    first: RoadConstructionCandidate,
    second: RoadConstructionCandidate,
): boolean {
    return (
        first.profile === second.profile &&
        first.sidewalkType === second.sidewalkType &&
        first.startNodeId === second.startNodeId &&
        first.endNodeId === second.endNodeId &&
        isSamePoint(first.startPoint, second.startPoint) &&
        isSamePoint(first.endPoint, second.endPoint) &&
        (first.controlPoint === undefined
            ? second.controlPoint === undefined
            : second.controlPoint !== undefined &&
              isSamePoint(first.controlPoint, second.controlPoint))
    );
}

function isSamePoint(first: RoadPoint, second: RoadPoint): boolean {
    return first.x === second.x && first.z === second.z;
}

type CandidateInsertionResult =
    | {
          readonly success: true;
          readonly network: RoadNetwork;
          readonly segments: readonly RoadSegment[];
      }
    | { readonly success: false; readonly error: RoadNetworkError };

function insertCandidateRoad(
    network: RoadNetwork,
    candidate: RoadConstructionCandidate,
): CandidateInsertionResult {
    return candidate.controlPoint === undefined
        ? insertRoadSegment(
              network,
              candidate.startNodeId,
              candidate.startPoint,
              candidate.endNodeId,
              candidate.endPoint,
              candidate.profile,
              candidate.sidewalkType,
          )
        : insertCurvedRoadSegment(
              network,
              candidate.startNodeId,
              candidate.startPoint,
              candidate.controlPoint,
              candidate.endNodeId,
              candidate.endPoint,
              candidate.profile,
              candidate.sidewalkType,
          );
}

function isSameRoadSegmentConnection(
    network: RoadNetwork,
    candidate: RoadConstructionCandidate,
): boolean {
    const startSegmentIds: ReadonlySet<RoadSegmentId> = getTouchedSegmentIds(
        network,
        candidate.startNodeId,
        candidate.startPoint,
    );
    const endSegmentIds: ReadonlySet<RoadSegmentId> = getTouchedSegmentIds(
        network,
        candidate.endNodeId,
        candidate.endPoint,
    );

    for (const segmentId of startSegmentIds) {
        if (endSegmentIds.has(segmentId)) {
            return true;
        }
    }

    return false;
}

/**
 * Returns segments that a road endpoint attaches to.
 * An endpoint on a node touches every segment of that node, because the
 * nearest-segment lookup cannot choose between segments that meet at the node.
 */
function getTouchedSegmentIds(
    network: RoadNetwork,
    nodeId: RoadNodeId | null,
    point: RoadPoint,
): ReadonlySet<RoadSegmentId> {
    const segmentIds: Set<RoadSegmentId> = new Set();
    const touchedNodeId: RoadNodeId | null =
        nodeId ??
        findNearestRoadNode(network, point, NODE_COINCIDENCE_DISTANCE)?.id ??
        null;

    if (touchedNodeId !== null) {
        for (const segment of network.segments) {
            if (
                segment.startNodeId === touchedNodeId ||
                segment.endNodeId === touchedNodeId
            ) {
                segmentIds.add(segment.id);
            }
        }
    }

    const hit: RoadSegmentHit | null = findNearestRoadSegment(network, point);

    if (hit !== null) {
        segmentIds.add(hit.segmentId);
    }

    return segmentIds;
}

/**
 * Returns whether vehicles can use every direction of the inserted roads.
 *
 * One reachable lane is enough for a direction. Where a road is wider than the
 * roads that lead into it, drivers reach the other lanes by changing lanes.
 */
function hasReachableInsertedRoute(
    laneGraph: LaneGraph,
    insertedSegmentIds: ReadonlySet<RoadSegmentId>,
): boolean {
    const insertedLanes: readonly Lane[] = laneGraph.lanes.filter((lane) =>
        insertedSegmentIds.has(lane.segmentId),
    );
    const externalLanes: readonly Lane[] = laneGraph.lanes.filter(
        (lane) => !insertedSegmentIds.has(lane.segmentId),
    );

    if (insertedLanes.length === 0 || externalLanes.length === 0) {
        return true;
    }

    return insertedLanes.every((insertedLane) =>
        insertedLanes.some(
            (lane) =>
                lane.segmentId === insertedLane.segmentId &&
                lane.direction === insertedLane.direction &&
                hasReachableEntryOrExit(laneGraph, lane, externalLanes),
        ),
    );
}

function hasReachableEntryOrExit(
    laneGraph: LaneGraph,
    insertedLane: Lane,
    externalLanes: readonly Lane[],
): boolean {
    const isTouchingExternalNetwork: boolean = externalLanes.some(
        (externalLane) =>
            externalLane.startNodeId === insertedLane.startNodeId ||
            externalLane.endNodeId === insertedLane.startNodeId ||
            externalLane.startNodeId === insertedLane.endNodeId ||
            externalLane.endNodeId === insertedLane.endNodeId,
    );

    if (!isTouchingExternalNetwork) {
        return true;
    }

    const connectedLanes: readonly Lane[] = laneGraph.lanes.filter(
        (lane) => lane.id !== insertedLane.id,
    );
    const hasEntry: boolean = connectedLanes.some(
        (connectedLane) =>
            connectedLane.endNodeId === insertedLane.startNodeId &&
            findShortestRoute(
                laneGraph,
                { distance: 0, laneId: connectedLane.id },
                {
                    distance: calculateRoadPathLength(insertedLane.centerline),
                    laneId: insertedLane.id,
                },
            ).success,
    );
    const hasExit: boolean = connectedLanes.some(
        (connectedLane) =>
            connectedLane.startNodeId === insertedLane.endNodeId &&
            findShortestRoute(
                laneGraph,
                { distance: 0, laneId: insertedLane.id },
                {
                    distance: calculateRoadPathLength(connectedLane.centerline),
                    laneId: connectedLane.id,
                },
            ).success,
    );

    return hasEntry || hasExit;
}
