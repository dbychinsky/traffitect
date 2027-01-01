import {
    createTurnLaneProfile,
    getBaseRoadProfile,
    getTurnLaneProfileParts,
    type RoadPoint,
    type RoadProfile,
    type TurnLaneBaseProfile,
    type TurnLaneProfileParts,
    type TurnLaneSide,
} from '#/roads/model';
import {
    changeRoadRangeProfile,
    findNearestRoadSegment,
    resolveRoadSegmentPoints,
    type RoadNetwork,
    type RoadSegment,
} from '#/roads/network';
import type { RoadRenderLayout } from '#/roads/roadGeometry';
import { calculateNodeDegrees } from '#/roads/roadJunctionGeometry';
import {
    calculateRoadDistanceAtProgress,
    calculateRoadSegmentPathLength,
    getRoadProgressAtDistance,
} from '#/roads/roadNetworkPathGeometry';
import { calculateDistance } from '#/roads/roadNetworkPrimitives';
import type { LaneConnection, LaneGraph } from '#/traffic/lanes/laneGraph';

/** Identifies a change of the turn lanes in front of a junction. */
export type TurnLaneEdit = TurnLaneSide | 'remove';

/** Names the reasons why a road cannot have a turn lane. */
export type TurnLaneRejection =
    'no-junction' | 'no-room' | 'no-turn' | 'unsupported-road';

/** Describes the part of a road that a change of the turn lanes covers. */
export interface TurnLanePlan {
    /** Node at which the traffic turns. */
    readonly nodeId: string;
    readonly profile: RoadProfile;
    readonly range: readonly [start: number, end: number];
    readonly segment: RoadSegment;
}

export type TurnLanePlanResult =
    | {
          /**
           * The same change of the left-turn lane on the opposite approach.
           * With both lanes, the through lanes face each other.
           */
          readonly opposite: TurnLanePlan | null;
          readonly plan: TurnLanePlan;
          readonly rejection: null;
      }
    | {
          readonly opposite: null;
          readonly plan: null;
          readonly rejection: TurnLaneRejection | null;
      };

/** Length of a queue in a turn lane, which holds about five cars. */
const TURN_LANE_STORAGE_LENGTH: number = 4.7;
/** Distance between the end of a road and its stop line. */
const STOP_LINE_SETBACK: number = 0.62;
/** A click farther from a junction does not mean its approach. */
const MAXIMUM_JUNCTION_DISTANCE: number = 16;
const MINIMUM_JUNCTION_ROADS: number = 3;

/**
 * Plans the change of the turn lanes nearest to a point. Without a road there,
 * or when nothing would change, no reason is given.
 */
export function planTurnLaneEdit(
    network: RoadNetwork,
    layout: RoadRenderLayout,
    graph: LaneGraph,
    point: RoadPoint,
    edit: TurnLaneEdit,
): TurnLanePlanResult {
    const hit = findNearestRoadSegment(network, point);
    const segment: RoadSegment | undefined = network.segments.find(
        ({ id }) => id === hit?.segmentId,
    );
    if (hit === null || segment === undefined) return reject(null);

    const current: TurnLaneProfileParts | null = getTurnLaneProfileParts(
        segment.profile,
    );
    if (edit === 'remove') {
        if (current === null) return reject(null);
        const plan: TurnLanePlan = createPlan(
            segment,
            { ...current, hasLeft: false, hasRight: false },
            [0, 1],
        );

        return {
            opposite: current.hasLeft
                ? planOppositeLeftTurn(network, layout, graph, plan, false)
                : null,
            plan,
            rejection: null,
        };
    }
    const base = getBaseRoadProfile(segment.profile);
    if (!isTurnLaneBase(base)) return reject('unsupported-road');

    const isForward: boolean | null =
        current === null
            ? findApproachDirection(network, segment, hit.progress)
            : current.direction === 'forward';
    if (isForward === null) return reject('no-junction');
    const parts: TurnLaneProfileParts = {
        base,
        direction: isForward ? 'forward' : 'backward',
        hasLeft: edit === 'left' || current?.hasLeft === true,
        hasRight: edit === 'right' || current?.hasRight === true,
    };
    if (createTurnLaneProfile(parts) === segment.profile) return reject(null);

    const nodeId: string = getApproachNodeId(segment, parts);
    if (!findTurns(graph, segment.id, nodeId).has(edit)) {
        return reject('no-turn');
    }
    const range =
        current === null
            ? getTurnLaneRange(network, layout, segment, isForward)
            : ([0, 1] as const);
    if (range === null) return reject('no-room');
    const plan: TurnLanePlan = createPlan(segment, parts, range);

    return {
        opposite:
            edit === 'left'
                ? planOppositeLeftTurn(network, layout, graph, plan, true)
                : null,
        plan,
        rejection: null,
    };
}

