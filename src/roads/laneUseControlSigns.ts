import type { RoadPoint } from '#/roads/model';
import { getSegmentShoulderWidth, type RoadNetwork } from '#/roads/network';
import type { TrafficSignApproach } from '#/roads/trafficSigns';
import {
    createApproachAnchorAtDistance,
    type TrafficSignApproachAnchor,
} from '#/traffic/signs/trafficSignPlacement';
import type {
    Lane,
    LaneGraph,
    LaneMovementType,
} from '#/traffic/lanes/laneGraph';
import { getLaneEndTangent } from '#/traffic/lanes/laneTangents';
import {
    getLaneUseSignClearanceRadius,
    getPedestrianSignClearanceRadius,
} from '#/roads/trafficSignDimensions';
import { calculateDistance } from '#/roads/roadNetworkPrimitives';

export type LaneUseControlSignType = 'r3-7-left' | 'r3-7-right' | 'r3-8';

export interface LaneUseControlSign extends TrafficSignApproach {
    readonly headingRadians: number;
    readonly id: string;
    readonly lanes: readonly (readonly LaneMovementType[])[];
    readonly position: RoadPoint;
    readonly type: LaneUseControlSignType;
}

export type LaneUseControlSignPlacementIssue =
    'approach-too-short' | 'roadside-conflict' | 'sign-conflict';

export interface LaneUseControlSignDiagnostic extends TrafficSignApproach {
    readonly reason: LaneUseControlSignPlacementIssue;
}

export interface LaneUseControlSignResolution {
    readonly diagnostics: readonly LaneUseControlSignDiagnostic[];
    readonly signs: readonly LaneUseControlSign[];
}

export interface LaneUseControlSignContext {
    readonly obstaclePositions: readonly RoadPoint[];
    readonly sidewalkWidth: number;
}

interface OccupiedSignPosition {
    readonly position: RoadPoint;
    readonly clearanceRadius: number;
}

const SIGN_ADVANCE_DISTANCE: number = 4;
const SIGN_ADVANCE_STEP: number = 0.5;
const SIGN_MAXIMUM_EXTRA_ADVANCE: number = 3;
const SIGN_ROADSIDE_CLEARANCE: number = 0.1;
const DEFAULT_CONTEXT: LaneUseControlSignContext = Object.freeze({
    obstaclePositions: Object.freeze([]),
    sidewalkWidth: 0,
});

/**
 * Resolves roadside lane-use signs from the effective lane connections.
 *
 * R3-8 is limited to the published two- and three-lane layouts. A two-lane
 * approach with one exclusive outer turn lane uses R3-7 instead, preventing
 * duplicate lane-control information on the same approach.
 */
export function buildLaneUseControlSigns(
    network: RoadNetwork,
    graph: LaneGraph,
    context: LaneUseControlSignContext = DEFAULT_CONTEXT,
): LaneUseControlSignResolution {
    const signs: LaneUseControlSign[] = [];
    const diagnostics: LaneUseControlSignDiagnostic[] = [];
    const lanesByApproach = groupIncomingLanes(network, graph);
    const occupiedPositions: OccupiedSignPosition[] =
        context.obstaclePositions.map((position) => ({
            clearanceRadius: getPedestrianSignClearanceRadius(),
            position,
        }));

    for (const [key, lanes] of lanesByApproach) {
        const [nodeId, segmentId] = key.split('|');
        const approach: TrafficSignApproach = { nodeId, segmentId };
        const laneMovements = resolveLaneMovements(lanes, graph);
        if (laneMovements === null || !hasDistinctMovements(laneMovements)) {
            continue;
        }

        const type: LaneUseControlSignType | null = selectSignType(
            lanes,
            laneMovements,
        );
        if (type === null) {
            continue;
        }

        const side: -1 | 1 = type === 'r3-7-left' ? -1 : 1;
        const placement = findAvailablePosition(
            graph,
            approach,
            lanes,
            type,
            side,
            laneMovements.length,
            context.sidewalkWidth / 2 +
                getSegmentShoulderWidth(network, segmentId),
            occupiedPositions,
        );
        if (placement.position === null || placement.anchor === null) {
            diagnostics.push({ ...approach, reason: placement.reason });
            continue;
        }

        const sign: LaneUseControlSign = Object.freeze({
            headingRadians: Math.atan2(
                placement.anchor.tangent.z,
                placement.anchor.tangent.x,
            ),
            id: `lane-use:${nodeId}:${segmentId}:${type}`,
            lanes: Object.freeze(
                (type === 'r3-8'
                    ? [...laneMovements].reverse()
                    : [laneMovements[type === 'r3-7-left' ? 1 : 0]]
                )
                    .filter(
                        (movements): movements is readonly LaneMovementType[] =>
                            movements !== undefined,
                    )
                    .map((movements) => Object.freeze([...movements])),
            ),
            nodeId,
            position: Object.freeze(placement.position),
            segmentId,
            type,
        });
        signs.push(sign);
        occupiedPositions.push({
            clearanceRadius: getLaneUseSignClearanceRadius(
                type,
                laneMovements.length,
            ),
            position: sign.position,
        });
    }

    return Object.freeze({
        diagnostics: Object.freeze(diagnostics),
        signs: Object.freeze(signs),
    });
}

