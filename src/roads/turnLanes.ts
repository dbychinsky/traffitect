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
    findNearestRoadSegment,
    resolveRoadSegmentPoints,
    type RoadNetwork,
    type RoadSegment,
} from '#/roads/network';
import type { RoadRenderLayout } from '#/roads/roadGeometry';
import { calculateNodeDegrees } from '#/roads/roadJunctionGeometry';
import {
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
    | { readonly plan: TurnLanePlan; readonly rejection: null }
    | { readonly plan: null; readonly rejection: TurnLaneRejection | null };

/** Length of a queue in a turn lane, which holds about five cars. */
const TURN_LANE_STORAGE_LENGTH: number = 4.7;
/** Distance between the end of a road and its stop line. */
const STOP_LINE_SETBACK: number = 0.62;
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
        return current === null
            ? reject(null)
            : accept(
                  segment,
                  { ...current, hasLeft: false, hasRight: false },
                  [0, 1],
              );
    }
    const base = getBaseRoadProfile(segment.profile);
    if (!isTurnLaneBase(base)) return reject('unsupported-road');

    const isForward: boolean =
        current === null
            ? hit.progress >= 0.5
            : current.direction === 'forward';
    const parts: TurnLaneProfileParts = {
        base,
        direction: isForward ? 'forward' : 'backward',
        hasLeft: edit === 'left' || current?.hasLeft === true,
        hasRight: edit === 'right' || current?.hasRight === true,
    };
    if (createTurnLaneProfile(parts) === segment.profile) return reject(null);

    const nodeId: string = getApproachNodeId(segment, parts);
    if (
        (calculateNodeDegrees(network).get(nodeId) ?? 0) <
        MINIMUM_JUNCTION_ROADS
    ) {
        return reject('no-junction');
    }
    if (!findTurns(graph, segment.id, nodeId).has(edit)) {
        return reject('no-turn');
    }
    if (current !== null) return accept(segment, parts, [0, 1]);

    const range = getTurnLaneRange(network, layout, segment, isForward);

    return range === null ? reject('no-room') : accept(segment, parts, range);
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
        const { plan } = accept(
            segment,
            {
                ...parts,
                hasLeft: parts.hasLeft && turns.has('left'),
                hasRight: parts.hasRight && turns.has('right'),
            },
            [0, 1],
        );

        return plan === null || plan.profile === segment.profile ? [] : [plan];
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

function accept(
    segment: RoadSegment,
    parts: TurnLaneProfileParts,
    range: TurnLanePlan['range'],
): TurnLanePlanResult {
    return {
        plan: {
            nodeId: getApproachNodeId(segment, parts),
            profile: createTurnLaneProfile(parts),
            range,
            segment,
        },
        rejection: null,
    };
}

function reject(rejection: TurnLaneRejection | null): TurnLanePlanResult {
    return { plan: null, rejection };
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
