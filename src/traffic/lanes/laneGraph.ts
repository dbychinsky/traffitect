import {
    getRoadWidth,
    type RoadNodeId,
    type RoadPoint,
    type RoadProfile,
    type RoadSegmentId,
} from '#/roads/model';
import {
    calculatePathOffsetPoint,
    calculateRoadPathLength,
    createCurvedRoadPath,
} from '#/roads/roadGeometry';
import {
    resolveRoadSegmentPoints,
    type RoadNetwork,
    type RoadSegment,
} from '#/roads/network';
import { resolveLaneConnectivity } from './laneConnectivity';
import { resolveLaneConnectionTrajectories } from './laneTrajectories';

/** Identifies one directed traffic lane in a road segment. */
export type LaneId = string;

/** Defines the direction of travel relative to its parent road segment. */
export type LaneDirection = 'forward' | 'backward';

/** Identifies one permitted directed transition between two traffic lanes. */
export type LaneConnectionId = string;

/** Defines the vehicle movement relative to its incoming lane direction. */
export type LaneMovementType = 'straight' | 'left' | 'right';

/** Lists lane links reserved for future junction connectivity. */
export interface LaneConnectivity {
    readonly incomingLaneIds: readonly LaneId[];
    readonly outgoingLaneIds: readonly LaneId[];
}

/** Represents one permitted directed transition through a shared road node. */
export interface LaneConnection {
    readonly id: LaneConnectionId;
    readonly sourceLaneId: LaneId;
    readonly targetLaneId: LaneId;
    readonly nodeId: RoadNodeId;
    readonly movement: LaneMovementType;
}

/** Represents the physical centerline path for one permitted lane connection. */
export interface LaneConnectionTrajectory {
    readonly connectionId: LaneConnectionId;
    readonly points: readonly RoadPoint[];
}

/** Describes why a lane connection has no constructible physical trajectory. */
export interface LaneConnectionTrajectoryIssue {
    readonly connectionId: LaneConnectionId;
    readonly reason:
        'coincident-turn-endpoints' | 'invalid-lane-tangent' | 'missing-lane';
}

/** Represents one physical directed traffic lane. */
export interface Lane {
    readonly id: LaneId;
    readonly segmentId: RoadSegmentId;
    readonly index: number;
    readonly direction: LaneDirection;
    readonly startNodeId: RoadNodeId;
    readonly endNodeId: RoadNodeId;
    readonly centerline: readonly RoadPoint[];
    readonly width: number;
    readonly connectivity: LaneConnectivity;
}

/** Contains every directed lane generated from a road network snapshot. */
export interface LaneGraph {
    readonly lanes: readonly Lane[];
    readonly connections: readonly LaneConnection[];
    readonly trajectories: readonly LaneConnectionTrajectory[];
    readonly trajectoryIssues: readonly LaneConnectionTrajectoryIssue[];
}

interface LaneLayout {
    readonly forwardLaneCount: number;
    readonly backwardLaneCount: number;
}

const MINIMUM_PATH_LENGTH: number = 0.000001;

/**
 * Builds immutable physical lanes for the current road network.
 *
 * Lane links are resolved only across shared road nodes.
 */
export function buildLaneGraph(network: RoadNetwork): LaneGraph {
    const lanes: Lane[] = [];
    const segments: readonly RoadSegment[] = [...network.segments].sort(
        compareRoadSegments,
    );

    for (const segment of segments) {
        appendSegmentLanes(lanes, network, segment);
    }

    const connectivity = resolveLaneConnectivity(lanes);
    const trajectories = resolveLaneConnectionTrajectories(
        connectivity.lanes,
        connectivity.connections,
    );

    return Object.freeze({
        lanes: connectivity.lanes,
        connections: connectivity.connections,
        trajectories: trajectories.trajectories,
        trajectoryIssues: trajectories.issues,
    });
}

function appendSegmentLanes(
    lanes: Lane[],
    network: RoadNetwork,
    segment: RoadSegment,
): void {
    const centerPath: readonly RoadPoint[] | null = createSegmentCenterPath(
        network,
        segment,
    );

    if (centerPath === null) {
        return;
    }

    const layout: LaneLayout = getLaneLayout(segment.profile);
    const totalLaneCount: number =
        layout.forwardLaneCount + layout.backwardLaneCount;
    const laneWidth: number = getRoadWidth(segment.profile) / totalLaneCount;

    appendDirectionalLanes(
        lanes,
        segment,
        centerPath,
        'forward',
        layout.forwardLaneCount,
        laneWidth,
        totalLaneCount,
    );
    appendDirectionalLanes(
        lanes,
        segment,
        centerPath,
        'backward',
        layout.backwardLaneCount,
        laneWidth,
        totalLaneCount,
    );
}

