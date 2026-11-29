import type { RoadPoint } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import type { Lane, LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    createLaneMovementOwnerLaneId,
    type LaneMovementOwner,
} from '#/traffic/lanes/laneMovementConfiguration';

/**
 * Describes one selectable step of the lane connector.
 */
export type LaneConnectorSelection =
    | { readonly kind: 'junction'; readonly nodeId: string }
    | { readonly kind: 'incoming'; readonly lane: Lane }
    | { readonly kind: 'outgoing'; readonly lane: Lane };

const JUNCTION_PICK_DISTANCE: number = 6;
const ENDPOINT_PICK_DISTANCE: number = 2;

/**
 * Finds a junction or lane endpoint for the current connector stage.
 */
export function findLaneConnectorSelection(
    network: RoadNetwork,
    graph: LaneGraph,
    nodeId: string | null,
    owner: LaneMovementOwner | null,
    point: RoadPoint,
): LaneConnectorSelection | null {
    const validTrajectoryIds = new Set(
        (graph.candidateTrajectories ?? []).map(
            (trajectory) => trajectory.connectionId,
        ),
    );
    const validConnections = (graph.candidateConnections ?? []).filter(
        (connection) => validTrajectoryIds.has(connection.id),
    );

    if (nodeId === null) {
        const eligibleNodes = new Set(
            validConnections.map((connection) => connection.nodeId),
        );
        const node = network.nodes
            .filter((candidate) => eligibleNodes.has(candidate.id))
            .map((candidate) => ({
                node: candidate,
                distance: distance(candidate.point, point),
            }))
            .filter((candidate) => candidate.distance <= JUNCTION_PICK_DISTANCE)
            .sort((first, second) => first.distance - second.distance)[0]?.node;
        return node === undefined
            ? null
            : { kind: 'junction', nodeId: node.id };
    }

    const sourceId =
        owner === null ? null : createLaneMovementOwnerLaneId(owner);
    const validIds = new Set(
        validConnections
            .filter(
                (connection) =>
                    connection.nodeId === nodeId &&
                    (sourceId === null || connection.sourceLaneId === sourceId),
            )
            .map((connection) =>
                sourceId === null
                    ? connection.sourceLaneId
                    : connection.targetLaneId,
            ),
    );
    const lane = graph.lanes
        .filter((candidate) => validIds.has(candidate.id))
        .map((candidate) => {
            const endpoint =
                sourceId === null
                    ? candidate.centerline.at(-1)
                    : candidate.centerline[0];
            return {
                lane: candidate,
                distance:
                    endpoint === undefined
                        ? Infinity
                        : distance(endpoint, point),
            };
        })
        .filter((candidate) => candidate.distance <= ENDPOINT_PICK_DISTANCE)
        .sort((first, second) => first.distance - second.distance)[0]?.lane;
    if (lane === undefined) return null;
    return sourceId === null
        ? { kind: 'incoming', lane }
        : { kind: 'outgoing', lane };
}

function distance(first: RoadPoint, second: RoadPoint): number {
    return Math.hypot(first.x - second.x, first.z - second.z);
}