function findAvailablePosition(
    graph: LaneGraph,
    approach: TrafficSignApproach,
    lanes: readonly Lane[],
    type: LaneUseControlSignType,
    side: -1 | 1,
    laneCount: number,
    roadsideOffset: number,
    occupiedPositions: readonly OccupiedSignPosition[],
): {
    readonly anchor: TrafficSignApproachAnchor | null;
    readonly position: RoadPoint | null;
    readonly reason: LaneUseControlSignPlacementIssue;
} {
    const signClearanceRadius: number = getLaneUseSignClearanceRadius(
        type,
        laneCount,
    );
    let hasRoadsidePosition: boolean = false;
    let lastAnchor: TrafficSignApproachAnchor | null = null;

    for (
        let advance: number = SIGN_ADVANCE_DISTANCE;
        advance <= SIGN_ADVANCE_DISTANCE + SIGN_MAXIMUM_EXTRA_ADVANCE;
        advance += SIGN_ADVANCE_STEP
    ) {
        const anchor = createApproachAnchorAtDistance(graph, approach, advance);
        if (anchor === null) break;
        lastAnchor = anchor;

        const roadsideApproachLane =
            type === 'r3-7-left' ? lanes.at(-1) : lanes[0];
        const roadsideLane = anchor.lanes.find(
            (laneAnchor) => laneAnchor.lane.id === roadsideApproachLane?.id,
        );
        if (roadsideLane === undefined) continue;

        const lateralOffset: number =
            roadsideLane.lane.width / 2 +
            roadsideOffset +
            SIGN_ROADSIDE_CLEARANCE;
        const position: RoadPoint = {
            x:
                roadsideLane.point.x -
                roadsideLane.tangent.z * lateralOffset * side,
            z:
                roadsideLane.point.z +
                roadsideLane.tangent.x * lateralOffset * side,
        };
        if (!isRoadsidePositionClear(position, lanes, graph, lateralOffset)) {
            continue;
        }
        hasRoadsidePosition = true;

        const isUnoccupied: boolean = occupiedPositions.every(
            (occupied) =>
                calculateDistance(position, occupied.position) >=
                signClearanceRadius + occupied.clearanceRadius,
        );
        if (isUnoccupied) {
            return { anchor, position, reason: 'sign-conflict' };
        }
    }

    return {
        anchor: lastAnchor,
        position: null,
        reason:
            lastAnchor === null
                ? 'approach-too-short'
                : hasRoadsidePosition
                  ? 'sign-conflict'
                  : 'roadside-conflict',
    };
}

function groupIncomingLanes(
    network: RoadNetwork,
    graph: LaneGraph,
): ReadonlyMap<string, readonly Lane[]> {
    const junctionNodeIds: ReadonlySet<string> = new Set(
        network.nodes
            .filter(
                (node) =>
                    network.segments.filter(
                        (segment) =>
                            segment.startNodeId === node.id ||
                            segment.endNodeId === node.id,
                    ).length >= 2,
            )
            .map((node) => node.id),
    );
    const grouped = new Map<string, Lane[]>();

    for (const lane of graph.lanes) {
        if (!junctionNodeIds.has(lane.endNodeId)) {
            continue;
        }
        const key: string = `${lane.endNodeId}|${lane.segmentId}`;
        const approachLanes: Lane[] = grouped.get(key) ?? [];
        approachLanes.push(lane);
        grouped.set(key, approachLanes);
    }

    return new Map(
        [...grouped.entries()]
            .sort(([firstKey], [secondKey]) =>
                firstKey.localeCompare(secondKey),
            )
            .map(([key, lanes]) => [
                key,
                Object.freeze(lanes.sort(compareLanesFromDriverPerspective)),
            ]),
    );
}

