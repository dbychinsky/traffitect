import { getRoadProfileDescriptor, type RoadPoint } from '#/roads/model';
import { REGION_PRESETS } from '#/config/regions/regionConfig';
import type { RoadNetwork } from '#/roads/network';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import type {
    RoadRenderLayout,
    RoadRenderSection,
    RoadPavementLayout,
} from '#/roads/roadGeometryTypes';
import type { CrosswalkStripeMarking } from '#/roads/markings/crosswalkMarkings';
import { doesCircleIntersectRenderedPavement } from '#/roads/roadPavement';
import { getRoadPathPose } from '#/roads/markings/roadMarkingPathGeometry';
import type {
    Lane,
    LaneConnection,
    LaneGraph,
    LaneMovementType,
} from '#/traffic/lanes/laneGraph';
import {
    validateTrafficSignalController,
    type JunctionTrafficSignalController,
} from '#/traffic/signals/trafficSignalProgram';
import {
    JUNCTION_CROSSING_STOP_GAP,
    JUNCTION_STOP_LINE_DISTANCE,
} from '#/traffic/vehicles/vehicleSimulationConstants';
import type { JunctionCrossingStop } from '#/traffic/vehicles/vehicleSimulationTypes';
import { LARGEST_PASSENGER_CAR_DIMENSIONS } from '#/traffic/vehicles/vehicleTypes';
import { calculateRoadPathLength } from '#/roads/roadNetworkPrimitives';

const SIGNAL_HEAD_DISTANCE: number = 0.3;
/** Places the signal head at a vehicle-relative scale above the road. */
export const SIGNAL_HEAD_HEIGHT: number =
    LARGEST_PASSENGER_CAR_DIMENSIONS.length * 0.8;
/** Half of the signal housing height, in scene metres. */
export const SIGNAL_HEAD_HALF_HEIGHT: number = 0.135;
/** Height of the mast arm and its connection to the vertical pole. */
export const SIGNAL_SUPPORT_HEIGHT: number =
    SIGNAL_HEAD_HEIGHT + SIGNAL_HEAD_HALF_HEIGHT;
const SIGNAL_SUPPORT_OFFSET: number = 0.18;
/** Radius of the pole footprint at ground level. */
export const SIGNAL_POLE_RADIUS: number = 0.018;
const SUPPORT_CLEARANCE: number = 0.7;
const SUPPORT_LONGITUDINAL_OFFSETS: readonly number[] = [
    0, 0.5, 1, 1.5, 2, 3, 4, 5, 6,
];
const MOVEMENT_ORDER: Readonly<Record<LaneMovementType, number>> = {
    left: 0,
    straight: 1,
    right: 2,
};

/** Identifies one physical signal head by its controlled connections. */
export type TrafficSignalHeadId = string;

/** Describes the shape of the green and yellow indications. */
export type TrafficSignalHeadIndication = 'circular' | 'left' | 'right';

export interface TrafficSignalPlacement {
    readonly headId: TrafficSignalHeadId;
    readonly connectionId: string;
    readonly connectionIds: readonly string[];
    readonly indication: TrafficSignalHeadIndication;
    readonly isRedCircular: boolean;
    readonly headPosition: RoadPoint & { readonly y: number };
    readonly isEnabled: boolean;
    readonly movement: LaneMovementType;
    readonly nodeId: string;
    readonly polePosition: RoadPoint | null;
    readonly supportDiagnostic: 'no-valid-support' | null;
    readonly rotationY: number;
    readonly isSupportPrimary: boolean;
    readonly isStopLinePrimary: boolean;
    readonly stopLineEnd: RoadPoint;
    readonly stopLineStart: RoadPoint;
}

/**
 * Places compatible movement groups on their incoming physical lanes.
 */