/**
 * Returns the direction towards the nearest junction of a road, or null when
 * none is near.
 */
function findApproachDirection(
    network: RoadNetwork,
    segment: RoadSegment,
    progress: number,
): boolean | null {
    const points = resolveRoadSegmentPoints(network, segment);
    if (points === null) return null;
    const degrees = calculateNodeDegrees(network);
    const length: number = calculateRoadSegmentPathLength(segment, points);
    const position: number = calculateRoadDistanceAtProgress(
        segment,
        points,
        progress,
    );
    const ends = [
        {
            distance: position,
            isForward: false,
            nodeId: segment.startNodeId,
        },
        {
            distance: length - position,
            isForward: true,
            nodeId: segment.endNodeId,
        },
    ]
        .filter(
            ({ distance, nodeId }) =>
                distance <= MAXIMUM_JUNCTION_DISTANCE &&
                (degrees.get(nodeId) ?? 0) >= MINIMUM_JUNCTION_ROADS,
        )
        .sort((first, second) => first.distance - second.distance);

    return ends.at(0)?.isForward ?? null;
}

/**
 * Plans a left-turn lane for the traffic that comes from the road straight
 * ahead, or its removal. Returns null when that road needs no change.
 */
function planOppositeLeftTurn(
    network: RoadNetwork,
    layout: RoadRenderLayout,
    graph: LaneGraph,
    { nodeId, segment }: TurnLanePlan,
    hasLeft: boolean,
): TurnLanePlan | null {
    const connections = graph.candidateConnections ?? graph.connections;
    const segmentIds: ReadonlyMap<string, string> = new Map(
        graph.lanes.map(({ id, segmentId }) => [id, segmentId]),
    );
    const connection: LaneConnection | undefined = connections.find(
        (candidate) =>
            candidate.nodeId === nodeId &&
            candidate.movement === 'straight' &&
            segmentIds.get(candidate.sourceLaneId) === segment.id,
    );
    const opposite: RoadSegment | undefined = network.segments.find(
        ({ id }) =>
            connection !== undefined &&
            id === segmentIds.get(connection.targetLaneId),
    );
    if (opposite === undefined) return null;
    const base = getBaseRoadProfile(opposite.profile);
    const isForward: boolean = opposite.endNodeId === nodeId;
    const direction = isForward ? 'forward' : 'backward';
    const current: TurnLaneProfileParts | null = getTurnLaneProfileParts(
        opposite.profile,
    );
    if (
        !isTurnLaneBase(base) ||
        (current !== null && current.direction !== direction) ||
        (current?.hasLeft ?? false) === hasLeft ||
        (hasLeft && !findTurns(graph, opposite.id, nodeId).has('left'))
    ) {
        return null;
    }
    const range =
        current === null
            ? getTurnLaneRange(network, layout, opposite, isForward)
            : ([0, 1] as const);

    return range === null
        ? null
        : createPlan(
              opposite,
              {
                  base,
                  direction,
                  hasLeft,
                  hasRight: current?.hasRight === true,
              },
              range,
          );
}

/**
 * Makes a short wide road longer, so that a turn lane fits. The road that
 * continues it away from the junction becomes as wide for a distance. Returns
 * null when no narrower road continues it.
 */
export function extendTurnLaneRoad(
    network: RoadNetwork,
    point: RoadPoint,
    distance: number,
): RoadNetwork | null {
    const hit = findNearestRoadSegment(network, point);
    const segment: RoadSegment | undefined = network.segments.find(
        ({ id }) => id === hit?.segmentId,
    );
    if (hit === null || segment?.profile !== 'four-lane') return null;
    const isForward: boolean | null = findApproachDirection(
        network,
        segment,
        hit.progress,
    );
    if (isForward === null) return null;
    const nodeId: string = isForward ? segment.startNodeId : segment.endNodeId;
    const neighbours: readonly RoadSegment[] = network.segments.filter(
        ({ endNodeId, id, startNodeId }) =>
            id !== segment.id &&
            (startNodeId === nodeId || endNodeId === nodeId),
    );
    const neighbour: RoadSegment | undefined = neighbours.at(0);
    if (neighbours.length !== 1 || neighbour?.profile !== 'two-lane') {
        return null;
    }
    const points = resolveRoadSegmentPoints(network, neighbour);
    if (points === null) return null;
    const length: number = calculateRoadSegmentPathLength(neighbour, points);
    if (length <= distance) return null;
    const change = changeRoadRangeProfile(
        network,
        neighbour.id,
        neighbour.startNodeId === nodeId
            ? [0, getRoadProgressAtDistance(neighbour, points, distance)]
            : [
                  getRoadProgressAtDistance(
                      neighbour,
                      points,
                      length - distance,
                  ),
                  1,
              ],
        segment.profile,
    );

    return change.success ? change.network : null;
}

