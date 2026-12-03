import type { RoadPoint } from '#/roads/model';
import { isVehiclePathWithinPavement } from '#/roads/roadGeometry';
import type { RoadPavementLayout } from '#/roads/roadGeometryTypes';
import type {
    LaneConnection,
    LaneConnectionId,
    LaneConnectionTrajectory,
    LaneConnectionTrajectoryIssue,
    LaneId,
    PhysicalLane,
} from '#/traffic/lanes/laneGraph';
import {
    getLaneEndTangent,
    getLaneStartTangent,
    type LaneTangent,
} from '#/traffic/lanes/laneTangents';

/**
 * Contains physical trajectories and explicit construction issues.
 */
export interface ResolvedLaneConnectionTrajectories {
    readonly trajectories: readonly LaneConnectionTrajectory[];
    readonly issues: readonly LaneConnectionTrajectoryIssue[];
}

/**
 * Defines optional compile-time constraints for connector candidate search.
 */
export interface LaneTrajectoryResolutionOptions {
    readonly connectionIdsToOptimize?: ReadonlySet<LaneConnectionId>;
    readonly pavement?: RoadPavementLayout;
    readonly vehicleLength?: number;
    readonly vehicleWidth?: number;
}

const COINCIDENT_POINT_EPSILON: number = 0.000001;
const CURVE_HANDLE_FACTOR: number = 1 / 3;
const CURVE_MAX_HANDLE_LENGTH: number = 2;
const CURVE_SUBDIVISIONS: number = 24;
const CURVE_HANDLE_FACTORS: readonly number[] = [1, 0.5, 0.25, 0.125, 0.0625];
const LEGACY_HANDLE_FACTORS: readonly number[] = [
    1, 0.5, 0.25, 0.125, 0.0625, 0.03125,
];
/**
 * Handle factors above 1 let a tight turn use handles longer than a third of
 * the endpoint distance. They are tried only after every shorter pair.
 */
const EXTENDED_HANDLE_FACTORS: readonly number[] = [1.5, 2, 3];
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
    lanes: readonly PhysicalLane[],
    connections: readonly LaneConnection[],
    options: LaneTrajectoryResolutionOptions = {},
): ResolvedLaneConnectionTrajectories {
    const lanesById: ReadonlyMap<LaneId, PhysicalLane> = new Map(
        lanes.map((lane: PhysicalLane) => [lane.id, lane]),
    );
    const trajectories: LaneConnectionTrajectory[] = [];
    const issues: LaneConnectionTrajectoryIssue[] = [];

    for (const connection of [...connections].sort(compareConnections)) {
        appendConnectionTrajectory(
            trajectories,
            issues,
            lanesById,
            connection,
            options,
        );
    }

    return Object.freeze({
        trajectories: Object.freeze(trajectories),
        issues: Object.freeze(issues),
    });
}

function appendConnectionTrajectory(
    trajectories: LaneConnectionTrajectory[],
    issues: LaneConnectionTrajectoryIssue[],
    lanesById: ReadonlyMap<LaneId, PhysicalLane>,
    connection: LaneConnection,
    options: LaneTrajectoryResolutionOptions,
): void {
    const sourceLane: PhysicalLane | undefined = lanesById.get(
        connection.sourceLaneId,
    );
    const targetLane: PhysicalLane | undefined = lanesById.get(
        connection.targetLaneId,
    );

    if (sourceLane === undefined || targetLane === undefined) {
        issues.push(createTrajectoryIssue(connection, 'missing-lane'));
        return;
    }

    const result: LaneConnectionTrajectory | LaneConnectionTrajectoryIssue =
        createConnectionTrajectory(connection, sourceLane, targetLane, options);

    if ('points' in result) {
        trajectories.push(result);
    } else {
        issues.push(result);
    }
}

function createConnectionTrajectory(
    connection: LaneConnection,
    sourceLane: PhysicalLane,
    targetLane: PhysicalLane,
    options: LaneTrajectoryResolutionOptions,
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
        options,
    );
}

function createTrajectoryFromEndpoints(
    connection: LaneConnection,
    startPoint: RoadPoint,
    endPoint: RoadPoint,
    sourceTangent: LaneTangent,
    targetTangent: LaneTangent,
    options: LaneTrajectoryResolutionOptions,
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

    const candidates: Iterable<LaneConnectionTrajectory> =
        iterateTrajectoryCandidates(
            connection,
            startPoint,
            endPoint,
            sourceTangent,
            targetTangent,
            baseHandleLength,
            options.connectionIdsToOptimize?.has(connection.id) === true,
        );
    const selectedCandidate: LaneConnectionTrajectory | undefined =
        selectTrajectoryCandidate(candidates, options);

    if (selectedCandidate !== undefined) {
        return selectedCandidate;
    }

    return createTrajectoryIssue(connection, 'invalid-trajectory');
}

/**
 * Yields valid candidates lazily in selection order, so a caller that stops at
 * the first pavement-safe candidate does not build the rest.
 */