export function createTrafficSignalPlacements(
    network: RoadNetwork,
    graph: LaneGraph,
    crossingStops: readonly JunctionCrossingStop[] = [],
    additionalSignPositions: readonly RoadPoint[] = [],
    crosswalkStripes: readonly CrosswalkStripeMarking[] = [],
): readonly TrafficSignalPlacement[] {
    const stopDistancesByApproach = new Map(
        crossingStops.map((stop) => [
            `${stop.nodeId}|${stop.segmentId}`,
            stop.distance + JUNCTION_CROSSING_STOP_GAP,
        ]),
    );
    const controllersByNodeId = new Map(
        (network.trafficSignalControllers ?? [])
            .filter(
                (controller) =>
                    validateTrafficSignalController(graph, controller) === null,
            )
            .map((controller) => [controller.nodeId, controller]),
    );
    if (controllersByNodeId.size === 0) {
        return Object.freeze([]);
    }
    const lanesById: ReadonlyMap<string, Lane> = new Map(
        graph.lanes.map((lane) => [lane.id, lane]),
    );
    const segmentsById = new Map(
        network.segments.map((segment) => [segment.id, segment]),
    );
    const layout: RoadRenderLayout = createRoadRenderLayout(network);
    const supportLayout: RoadPavementLayout = {
        sections: layout.sections,
        junctions: [
            ...layout.junctions,
            ...crosswalkStripes.map((stripe) => ({
                points: stripe.corners,
                pathPoints: null,
                pathProfiles: null,
            })),
        ],
    };
    const sectionsById = new Map(
        layout.sections.map((section) => [section.id, section]),
    );
    const connectionsByApproach = new Map<string, typeof graph.connections>();
    for (const connection of graph.connections) {
        const lane = lanesById.get(connection.sourceLaneId);
        if (lane === undefined || lane.endNodeId !== connection.nodeId) {
            continue;
        }
        const key: string = `${connection.nodeId}|${lane.segmentId}`;
        connectionsByApproach.set(key, [
            ...(connectionsByApproach.get(key) ?? []),
            connection,
        ]);
    }
    const firstConnectionByApproach = new Map(
        [...connectionsByApproach.entries()].map(([key, connections]) => [
            key,
            [...connections].sort((first, second) =>
                first.id.localeCompare(second.id),
            )[0]?.id,
        ]),
    );
    const firstConnectionByLane = new Map<string, string>();
    for (const connection of [...graph.connections].sort((a, b) =>
        a.id.localeCompare(b.id),
    )) {
        if (!firstConnectionByLane.has(connection.sourceLaneId)) {
            firstConnectionByLane.set(connection.sourceLaneId, connection.id);
        }
    }
    const supportPositionsByApproach: Map<string, RoadPoint | null> = new Map();
    const occupiedSupportPositions: RoadPoint[] = [];
    const signPositions: readonly RoadPoint[] = [
        ...(network.trafficSigns ?? []).map((sign) => sign.position),
        ...additionalSignPositions,
    ];
    const placements: TrafficSignalPlacement[] = [];

    for (const connection of [...graph.connections].sort((a, b) =>
        a.id.localeCompare(b.id),
    )) {
        const controller = controllersByNodeId.get(connection.nodeId);
        if (controller === undefined) {
            continue;
        }
        const lane = lanesById.get(connection.sourceLaneId);
        const segment =
            lane === undefined ? undefined : segmentsById.get(lane.segmentId);
        if (
            lane === undefined ||
            segment === undefined ||
            lane.endNodeId !== connection.nodeId
        ) {
            continue;
        }
        const tangent = getIncomingTangent(lane);
        if (tangent === null) {
            continue;
        }
        const signalPoint = getPointFromEnd(lane, SIGNAL_HEAD_DISTANCE);
        const stopDistance =
            stopDistancesByApproach.get(
                `${connection.nodeId}|${lane.segmentId}`,
            ) ?? JUNCTION_STOP_LINE_DISTANCE;
        const stopPoint = getPointFromEnd(lane, stopDistance);
        if (signalPoint === null || stopPoint === null) {
            continue;
        }
        const rightSide: RoadPoint = { x: tangent.z, z: -tangent.x };
        const driverRight: RoadPoint = { x: -tangent.z, z: tangent.x };
        const halfStopWidth: number = lane.width / 2 - 0.02;
        const approachKey: string = `${connection.nodeId}|${lane.segmentId}`;
        const laneConnections = [
            ...(connectionsByApproach.get(approachKey) ?? []),
        ].filter((candidate) => candidate.sourceLaneId === lane.id);
        const heads = groupLaneConnections(laneConnections, controller);
        const movementIndex: number = heads.findIndex((head) =>
            head.connections.some(
                (candidate) => candidate.id === connection.id,
            ),
        );
        const head = heads[movementIndex];
        if (head === undefined || head.connections[0].id !== connection.id) {
            continue;
        }
        const movementOffset: number =
            (movementIndex - (heads.length - 1) / 2) *
            Math.min(0.18, lane.width / heads.length);
        const headX: number = signalPoint.x + driverRight.x * movementOffset;
        const headZ: number = signalPoint.z + driverRight.z * movementOffset;
        const isPrimary: boolean =
            firstConnectionByApproach.get(approachKey) === connection.id;
        let polePosition = supportPositionsByApproach.get(approachKey);
        if (!supportPositionsByApproach.has(approachKey)) {
            polePosition = resolveSupportPosition(
                sectionsById.get(segment.id),
                lane.direction,
                supportLayout,
                [...signPositions, ...occupiedSupportPositions],
            );
            supportPositionsByApproach.set(approachKey, polePosition);
            if (polePosition !== null) {
                occupiedSupportPositions.push(polePosition);
            }
        }
        placements.push(
            Object.freeze({
                headId: JSON.stringify(head.connections.map((item) => item.id)),
                connectionId: connection.id,
                connectionIds: Object.freeze(
                    head.connections.map((item) => item.id),
                ),
                indication: head.indication,
                isRedCircular: head.isRedCircular,
                headPosition: Object.freeze({
                    x: headX,
                    y: SIGNAL_HEAD_HEIGHT,
                    z: headZ,
                }),
                movement: connection.movement,
                nodeId: connection.nodeId,
                isEnabled: controller.enabled,
                polePosition:
                    polePosition === null || polePosition === undefined
                        ? null
                        : Object.freeze(polePosition),
                supportDiagnostic:
                    polePosition == null ? 'no-valid-support' : null,
                rotationY: Math.atan2(-tangent.x, -tangent.z),
                isSupportPrimary: isPrimary,
                isStopLinePrimary:
                    firstConnectionByLane.get(lane.id) === connection.id,
                stopLineEnd: Object.freeze({
                    x: stopPoint.x + rightSide.x * halfStopWidth,
                    z: stopPoint.z + rightSide.z * halfStopWidth,
                }),
                stopLineStart: Object.freeze({
                    x: stopPoint.x - rightSide.x * halfStopWidth,
                    z: stopPoint.z - rightSide.z * halfStopWidth,
                }),
            }),
        );
    }

    return Object.freeze(placements);
}