/**
 * Removes the turn lanes that lead nowhere after an edit, such as those in
 * front of a junction that is gone.
 */
export function findUnusedTurnLanes(
    network: RoadNetwork,
    graph: LaneGraph,
): readonly TurnLanePlan[] {
    const degrees = calculateNodeDegrees(network);

    return network.segments.flatMap((segment) => {
        const parts = getTurnLaneProfileParts(segment.profile);
        if (parts === null) return [];
        const nodeId: string = getApproachNodeId(segment, parts);
        const turns: ReadonlySet<string> =
            (degrees.get(nodeId) ?? 0) < MINIMUM_JUNCTION_ROADS
                ? new Set()
                : findTurns(graph, segment.id, nodeId);
        const plan: TurnLanePlan = createPlan(
            segment,
            {
                ...parts,
                hasLeft: parts.hasLeft && turns.has('left'),
                hasRight: parts.hasRight && turns.has('right'),
            },
            [0, 1],
        );

        return plan.profile === segment.profile ? [] : [plan];
    });
}

/**
 * Tests whether all turn lanes begin at the road that they widen. A road with
 * another width beside them has no transition.
 */
export function areTurnLanesComplete(network: RoadNetwork): boolean {
    const degrees = calculateNodeDegrees(network);

    return network.segments.every((segment) => {
        const parts = getTurnLaneProfileParts(segment.profile);
        if (parts === null) return true;
        const nodeId: string =
            parts.direction === 'forward'
                ? segment.startNodeId
                : segment.endNodeId;

        return (
            degrees.get(nodeId) !== 2 ||
            network.segments.some(
                ({ endNodeId, id, profile, startNodeId }) =>
                    id !== segment.id &&
                    (startNodeId === nodeId || endNodeId === nodeId) &&
                    profile === parts.base,
            )
        );
    });
}

function isTurnLaneBase(profile: RoadProfile): profile is TurnLaneBaseProfile {
    return profile === 'two-lane' || profile === 'four-lane';
}

function createPlan(
    segment: RoadSegment,
    parts: TurnLaneProfileParts,
    range: TurnLanePlan['range'],
): TurnLanePlan {
    return {
        nodeId: getApproachNodeId(segment, parts),
        profile: createTurnLaneProfile(parts),
        range,
        segment,
    };
}

function reject(rejection: TurnLaneRejection | null): TurnLanePlanResult {
    return { opposite: null, plan: null, rejection };
}

function getApproachNodeId(
    segment: RoadSegment,
    { direction }: TurnLaneProfileParts,
): string {
    return direction === 'forward' ? segment.endNodeId : segment.startNodeId;
}

/** Lists the turns that the roads of a junction offer to one approach. */
function findTurns(
    graph: LaneGraph,
    segmentId: string,
    nodeId: string,
): ReadonlySet<LaneConnection['movement']> {
    const laneIds: ReadonlySet<string> = new Set(
        graph.lanes
            .filter(
                (lane) =>
                    lane.segmentId === segmentId && lane.endNodeId === nodeId,
            )
            .map(({ id }) => id),
    );

    return new Set(
        (graph.candidateConnections ?? graph.connections)
            .filter(
                (connection) =>
                    connection.nodeId === nodeId &&
                    laneIds.has(connection.sourceLaneId),
            )
            .map(({ movement }) => movement),
    );
}

/** Returns the part of a road that holds the queue, or null without room. */
function getTurnLaneRange(
    network: RoadNetwork,
    layout: RoadRenderLayout,
    segment: RoadSegment,
    isForward: boolean,
): TurnLanePlan['range'] | null {
    const points = resolveRoadSegmentPoints(network, segment);
    const section = layout.sections.find(({ id }) => id === segment.id);
    if (points === null || section === undefined) return null;

    const length: number = calculateRoadSegmentPathLength(segment, points);
    const trim: number = calculateDistance(
        points[isForward ? 1 : 0],
        isForward ? section.endPoint : section.startPoint,
    );
    const turnLaneLength: number =
        trim + STOP_LINE_SETBACK + TURN_LANE_STORAGE_LENGTH;
    if (turnLaneLength >= length) return null;

    return isForward
        ? [
              getRoadProgressAtDistance(
                  segment,
                  points,
                  length - turnLaneLength,
              ),
              1,
          ]
        : [0, getRoadProgressAtDistance(segment, points, turnLaneLength)];
}
