import type { RoadPoint } from '#/roads/model';
import type {
    Lane,
    LaneConnection,
    LaneConnectionTrajectory,
    LaneConnectionTrajectoryIssue,
    LaneId,
} from './laneGraph';

/** Contains physical trajectories and explicit construction issues. */
export interface ResolvedLaneConnectionTrajectories {
    readonly trajectories: readonly LaneConnectionTrajectory[];
    readonly issues: readonly LaneConnectionTrajectoryIssue[];
}

interface LaneTangent {
    readonly x: number;
    readonly z: number;
}

const COINCIDENT_POINT_EPSILON: number = 0.000001;
const CURVE_HANDLE_FACTOR: number = 0.45;
const CURVE_MAX_HANDLE_LENGTH: number = 2;
const CURVE_SUBDIVISIONS: number = 12;
const STRAIGHT_TANGENT_DOT_PRODUCT: number = Math.cos(Math.PI / 6);

/**
 * Builds deterministic tangent-continuous paths for directed lane connections.
 *
 * Coincident straight endpoints need no geometric bridge and use one point.
 */
export function resolveLaneConnectionTrajectories(
    lanes: readonly Lane[],
    connections: readonly LaneConnection[],
): ResolvedLaneConnectionTrajectories {
    const lanesById: ReadonlyMap<LaneId, Lane> = new Map(
        lanes.map((lane: Lane) => [lane.id, lane]),
    );
    const trajectories: LaneConnectionTrajectory[] = [];
    const issues: LaneConnectionTrajectoryIssue[] = [];

    for (const connection of [...connections].sort(compareConnections)) {
        appendConnectionTrajectory(trajectories, issues, lanesById, connection);
    }

    return Object.freeze({
        trajectories: Object.freeze(trajectories),
        issues: Object.freeze(issues),
    });
}

function appendConnectionTrajectory(
    trajectories: LaneConnectionTrajectory[],
    issues: LaneConnectionTrajectoryIssue[],
    lanesById: ReadonlyMap<LaneId, Lane>,
    connection: LaneConnection,
): void {
    const sourceLane: Lane | undefined = lanesById.get(connection.sourceLaneId);
    const targetLane: Lane | undefined = lanesById.get(connection.targetLaneId);

    if (sourceLane === undefined || targetLane === undefined) {
        issues.push(createTrajectoryIssue(connection, 'missing-lane'));
        return;
    }

    const result: LaneConnectionTrajectory | LaneConnectionTrajectoryIssue =
        createConnectionTrajectory(connection, sourceLane, targetLane);

    if ('points' in result) {
        trajectories.push(result);
    } else {
        issues.push(result);
    }
}

function createConnectionTrajectory(
    connection: LaneConnection,
    sourceLane: Lane,
    targetLane: Lane,
): LaneConnectionTrajectory | LaneConnectionTrajectoryIssue {
    const startPoint: RoadPoint | undefined = sourceLane.centerline.at(-1);
    const endPoint: RoadPoint | undefined = targetLane.centerline[0];
    const sourceTangent: LaneTangent | null = getLaneEndTangent(sourceLane);
    const targetTangent: LaneTangent | null = getLaneStartTangent(targetLane);

    if (
        startPoint === undefined ||
        endPoint === undefined ||
        sourceTangent === null ||
        targetTangent === null
    ) {
        return createTrajectoryIssue(connection, 'invalid-lane-tangent');
    }

    return createTrajectoryFromEndpoints(
        connection,
        startPoint,
        endPoint,
        sourceTangent,
        targetTangent,
    );
}

function createTrajectoryFromEndpoints(
    connection: LaneConnection,
    startPoint: RoadPoint,
    endPoint: RoadPoint,
    sourceTangent: LaneTangent,
    targetTangent: LaneTangent,
): LaneConnectionTrajectory | LaneConnectionTrajectoryIssue {
    const distance: number = calculateDistance(startPoint, endPoint);

    if (distance <= COINCIDENT_POINT_EPSILON) {
        return createCoincidentTrajectory(
            connection,
            startPoint,
            sourceTangent,
            targetTangent,
        );
    }

    const handleLength: number = Math.min(
        distance * CURVE_HANDLE_FACTOR,
        CURVE_MAX_HANDLE_LENGTH,
    );
    const firstControlPoint: RoadPoint = offsetPoint(
        startPoint,
        sourceTangent,
        handleLength,
    );
    const secondControlPoint: RoadPoint = offsetPoint(
        endPoint,
        targetTangent,
        -handleLength,
    );

    return createTrajectory(
        connection,
        sampleCubicBezier(
            startPoint,
            firstControlPoint,
            secondControlPoint,
            endPoint,
        ),
    );
}