interface LaneSignalHead {
    readonly connections: LaneConnection[];
    readonly indication: TrafficSignalHeadIndication;
    readonly isRedCircular: boolean;
}

function groupLaneConnections(
    connections: readonly LaneConnection[],
    controller: JunctionTrafficSignalController,
): LaneSignalHead[] {
    const groups = new Map<string, LaneConnection[]>();
    for (const connection of [...connections].sort((a, b) =>
        a.id.localeCompare(b.id),
    )) {
        const permission = controller.movementPermissions?.find(
            (item) => item.connectionId === connection.id,
        );
        const rightAllowed =
            permission?.kind !== 'prohibited' &&
            (permission?.rightOnRedPolicy ??
                controller.rightOnRedPolicy ??
                REGION_PRESETS.US.rightOnRedPolicy) === 'allowed';
        const direction =
            connection.movement === 'left' && permission?.kind !== 'permissive'
                ? 'left'
                : connection.movement === 'right' && !rightAllowed
                  ? 'right'
                  : 'circular';
        const phaseMembership = controller.phases.map((phase) =>
            phase.movementConnectionIds.includes(connection.id),
        );
        const key = JSON.stringify([
            direction,
            permission?.kind === 'prohibited',
            phaseMembership,
        ]);
        const group = groups.get(key) ?? [];
        group.push(connection);
        groups.set(key, group);
    }
    return [...groups.values()]
        .map((group): LaneSignalHead => {
            const first = group[0];
            const permission = controller.movementPermissions?.find(
                (item) => item.connectionId === first.id,
            );
            const isRightOnly = group.every(
                (item) => item.movement === 'right',
            );
            const rightAllowed =
                permission?.kind !== 'prohibited' &&
                (permission?.rightOnRedPolicy ??
                    controller.rightOnRedPolicy ??
                    REGION_PRESETS.US.rightOnRedPolicy) === 'allowed';
            const indication = isRightOnly
                ? 'right'
                : group.some(
                        (item) =>
                            item.movement === 'left' &&
                            controller.movementPermissions?.find(
                                (entry) => entry.connectionId === item.id,
                            )?.kind !== 'permissive',
                    )
                  ? 'left'
                  : 'circular';
            return {
                connections: group,
                indication,
                isRedCircular:
                    indication === 'circular' || (isRightOnly && rightAllowed),
            };
        })
        .sort(
            (first, second) =>
                Math.min(
                    ...first.connections.map(
                        (item) => MOVEMENT_ORDER[item.movement],
                    ),
                ) -
                    Math.min(
                        ...second.connections.map(
                            (item) => MOVEMENT_ORDER[item.movement],
                        ),
                    ) ||
                first.connections[0].id.localeCompare(second.connections[0].id),
        );
}