function* iterateTrajectoryCandidates(
    connection: LaneConnection,
    startPoint: RoadPoint,
    endPoint: RoadPoint,
    sourceTangent: LaneTangent,
    targetTangent: LaneTangent,
    baseHandleLength: number,
    shouldOptimizeForPavement: boolean,
): Generator<LaneConnectionTrajectory> {
    const handleFactorPairs: readonly (readonly [number, number])[] =
        shouldOptimizeForPavement
            ? createPavementHandleFactorPairs()
            : LEGACY_HANDLE_FACTORS.map((factor) => [factor, factor] as const);
    const chordAngle: number = normalizeAngle(
        Math.atan2(endPoint.z - startPoint.z, endPoint.x - startPoint.x) -
            Math.atan2(sourceTangent.z, sourceTangent.x),
    );
    const envelopes: readonly (number | null)[] = shouldOptimizeForPavement
        ? [null, chordAngle]
        : [null];

    for (const envelopeChordAngle of envelopes) {
        for (const [startFactor, endFactor] of handleFactorPairs) {
            const points: readonly RoadPoint[] = sampleCubicBezier(
                startPoint,
                offsetPoint(
                    startPoint,
                    sourceTangent,
                    baseHandleLength * startFactor,
                ),
                offsetPoint(
                    endPoint,
                    targetTangent,
                    -baseHandleLength * endFactor,
                ),
                endPoint,
            );

            if (
                isValidTrajectory(
                    points,
                    sourceTangent,
                    targetTangent,
                    envelopeChordAngle,
                ) &&
                (envelopeChordAngle === null ||
                    !isValidTrajectory(
                        points,
                        sourceTangent,
                        targetTangent,
                        null,
                    ))
            ) {
                yield createTrajectory(connection, points);
            }
        }
    }
}

/**
 * Lists handle factor pairs for pavement-aware search.
 * Pairs that need only handles up to a third of the endpoint distance come
 * first, so earlier valid selections are never replaced.
 */
function createPavementHandleFactorPairs(): readonly (readonly [
    number,
    number,
])[] {
    const factors: readonly number[] = [
        ...CURVE_HANDLE_FACTORS,
        ...EXTENDED_HANDLE_FACTORS,
    ];
    const isStandardFactor = (factor: number): boolean =>
        CURVE_HANDLE_FACTORS.includes(factor);
    const pairs: (readonly [number, number])[] = factors.flatMap(
        (startFactor) =>
            factors.map((endFactor) => [startFactor, endFactor] as const),
    );

    return [
        ...pairs.filter(
            ([startFactor, endFactor]) =>
                isStandardFactor(startFactor) && isStandardFactor(endFactor),
        ),
        ...pairs.filter(
            ([startFactor, endFactor]) =>
                !isStandardFactor(startFactor) || !isStandardFactor(endFactor),
        ),
    ];
}

function isCandidateWithinPavement(
    options: LaneTrajectoryResolutionOptions,
    connectionId: LaneConnectionId,
    points: readonly RoadPoint[],
): boolean {
    if (
        options.pavement === undefined ||
        options.vehicleLength === undefined ||
        options.vehicleWidth === undefined ||
        (options.connectionIdsToOptimize !== undefined &&
            !options.connectionIdsToOptimize.has(connectionId))
    ) {
        return true;
    }

    return isVehiclePathWithinPavement(
        options.pavement,
        points,
        options.vehicleLength,
        options.vehicleWidth,
    );
}

/**
 * Selects the first candidate inside the pavement, or the first valid
 * candidate when none fits, so the caller can report an unsafe footprint.
 */
function selectTrajectoryCandidate(
    candidates: Iterable<LaneConnectionTrajectory>,
    options: LaneTrajectoryResolutionOptions,
): LaneConnectionTrajectory | undefined {
    let firstCandidate: LaneConnectionTrajectory | undefined;

    for (const candidate of candidates) {
        if (
            options.pavement === undefined ||
            isCandidateWithinPavement(
                options,
                candidate.connectionId,
                candidate.points,
            )
        ) {
            return candidate;
        }

        firstCandidate ??= candidate;
    }

    return firstCandidate;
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

/**
 * Checks tangent alignment, self-intersection and the heading envelope.
 *
 * Headings must stay between the source heading and the target heading. For a
 * lateral shift, `chordAngle` (the relative angle of the line between the
 * endpoints) widens that envelope so an S-shaped path can follow the chord.
 */
function isValidTrajectory(
    points: readonly RoadPoint[],
    sourceTangent: LaneTangent,
    targetTangent: LaneTangent,
    chordAngle: number | null,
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
        const lowerBound: number = Math.min(0, signedTurn, chordAngle ?? 0);
        const upperBound: number = Math.max(0, signedTurn, chordAngle ?? 0);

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
                isSamePoint(points[0], points.at(-1)!)
            ) {
                continue;
            }

            if (
                isSegmentIntersecting(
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

function isSegmentIntersecting(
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
        hasSignChanged(firstOrientation, secondOrientation) &&
        hasSignChanged(thirdOrientation, fourthOrientation)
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

function hasSignChanged(first: number, second: number): boolean {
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

function isSamePoint(first: RoadPoint, second: RoadPoint): boolean {
    return calculateDistance(first, second) <= COINCIDENT_POINT_EPSILON;
}

function dotProduct(first: LaneTangent, second: LaneTangent): number {
    return first.x * second.x + first.z * second.z;
}

function normalizeAngle(angle: number): number {
    return Math.atan2(Math.sin(angle), Math.cos(angle));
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