function createSegmentCenterPath(
    network: RoadNetwork,
    segment: RoadSegment,
): readonly RoadPoint[] | null {
    const segmentPoints: readonly [RoadPoint, RoadPoint] | null =
        resolveRoadSegmentPoints(network, segment);

    if (segmentPoints === null || !areFinitePoints(segmentPoints)) {
        return null;
    }

    const centerPath: readonly RoadPoint[] =
        segment.controlPoint === undefined
            ? segmentPoints
            : createCurvedRoadPath([
                  ...segmentPoints.slice(0, 1),
                  segment.controlPoint,
                  ...segmentPoints.slice(1),
              ]);

    return isValidCenterPath(centerPath) ? centerPath : null;
}

function appendDirectionalLanes(
    lanes: Lane[],
    segment: RoadSegment,
    centerPath: readonly RoadPoint[],
    direction: LaneDirection,
    laneCount: number,
    laneWidth: number,
    totalLaneCount: number,
): void {
    for (let index: number = 0; index < laneCount; index += 1) {
        const offset: number = calculateLaneOffset(
            direction,
            index,
            laneWidth,
            totalLaneCount,
        );
        const centerline: readonly RoadPoint[] = createLaneCenterline(
            centerPath,
            offset,
            direction,
        );

        if (isValidCenterPath(centerline)) {
            lanes.push(
                createLane(segment, index, direction, laneWidth, centerline),
            );
        }
    }
}

function createLaneCenterline(
    centerPath: readonly RoadPoint[],
    offset: number,
    direction: LaneDirection,
): readonly RoadPoint[] {
    const offsetPath: readonly RoadPoint[] = centerPath.map(
        (_, pointIndex: number) =>
            calculatePathOffsetPoint(centerPath, pointIndex, offset),
    );

    return direction === 'forward' ? offsetPath : [...offsetPath].reverse();
}

function createLane(
    segment: RoadSegment,
    index: number,
    direction: LaneDirection,
    width: number,
    centerline: readonly RoadPoint[],
): Lane {
    const immutableCenterline: readonly RoadPoint[] = Object.freeze(
        centerline.map((point: RoadPoint) => Object.freeze({ ...point })),
    );
    const connectivity: LaneConnectivity = Object.freeze({
        incomingLaneIds: Object.freeze([]),
        outgoingLaneIds: Object.freeze([]),
    });

    return Object.freeze({
        id: `${segment.id}:${direction}:${index}`,
        segmentId: segment.id,
        index,
        direction,
        startNodeId:
            direction === 'forward' ? segment.startNodeId : segment.endNodeId,
        endNodeId:
            direction === 'forward' ? segment.endNodeId : segment.startNodeId,
        centerline: immutableCenterline,
        width,
        connectivity,
    });
}

function getLaneLayout(profile: RoadProfile): LaneLayout {
    switch (profile) {
        case 'one-way-one-lane':
            return { forwardLaneCount: 1, backwardLaneCount: 0 };
        case 'one-way-two-lane':
            return { forwardLaneCount: 2, backwardLaneCount: 0 };
        case 'one-way-four-lane':
            return { forwardLaneCount: 4, backwardLaneCount: 0 };
        case 'two-lane':
            return { forwardLaneCount: 1, backwardLaneCount: 1 };
        case 'four-lane':
            return { forwardLaneCount: 2, backwardLaneCount: 2 };
    }
}

function calculateLaneOffset(
    direction: LaneDirection,
    laneIndex: number,
    laneWidth: number,
    totalLaneCount: number,
): number {
    // In the XZ plane, the positive path normal is the vehicle's right side.
    const rightmostOffset: number =
        getRoadHalfWidth(totalLaneCount, laneWidth) - laneWidth / 2;
    const rightRelativeOffset: number =
        rightmostOffset - laneIndex * laneWidth;

    return direction === 'forward' ? rightRelativeOffset : -rightRelativeOffset;
}

function getRoadHalfWidth(totalLaneCount: number, laneWidth: number): number {
    return (totalLaneCount * laneWidth) / 2;
}

function isValidCenterPath(points: readonly RoadPoint[]): boolean {
    return (
        points.length >= 2 &&
        areFinitePoints(points) &&
        calculateRoadPathLength(points) > MINIMUM_PATH_LENGTH
    );
}

function areFinitePoints(points: readonly RoadPoint[]): boolean {
    return points.every(
        (point: RoadPoint) =>
            Number.isFinite(point.x) && Number.isFinite(point.z),
    );
}

function compareRoadSegments(first: RoadSegment, second: RoadSegment): number {
    return first.id.localeCompare(second.id);
}