function resolveSupportPosition(
    section: RoadRenderSection | undefined,
    direction: Lane['direction'],
    layout: RoadPavementLayout,
    obstacles: readonly RoadPoint[],
): RoadPoint | null {
    if (section === undefined) return null;
    const length = calculateRoadPathLength(section.pathPoints);
    const descriptor = getRoadProfileDescriptor(section.profile);
    const offset =
        direction === 'forward'
            ? descriptor.rightBoundaryOffset + SIGNAL_SUPPORT_OFFSET
            : descriptor.leftBoundaryOffset - SIGNAL_SUPPORT_OFFSET;
    for (const distance of SUPPORT_LONGITUDINAL_OFFSETS) {
        const setback = SIGNAL_HEAD_DISTANCE + distance;
        if (setback > length) continue;
        const pose = getRoadPathPose(
            section.pathPoints,
            direction === 'forward' ? 1 - setback / length : setback / length,
        );
        if (pose === null) continue;
        const position = {
            x: pose.point.x - pose.direction.z * offset,
            z: pose.point.z + pose.direction.x * offset,
        };
        if (isSupportClear(position, layout, obstacles)) return position;
    }
    return null;
}

function isSupportClear(
    position: RoadPoint,
    layout: RoadPavementLayout,
    obstacles: readonly RoadPoint[],
): boolean {
    if (
        obstacles.some(
            (obstacle) =>
                Math.hypot(position.x - obstacle.x, position.z - obstacle.z) <
                SUPPORT_CLEARANCE,
        )
    )
        return false;
    return !doesCircleIntersectRenderedPavement(
        layout,
        position,
        SIGNAL_POLE_RADIUS,
    );
}

function getIncomingTangent(lane: Lane): RoadPoint | null {
    if (lane.centerline.length < 2) {
        return null;
    }
    const end = lane.centerline.at(-1);
    const previous = lane.centerline.at(-2);
    if (end === undefined || previous === undefined) {
        return null;
    }
    const x = end.x - previous.x;
    const z = end.z - previous.z;
    const length = Math.hypot(x, z);
    return length === 0 ? null : { x: x / length, z: z / length };
}

function getPointFromEnd(lane: Lane, distance: number): RoadPoint | null {
    let remainingDistance: number = distance;
    for (
        let index: number = lane.centerline.length - 1;
        index > 0;
        index -= 1
    ) {
        const end = lane.centerline[index];
        const start = lane.centerline[index - 1];
        const segmentLength: number = Math.hypot(
            end.x - start.x,
            end.z - start.z,
        );
        if (segmentLength >= remainingDistance) {
            const ratio: number = remainingDistance / segmentLength;
            return {
                x: end.x + (start.x - end.x) * ratio,
                z: end.z + (start.z - end.z) * ratio,
            };
        }
        remainingDistance -= segmentLength;
    }
    return null;
}