function compareLanesFromDriverPerspective(first: Lane, second: Lane): number {
    const firstTangent = getLaneEndTangent(first);
    const secondTangent = getLaneEndTangent(second);
    const firstPoint = first.centerline.at(-1);
    const secondPoint = second.centerline.at(-1);

    if (
        firstTangent === null ||
        secondTangent === null ||
        firstPoint === undefined ||
        secondPoint === undefined
    ) {
        return first.index - second.index;
    }

    const firstRightPosition: number =
        firstPoint.x * -firstTangent.z + firstPoint.z * firstTangent.x;
    const secondRightPosition: number =
        secondPoint.x * -secondTangent.z + secondPoint.z * secondTangent.x;

    return secondRightPosition - firstRightPosition;
}

function resolveLaneMovements(
    lanes: readonly Lane[],
    graph: LaneGraph,
): readonly (readonly LaneMovementType[])[] | null {
    const movements: (readonly LaneMovementType[])[] = [];

    for (const lane of lanes) {
        const laneMovements: readonly LaneMovementType[] = [
            ...new Set(
                graph.connections
                    .filter((connection) => connection.sourceLaneId === lane.id)
                    .map((connection) => connection.movement),
            ),
        ].sort(compareMovements);

        if (laneMovements.length === 0) {
            return null;
        }
        movements.push(Object.freeze(laneMovements));
    }

    return Object.freeze(movements);
}

function selectSignType(
    lanes: readonly Lane[],
    movements: readonly (readonly LaneMovementType[])[],
): LaneUseControlSignType | null {
    if (lanes.length === 2) {
        const rightLane = movements[0];
        const leftLane = movements[1];
        if (
            rightLane?.length === 1 &&
            rightLane[0] === 'right' &&
            leftLane?.includes('straight')
        ) {
            return 'r3-7-right';
        }
        if (
            leftLane?.length === 1 &&
            leftLane[0] === 'left' &&
            rightLane?.includes('straight')
        ) {
            return 'r3-7-left';
        }
    }

    return lanes.length >= 2 && lanes.length <= 3 ? 'r3-8' : null;
}

function hasDistinctMovements(
    movements: readonly (readonly LaneMovementType[])[],
): boolean {
    return new Set(movements.map((lane) => lane.join(','))).size > 1;
}

function isRoadsidePositionClear(
    position: RoadPoint,
    approachLanes: readonly Lane[],
    graph: LaneGraph,
    lateralOffset: number,
): boolean {
    const approachLaneIds: ReadonlySet<string> = new Set(
        approachLanes.map((lane) => lane.id),
    );
    return graph.lanes.every((lane) => {
        if (approachLaneIds.has(lane.id)) {
            return true;
        }
        return (
            distanceToPolyline(position, lane.centerline) >=
            lane.width / 2 + Math.max(0.75, lateralOffset * 0.35)
        );
    });
}

function distanceToPolyline(
    point: RoadPoint,
    points: readonly RoadPoint[],
): number {
    let nearest: number = Number.POSITIVE_INFINITY;
    for (let index = 1; index < points.length; index += 1) {
        const start = points[index - 1];
        const end = points[index];
        const dx: number = end.x - start.x;
        const dz: number = end.z - start.z;
        const lengthSquared: number = dx * dx + dz * dz;
        const progress: number =
            lengthSquared === 0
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
        nearest = Math.min(
            nearest,
            calculateDistance(point, {
                x: start.x + dx * progress,
                z: start.z + dz * progress,
            }),
        );
    }
    return nearest;
}

function compareMovements(
    first: LaneMovementType,
    second: LaneMovementType,
): number {
    const order: Readonly<Record<LaneMovementType, number>> = {
        left: 0,
        straight: 1,
        right: 2,
    };
    return order[first] - order[second];
}