function createCoincidentTrajectory(
    connection: LaneConnection,
    point: RoadPoint,
    sourceTangent: LaneTangent,
    targetTangent: LaneTangent,
): LaneConnectionTrajectory | LaneConnectionTrajectoryIssue {
    const tangentDotProduct: number =
        sourceTangent.x * targetTangent.x + sourceTangent.z * targetTangent.z;

    if (tangentDotProduct < STRAIGHT_TANGENT_DOT_PRODUCT) {
        return createTrajectoryIssue(connection, 'coincident-turn-endpoints');
    }

    return createTrajectory(connection, [point]);
}

function createTrajectory(
    connection: LaneConnection,
    points: readonly RoadPoint[],
): LaneConnectionTrajectory {
    return Object.freeze({
        connectionId: connection.id,
        points: Object.freeze(
            points.map((point: RoadPoint) => Object.freeze({ ...point })),
        ),
    });
}

function createTrajectoryIssue(
    connection: LaneConnection,
    reason: LaneConnectionTrajectoryIssue['reason'],
): LaneConnectionTrajectoryIssue {
    return Object.freeze({ connectionId: connection.id, reason });
}

function sampleCubicBezier(
    startPoint: RoadPoint,
    firstControlPoint: RoadPoint,
    secondControlPoint: RoadPoint,
    endPoint: RoadPoint,
): readonly RoadPoint[] {
    return Array.from({ length: CURVE_SUBDIVISIONS + 1 }, (_, index: number) =>
        calculateCubicBezierPoint(
            startPoint,
            firstControlPoint,
            secondControlPoint,
            endPoint,
            index / CURVE_SUBDIVISIONS,
        ),
    );
}

function calculateCubicBezierPoint(
    startPoint: RoadPoint,
    firstControlPoint: RoadPoint,
    secondControlPoint: RoadPoint,
    endPoint: RoadPoint,
    progress: number,
): RoadPoint {
    const inverseProgress: number = 1 - progress;

    return {
        x:
            inverseProgress ** 3 * startPoint.x +
            3 * inverseProgress ** 2 * progress * firstControlPoint.x +
            3 * inverseProgress * progress ** 2 * secondControlPoint.x +
            progress ** 3 * endPoint.x,
        z:
            inverseProgress ** 3 * startPoint.z +
            3 * inverseProgress ** 2 * progress * firstControlPoint.z +
            3 * inverseProgress * progress ** 2 * secondControlPoint.z +
            progress ** 3 * endPoint.z,
    };
}

function getLaneEndTangent(lane: Lane): LaneTangent | null {
    return getLaneTangent(lane.centerline.at(-2), lane.centerline.at(-1));
}

function getLaneStartTangent(lane: Lane): LaneTangent | null {
    return getLaneTangent(lane.centerline[0], lane.centerline[1]);
}

function getLaneTangent(
    from: RoadPoint | undefined,
    to: RoadPoint | undefined,
): LaneTangent | null {
    if (from === undefined || to === undefined) {
        return null;
    }

    const x: number = to.x - from.x;
    const z: number = to.z - from.z;
    const length: number = Math.hypot(x, z);

    return length <= COINCIDENT_POINT_EPSILON
        ? null
        : { x: x / length, z: z / length };
}

function offsetPoint(
    point: RoadPoint,
    tangent: LaneTangent,
    distance: number,
): RoadPoint {
    return {
        x: point.x + tangent.x * distance,
        z: point.z + tangent.z * distance,
    };
}

function calculateDistance(first: RoadPoint, second: RoadPoint): number {
    return Math.hypot(second.x - first.x, second.z - first.z);
}

function compareConnections(
    first: LaneConnection,
    second: LaneConnection,
): number {
    return first.id.localeCompare(second.id);
}
