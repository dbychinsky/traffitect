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
const CURVE_HANDLE_FACTOR: number = 1 / 3;
const CURVE_MAX_HANDLE_LENGTH: number = 2;
const CURVE_SUBDIVISIONS: number = 24;
const CURVE_HANDLE_REDUCTION_FACTOR: number = 0.5;
const CURVE_HANDLE_ATTEMPTS: number = 6;
const TRAJECTORY_TANGENT_DOT_PRODUCT: number = 0.96;
const TRAJECTORY_TANGENT_ANGLE_TOLERANCE: number = 0.15;
const MAXIMUM_SAFE_TURN_ANGLE: number = (Math.PI * 5) / 6;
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

    const baseHandleLength: number = Math.min(
        distance * CURVE_HANDLE_FACTOR,
        CURVE_MAX_HANDLE_LENGTH,
    );

    for (
        let attempt: number = 0;
        attempt < CURVE_HANDLE_ATTEMPTS;
        attempt += 1
    ) {
        const handleLength: number =
            baseHandleLength * CURVE_HANDLE_REDUCTION_FACTOR ** attempt;
        const points: readonly RoadPoint[] = sampleCubicBezier(
            startPoint,
            offsetPoint(startPoint, sourceTangent, handleLength),
            offsetPoint(endPoint, targetTangent, -handleLength),
            endPoint,
        );

        if (isValidTrajectory(points, sourceTangent, targetTangent)) {
            return createTrajectory(connection, points);
        }
    }

    return createTrajectoryIssue(connection, 'invalid-trajectory');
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

function isValidTrajectory(
    points: readonly RoadPoint[],
    sourceTangent: LaneTangent,
    targetTangent: LaneTangent,
): boolean {
    if (
        points.length < 2 ||
        points.some(
            (point: RoadPoint) =>
                !Number.isFinite(point.x) || !Number.isFinite(point.z),
        )
    ) {
        return false;
    }

    const segmentDirections: readonly LaneTangent[] =
        getSegmentDirections(points);

    if (
        segmentDirections.length !== points.length - 1 ||
        segmentDirections.length === 0 ||
        dotProduct(segmentDirections[0], sourceTangent) <
            TRAJECTORY_TANGENT_DOT_PRODUCT ||
        dotProduct(segmentDirections.at(-1)!, targetTangent) <
            TRAJECTORY_TANGENT_DOT_PRODUCT ||
        hasSelfIntersection(points)
    ) {
        return false;
    }

    const sourceAngle: number = Math.atan2(sourceTangent.z, sourceTangent.x);
    const targetAngle: number = Math.atan2(targetTangent.z, targetTangent.x);
    const signedTurn: number = normalizeAngle(targetAngle - sourceAngle);

    if (Math.abs(signedTurn) >= MAXIMUM_SAFE_TURN_ANGLE) {
        return false;
    }

    return segmentDirections.every((direction: LaneTangent) => {
        const relativeAngle: number = normalizeAngle(
            Math.atan2(direction.z, direction.x) - sourceAngle,
        );
        const lowerBound: number = Math.min(0, signedTurn);
        const upperBound: number = Math.max(0, signedTurn);

        return (
            relativeAngle >= lowerBound - TRAJECTORY_TANGENT_ANGLE_TOLERANCE &&
            relativeAngle <= upperBound + TRAJECTORY_TANGENT_ANGLE_TOLERANCE
        );
    });
}

function getSegmentDirections(
    points: readonly RoadPoint[],
): readonly LaneTangent[] {
    const directions: LaneTangent[] = [];

    for (let index: number = 1; index < points.length; index += 1) {
        const x: number = points[index].x - points[index - 1].x;
        const z: number = points[index].z - points[index - 1].z;
        const length: number = Math.hypot(x, z);

        if (length <= COINCIDENT_POINT_EPSILON) {
            return [];
        }

        directions.push({ x: x / length, z: z / length });
    }

    return directions;
}

function hasSelfIntersection(points: readonly RoadPoint[]): boolean {
    for (
        let firstIndex: number = 0;
        firstIndex < points.length - 1;
        firstIndex += 1
    ) {
        for (
            let secondIndex: number = firstIndex + 2;
            secondIndex < points.length - 1;
            secondIndex += 1
        ) {
            if (
                firstIndex === 0 &&
                secondIndex === points.length - 2 &&
                areSamePoint(points[0], points.at(-1)!)
            ) {
                continue;
            }

            if (
                doSegmentsIntersect(
                    points[firstIndex],
                    points[firstIndex + 1],
                    points[secondIndex],
                    points[secondIndex + 1],
                )
            ) {
                return true;
            }
        }
    }

    return false;
}

function doSegmentsIntersect(
    firstStart: RoadPoint,
    firstEnd: RoadPoint,
    secondStart: RoadPoint,
    secondEnd: RoadPoint,
): boolean {
    const firstOrientation: number = orientation(
        firstStart,
        firstEnd,
        secondStart,
    );
    const secondOrientation: number = orientation(
        firstStart,
        firstEnd,
        secondEnd,
    );
    const thirdOrientation: number = orientation(
        secondStart,
        secondEnd,
        firstStart,
    );
    const fourthOrientation: number = orientation(
        secondStart,
        secondEnd,
        firstEnd,
    );

    if (
        signChanged(firstOrientation, secondOrientation) &&
        signChanged(thirdOrientation, fourthOrientation)
    ) {
        return true;
    }

    return (
        isPointOnSegment(firstStart, firstEnd, secondStart, firstOrientation) ||
        isPointOnSegment(firstStart, firstEnd, secondEnd, secondOrientation) ||
        isPointOnSegment(
            secondStart,
            secondEnd,
            firstStart,
            thirdOrientation,
        ) ||
        isPointOnSegment(secondStart, secondEnd, firstEnd, fourthOrientation)
    );
}

function orientation(
    first: RoadPoint,
    second: RoadPoint,
    third: RoadPoint,
): number {
    return (
        (second.x - first.x) * (third.z - first.z) -
        (second.z - first.z) * (third.x - first.x)
    );
}

function signChanged(first: number, second: number): boolean {
    return (
        (first > COINCIDENT_POINT_EPSILON &&
            second < -COINCIDENT_POINT_EPSILON) ||
        (first < -COINCIDENT_POINT_EPSILON && second > COINCIDENT_POINT_EPSILON)
    );
}

function isPointOnSegment(
    first: RoadPoint,
    second: RoadPoint,
    point: RoadPoint,
    pointOrientation: number,
): boolean {
    if (Math.abs(pointOrientation) > COINCIDENT_POINT_EPSILON) {
        return false;
    }

    return (
        point.x >= Math.min(first.x, second.x) - COINCIDENT_POINT_EPSILON &&
        point.x <= Math.max(first.x, second.x) + COINCIDENT_POINT_EPSILON &&
        point.z >= Math.min(first.z, second.z) - COINCIDENT_POINT_EPSILON &&
        point.z <= Math.max(first.z, second.z) + COINCIDENT_POINT_EPSILON
    );
}

function areSamePoint(first: RoadPoint, second: RoadPoint): boolean {
    return calculateDistance(first, second) <= COINCIDENT_POINT_EPSILON;
}

function dotProduct(first: LaneTangent, second: LaneTangent): number {
    return first.x * second.x + first.z * second.z;
}

function normalizeAngle(angle: number): number {
    return Math.atan2(Math.sin(angle), Math.cos(angle));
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
