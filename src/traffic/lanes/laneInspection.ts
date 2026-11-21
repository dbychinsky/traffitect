import type { RoadPoint } from '#/roads/model';
import type {
    Lane,
    LaneConnectionId,
    LaneGraph,
    LaneId,
    LaneConnection,
} from '#/traffic/lanes/laneGraph';

const LANE_HOVER_DISTANCE_RATIO: number = 0.45;
const LANE_SELECTION_DISTANCE_RATIO: number = 0.5;
const DISTANCE_TIE_EPSILON: number = 0.000001;

/**
 * Describes the graph data selected by the current lane hover.
 */
export interface LaneInspectionSelection {
    readonly hoveredLaneId: LaneId | null;
    readonly destinationLaneIds: readonly LaneId[];
    readonly outgoingConnectionIds: readonly LaneConnectionId[];
    readonly outgoingTrajectoryIds: readonly LaneConnectionId[];
}

/**
 * Describes a selected point measured along a directed lane centerline.
 */
export interface LanePositionSelection {
    readonly distance: number;
    readonly laneId: LaneId;
    readonly point: RoadPoint;
}

/**
 * Finds the closest lane centerline within its selectable width.
 */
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

/**
 * Finds the closest selectable directed lane position on the road surface.
 */
export function findClosestLanePosition(
    lanes: readonly Lane[],
    pointerPoint: RoadPoint,
): LanePositionSelection | null {
    let closestSelection: LanePositionSelection | null = null;
    let closestDistanceSquared: number = Number.POSITIVE_INFINITY;

    for (const lane of lanes) {
        const projection: LanePathProjection | null = projectPointOntoLane(
            lane,
            pointerPoint,
        );

        if (
            projection === null ||
            projection.distanceSquared >
                (lane.width * LANE_SELECTION_DISTANCE_RATIO) ** 2
        ) {
            continue;
        }

        if (
            projection.distanceSquared <
                closestDistanceSquared - DISTANCE_TIE_EPSILON ||
            (isDistanceTie(
                projection.distanceSquared,
                closestDistanceSquared,
            ) &&
                (closestSelection === null ||
                    lane.id.localeCompare(closestSelection.laneId) < 0))
        ) {
            closestDistanceSquared = projection.distanceSquared;
            closestSelection = Object.freeze({
                distance: projection.distance,
                laneId: lane.id,
                point: projection.point,
            });
        }
    }

    return closestSelection;
}

/**
 * Resolves outgoing graph data for one hovered source lane.
 */
export function createLaneInspectionSelection(
    graph: LaneGraph,
    hoveredLaneId: LaneId | null,
): LaneInspectionSelection {
    if (hoveredLaneId === null) {
        return createEmptySelection();
    }

    const outgoingConnections: LaneConnection[] = graph.connections.filter(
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

interface LanePathProjection {
    readonly distance: number;
    readonly distanceSquared: number;
    readonly point: RoadPoint;
}

function projectPointOntoLane(
    lane: Lane,
    pointerPoint: RoadPoint,
): LanePathProjection | null {
    let pathDistance: number = 0;
    let closestProjection: LanePathProjection | null = null;

    for (let index: number = 1; index < lane.centerline.length; index += 1) {
        const startPoint: RoadPoint = lane.centerline[index - 1];
        const endPoint: RoadPoint = lane.centerline[index];
        const projection: SegmentProjection = projectPointOntoSegment(
            startPoint,
            endPoint,
            pointerPoint,
        );

        if (
            closestProjection === null ||
            projection.distanceSquared < closestProjection.distanceSquared
        ) {
            closestProjection = {
                distance: pathDistance + projection.distance,
                distanceSquared: projection.distanceSquared,
                point: projection.point,
            };
        }

        pathDistance += calculateDistance(startPoint, endPoint);
    }

    return closestProjection;
}

interface SegmentProjection {
    readonly distance: number;
    readonly distanceSquared: number;
    readonly point: RoadPoint;
}

function projectPointOntoSegment(
    startPoint: RoadPoint,
    endPoint: RoadPoint,
    pointerPoint: RoadPoint,
): SegmentProjection {
    const segmentX: number = endPoint.x - startPoint.x;
    const segmentZ: number = endPoint.z - startPoint.z;
    const segmentLength: number = Math.hypot(segmentX, segmentZ);
    const segmentLengthSquared: number = segmentLength ** 2;

    if (segmentLengthSquared === 0) {
        return {
            distance: 0,
            distanceSquared: calculatePointDistanceSquared(
                startPoint,
                pointerPoint,
            ),
            point: startPoint,
        };
    }

    const progress: number = Math.max(
        0,
        Math.min(
            1,
            ((pointerPoint.x - startPoint.x) * segmentX +
                (pointerPoint.z - startPoint.z) * segmentZ) /
                segmentLengthSquared,
        ),
    );
    const point: RoadPoint = {
        x: startPoint.x + segmentX * progress,
        z: startPoint.z + segmentZ * progress,
    };

    return {
        distance: segmentLength * progress,
        distanceSquared: calculatePointDistanceSquared(point, pointerPoint),
        point,
    };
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

function calculateDistance(first: RoadPoint, second: RoadPoint): number {
    return Math.hypot(second.x - first.x, second.z - first.z);
}

function isDistanceTie(first: number, second: number): boolean {
    return Math.abs(first - second) <= DISTANCE_TIE_EPSILON;
}
