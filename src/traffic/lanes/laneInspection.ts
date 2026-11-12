import type { RoadPoint } from '#/roads/model';
import type { Lane, LaneConnectionId, LaneGraph, LaneId } from './laneGraph';

const LANE_HOVER_DISTANCE_RATIO: number = 0.45;
const DISTANCE_TIE_EPSILON: number = 0.000001;

/** Describes the graph data selected by the current lane hover. */
export interface LaneInspectionSelection {
    readonly hoveredLaneId: LaneId | null;
    readonly destinationLaneIds: readonly LaneId[];
    readonly outgoingConnectionIds: readonly LaneConnectionId[];
    readonly outgoingTrajectoryIds: readonly LaneConnectionId[];
}

/** Finds the closest lane centerline within its selectable width. */
export function findClosestLane(
    lanes: readonly Lane[],
    pointerPoint: RoadPoint,
): LaneId | null {
    let closestLane: Lane | null = null;
    let closestDistanceSquared: number = Number.POSITIVE_INFINITY;

    for (const lane of lanes) {
        const distanceSquared: number = calculateLaneDistanceSquared(
            lane,
            pointerPoint,
        );
        const hoverDistance: number = lane.width * LANE_HOVER_DISTANCE_RATIO;

        if (distanceSquared > hoverDistance ** 2) {
            continue;
        }

        if (
            distanceSquared < closestDistanceSquared - DISTANCE_TIE_EPSILON ||
            (isDistanceTie(distanceSquared, closestDistanceSquared) &&
                (closestLane === null ||
                    lane.id.localeCompare(closestLane.id) < 0))
        ) {
            closestLane = lane;
            closestDistanceSquared = distanceSquared;
        }
    }

    return closestLane?.id ?? null;
}

/** Resolves outgoing graph data for one hovered source lane. */
export function createLaneInspectionSelection(
    graph: LaneGraph,
    hoveredLaneId: LaneId | null,
): LaneInspectionSelection {
    if (hoveredLaneId === null) {
        return createEmptySelection();
    }

    const outgoingConnections = graph.connections.filter(
        (connection) => connection.sourceLaneId === hoveredLaneId,
    );
    const outgoingConnectionIds: readonly LaneConnectionId[] =
        outgoingConnections.map((connection) => connection.id);
    const outgoingConnectionIdSet: ReadonlySet<LaneConnectionId> = new Set(
        outgoingConnectionIds,
    );

    return Object.freeze({
        hoveredLaneId,
        destinationLaneIds: Object.freeze(
            outgoingConnections.map((connection) => connection.targetLaneId),
        ),
        outgoingConnectionIds: Object.freeze([...outgoingConnectionIds]),
        outgoingTrajectoryIds: Object.freeze(
            graph.trajectories
                .filter((trajectory) =>
                    outgoingConnectionIdSet.has(trajectory.connectionId),
                )
                .map((trajectory) => trajectory.connectionId),
        ),
    });
}

function createEmptySelection(): LaneInspectionSelection {
    return Object.freeze({
        hoveredLaneId: null,
        destinationLaneIds: Object.freeze([]),
        outgoingConnectionIds: Object.freeze([]),
        outgoingTrajectoryIds: Object.freeze([]),
    });
}

function calculateLaneDistanceSquared(
    lane: Lane,
    pointerPoint: RoadPoint,
): number {
    let closestDistanceSquared: number = Number.POSITIVE_INFINITY;

    for (let index: number = 1; index < lane.centerline.length; index += 1) {
        const segmentDistanceSquared: number = calculateSegmentDistanceSquared(
            lane.centerline[index - 1],
            lane.centerline[index],
            pointerPoint,
        );
        closestDistanceSquared = Math.min(
            closestDistanceSquared,
            segmentDistanceSquared,
        );
    }

    return closestDistanceSquared;
}

function calculateSegmentDistanceSquared(
    start: RoadPoint,
    end: RoadPoint,
    point: RoadPoint,
): number {
    const segmentX: number = end.x - start.x;
    const segmentZ: number = end.z - start.z;
    const segmentLengthSquared: number =
        segmentX * segmentX + segmentZ * segmentZ;

    if (segmentLengthSquared === 0) {
        return calculatePointDistanceSquared(start, point);
    }

    const pointX: number = point.x - start.x;
    const pointZ: number = point.z - start.z;
    const progress: number = Math.max(
        0,
        Math.min(
            1,
            (pointX * segmentX + pointZ * segmentZ) / segmentLengthSquared,
        ),
    );
    const closestPoint: RoadPoint = {
        x: start.x + segmentX * progress,
        z: start.z + segmentZ * progress,
    };

    return calculatePointDistanceSquared(closestPoint, point);
}

function calculatePointDistanceSquared(
    first: RoadPoint,
    second: RoadPoint,
): number {
    const deltaX: number = first.x - second.x;
    const deltaZ: number = first.z - second.z;

    return deltaX * deltaX + deltaZ * deltaZ;
}

function isDistanceTie(first: number, second: number): boolean {
    return Math.abs(first - second) <= DISTANCE_TIE_EPSILON;
}
