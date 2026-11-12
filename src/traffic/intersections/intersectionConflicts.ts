import type { RoadNodeId, RoadPoint } from '#/roads/model';
import type {
    Lane,
    LaneConnection,
    LaneConnectionId,
    LaneConnectionTrajectory,
    LaneGraph,
} from '#/traffic/lanes/laneGraph';

/** Classifies how two permitted movements can occupy the same junction space. */
export type IntersectionConflictType = 'crossing' | 'merging' | 'shared-space';

/** Describes the occupied interval of one movement inside a junction. */
export interface IntersectionPathInterval {
    readonly end: number;
    readonly start: number;
}

/** Describes one symmetric pair of conflicting lane movements. */
export interface IntersectionConflict {
    readonly firstConnectionId: LaneConnectionId;
    readonly firstPathInterval: IntersectionPathInterval;
    readonly nodeId: RoadNodeId;
    readonly secondConnectionId: LaneConnectionId;
    readonly secondPathInterval: IntersectionPathInterval;
    readonly type: IntersectionConflictType;
}

/** Explains why a permitted movement could not be analyzed safely. */
export interface UnresolvedIntersectionMovement {
    readonly connectionId: LaneConnectionId;
    readonly nodeId: RoadNodeId;
    readonly reason:
        | 'degenerate-lane'
        | 'degenerate-trajectory'
        | 'missing-lane'
        | 'missing-trajectory'
        | 'trajectory-issue';
}

/** Contains deterministic conflict pairs and movements requiring later handling. */
export interface IntersectionConflictGraph {
    readonly conflicts: readonly IntersectionConflict[];
    readonly unresolvedMovements: readonly UnresolvedIntersectionMovement[];
}

interface MovementPath {
    readonly connection: LaneConnection;
    readonly segments: readonly MovementPathSegment[];
    readonly targetLane: Lane;
}

type MovementPathSection = 'approach' | 'departure' | 'trajectory';

interface MovementPathSegment {
    readonly end: RoadPoint;
    readonly endDistance: number;
    readonly roadSegmentId?: string;
    readonly section: MovementPathSection;
    readonly start: RoadPoint;
    readonly startDistance: number;
    readonly width: number;
}

interface SegmentIntersection {
    readonly firstProgress: number;
    readonly secondProgress: number;
}

interface GeometryConflict {
    readonly firstSegment: MovementPathSegment;
    readonly secondSegment: MovementPathSegment;
    readonly type: IntersectionConflictType;
}

const JUNCTION_CONTEXT_LENGTH: number = 2.5;
const GEOMETRY_EPSILON: number = 0.000001;
const SEGMENT_ENDPOINT_EPSILON: number = 0.000001;
const CONFLICT_CLEARANCE_EPSILON: number = 0.05;

/** Builds immutable, symmetric movement conflicts for every valid junction. */
export function buildIntersectionConflicts(
    laneGraph: LaneGraph,
): IntersectionConflictGraph {
    const lanesById: ReadonlyMap<string, Lane> = new Map(
        laneGraph.lanes.map((lane) => [lane.id, lane]),
    );
    const trajectoriesById: ReadonlyMap<
        LaneConnectionId,
        LaneConnectionTrajectory
    > = new Map(
        laneGraph.trajectories.map((trajectory) => [
            trajectory.connectionId,
            trajectory,
        ]),
    );
    const trajectoryIssueIds: ReadonlySet<LaneConnectionId> = new Set(
        laneGraph.trajectoryIssues.map((issue) => issue.connectionId),
    );
    const movementsByNode: Map<string, MovementPath[]> = new Map();
    const unresolvedMovements: UnresolvedIntersectionMovement[] = [];

    for (const connection of [...laneGraph.connections].sort(
        compareConnections,
    )) {
        const movement: MovementPath | null = createMovementPath(
            connection,
            lanesById,
            trajectoriesById,
            trajectoryIssueIds,
            unresolvedMovements,
        );

        if (movement === null) {
            continue;
        }

        const nodeMovements: MovementPath[] =
            movementsByNode.get(connection.nodeId) ?? [];
        nodeMovements.push(movement);
        movementsByNode.set(connection.nodeId, nodeMovements);
    }

    const conflicts: IntersectionConflict[] = [];

    for (const [nodeId, movements] of [...movementsByNode.entries()].sort(
        ([firstNodeId], [secondNodeId]) =>
            firstNodeId.localeCompare(secondNodeId),
    )) {
        appendNodeConflicts(conflicts, nodeId, movements);
    }

    return Object.freeze({
        conflicts: Object.freeze(conflicts),
        unresolvedMovements: Object.freeze(
            unresolvedMovements.map((movement) => Object.freeze(movement)),
        ),
    });
}

function appendNodeConflicts(
    conflicts: IntersectionConflict[],
    nodeId: RoadNodeId,
    movements: readonly MovementPath[],
): void {
    const orderedMovements: readonly MovementPath[] = [...movements].sort(
        (first, second) =>
            first.connection.id.localeCompare(second.connection.id),
    );

    for (
        let firstIndex: number = 0;
        firstIndex < orderedMovements.length;
        firstIndex += 1
    ) {
        for (
            let secondIndex: number = firstIndex + 1;
            secondIndex < orderedMovements.length;
            secondIndex += 1
        ) {
            const conflict: IntersectionConflict | null = detectConflict(
                nodeId,
                orderedMovements[firstIndex],
                orderedMovements[secondIndex],
            );

            if (conflict !== null) {
                conflicts.push(conflict);
            }
        }
    }
}

function createMovementPath(
    connection: LaneConnection,
    lanesById: ReadonlyMap<string, Lane>,
    trajectoriesById: ReadonlyMap<LaneConnectionId, LaneConnectionTrajectory>,
    trajectoryIssueIds: ReadonlySet<LaneConnectionId>,
    unresolvedMovements: UnresolvedIntersectionMovement[],
): MovementPath | null {
    const sourceLane: Lane | undefined = lanesById.get(connection.sourceLaneId);
    const targetLane: Lane | undefined = lanesById.get(connection.targetLaneId);

    if (sourceLane === undefined || targetLane === undefined) {
        unresolvedMovements.push({
            connectionId: connection.id,
            nodeId: connection.nodeId,
            reason: 'missing-lane',
        });
        return null;
    }

    const trajectory: LaneConnectionTrajectory | undefined =
        trajectoriesById.get(connection.id);

    if (trajectoryIssueIds.has(connection.id)) {
        unresolvedMovements.push({
            connectionId: connection.id,
            nodeId: connection.nodeId,
            reason: 'trajectory-issue',
        });
        return null;
    }

    if (trajectory === undefined) {
        unresolvedMovements.push({
            connectionId: connection.id,
            nodeId: connection.nodeId,
            reason: 'missing-trajectory',
        });
        return null;
    }

    if (!isValidPolyline(sourceLane.centerline)) {
        unresolvedMovements.push({
            connectionId: connection.id,
            nodeId: connection.nodeId,
            reason: 'degenerate-lane',
        });
        return null;
    }

    if (!isValidPolyline(targetLane.centerline)) {
        unresolvedMovements.push({
            connectionId: connection.id,
            nodeId: connection.nodeId,
            reason: 'degenerate-lane',
        });
        return null;
    }

    if (!isValidTrajectory(trajectory)) {
        unresolvedMovements.push({
            connectionId: connection.id,
            nodeId: connection.nodeId,
            reason: 'degenerate-trajectory',
        });
        return null;
    }

    return {
        connection,
        segments: createMovementPathSegments(
            sourceLane.centerline,
            sourceLane.width,
            sourceLane.segmentId,
            trajectory.points,
            targetLane.centerline,
            targetLane.width,
            targetLane.segmentId,
        ),
        targetLane,
    };
}

function createMovementPathSegments(
    sourcePoints: readonly RoadPoint[],
    sourceWidth: number,
    sourceSegmentId: string,
    trajectoryPoints: readonly RoadPoint[],
    targetPoints: readonly RoadPoint[],
    targetWidth: number,
    targetSegmentId: string,
): readonly MovementPathSegment[] {
    const pathGroups: readonly {
        readonly points: readonly RoadPoint[];
        readonly roadSegmentId?: string;
        readonly section: MovementPathSection;
        readonly width: number;
    }[] = [
        {
            points: takePathSection(sourcePoints, false),
            roadSegmentId: sourceSegmentId,
            section: 'approach',
            width: sourceWidth,
        },
        {
            points: trajectoryPoints,
            section: 'trajectory',
            width: (sourceWidth + targetWidth) / 2,
        },
        {
            points: takePathSection(targetPoints, true),
            roadSegmentId: targetSegmentId,
            section: 'departure',
            width: targetWidth,
        },
    ];
    const segments: MovementPathSegment[] = [];
    let pathDistance: number = 0;
    let previousPoint: RoadPoint | null = null;

    for (const group of pathGroups) {
        for (let index: number = 1; index < group.points.length; index += 1) {
            const start: RoadPoint = previousPoint ?? group.points[index - 1];
            const end: RoadPoint = group.points[index];
            const length: number = calculateDistance(start, end);

            if (length <= GEOMETRY_EPSILON) {
                continue;
            }

            segments.push({
                end,
                endDistance: pathDistance + length,
                roadSegmentId: group.roadSegmentId,
                section: group.section,
                start,
                startDistance: pathDistance,
                width: group.width,
            });
            pathDistance += length;
        }

        if (group.points.length > 0) {
            previousPoint = group.points.at(-1) ?? previousPoint;
        }
    }

    return Object.freeze(segments);
}

function takePathSection(
    points: readonly RoadPoint[],
    fromStart: boolean,
): readonly RoadPoint[] {
    const totalLength: number = calculatePolylineLength(points);
    const startDistance: number = fromStart
        ? 0
        : Math.max(totalLength - JUNCTION_CONTEXT_LENGTH, 0);
    const endDistance: number = fromStart
        ? Math.min(totalLength, JUNCTION_CONTEXT_LENGTH)
        : totalLength;
    const sectionPoints: RoadPoint[] = [samplePolyline(points, startDistance)];
    let accumulatedDistance: number = 0;

    for (let index: number = 1; index < points.length; index += 1) {
        const segmentLength: number = calculateDistance(
            points[index - 1],
            points[index],
        );
        const nextDistance: number = accumulatedDistance + segmentLength;

        if (
            nextDistance > startDistance + GEOMETRY_EPSILON &&
            nextDistance < endDistance - GEOMETRY_EPSILON
        ) {
            sectionPoints.push(points[index]);
        }

        accumulatedDistance = nextDistance;
    }

    if (endDistance > startDistance + GEOMETRY_EPSILON) {
        sectionPoints.push(samplePolyline(points, endDistance));
    }

    return Object.freeze(removeConsecutiveDuplicatePoints(sectionPoints));
}

function detectConflict(
    nodeId: RoadNodeId,
    first: MovementPath,
    second: MovementPath,
): IntersectionConflict | null {
    const geometryConflicts: GeometryConflict[] = [];

    for (const firstSegment of first.segments) {
        for (const secondSegment of second.segments) {
            if (shouldSkipSegmentPair(first, second)) {
                continue;
            }

            const intersection: SegmentIntersection | null =
                findSegmentIntersection(firstSegment, secondSegment);

            if (intersection !== null && isInteriorIntersection(intersection)) {
                geometryConflicts.push({
                    firstSegment,
                    secondSegment,
                    type: 'crossing',
                });
                continue;
            }

            if (
                intersection === null &&
                areSegmentsInSharedSpace(firstSegment, secondSegment)
            ) {
                geometryConflicts.push({
                    firstSegment,
                    secondSegment,
                    type: 'shared-space',
                });
            }
        }
    }

    if (first.targetLane.id === second.targetLane.id) {
        geometryConflicts.push({
            firstSegment: getSectionSegment(first, 'departure'),
            secondSegment: getSectionSegment(second, 'departure'),
            type: 'merging',
        });
    }

    if (geometryConflicts.length === 0) {
        return null;
    }

    const conflictType: IntersectionConflictType =
        getConflictType(geometryConflicts);

    return Object.freeze({
        firstConnectionId: first.connection.id,
        firstPathInterval: createPathInterval(
            geometryConflicts.map((conflict) => conflict.firstSegment),
        ),
        nodeId,
        secondConnectionId: second.connection.id,
        secondPathInterval: createPathInterval(
            geometryConflicts.map((conflict) => conflict.secondSegment),
        ),
        type: conflictType,
    });
}

function shouldSkipSegmentPair(
    first: MovementPath,
    second: MovementPath,
): boolean {
    return first.connection.sourceLaneId === second.connection.sourceLaneId;
}

function getConflictType(
    conflicts: readonly GeometryConflict[],
): IntersectionConflictType {
    if (conflicts.some((conflict) => conflict.type === 'merging')) {
        return 'merging';
    }

    if (conflicts.some((conflict) => conflict.type === 'crossing')) {
        return 'crossing';
    }

    return 'shared-space';
}

function getSectionSegment(
    movement: MovementPath,
    section: MovementPathSection,
): MovementPathSegment {
    const segment: MovementPathSegment | undefined = movement.segments.find(
        (candidate) => candidate.section === section,
    );

    return segment ?? movement.segments[0];
}

function createPathInterval(
    segments: readonly MovementPathSegment[],
): IntersectionPathInterval {
    return Object.freeze({
        end: Math.max(...segments.map((segment) => segment.endDistance)),
        start: Math.min(...segments.map((segment) => segment.startDistance)),
    });
}

function findSegmentIntersection(
    first: MovementPathSegment,
    second: MovementPathSegment,
): SegmentIntersection | null {
    const firstDirection: RoadPoint = subtract(first.end, first.start);
    const secondDirection: RoadPoint = subtract(second.end, second.start);
    const denominator: number = cross(firstDirection, secondDirection);

    if (Math.abs(denominator) <= GEOMETRY_EPSILON) {
        return null;
    }

    const difference: RoadPoint = subtract(second.start, first.start);
    const firstProgress: number =
        cross(difference, secondDirection) / denominator;
    const secondProgress: number =
        cross(difference, firstDirection) / denominator;

    return firstProgress >= -GEOMETRY_EPSILON &&
        firstProgress <= 1 + GEOMETRY_EPSILON &&
        secondProgress >= -GEOMETRY_EPSILON &&
        secondProgress <= 1 + GEOMETRY_EPSILON
        ? { firstProgress, secondProgress }
        : null;
}

function isInteriorIntersection(intersection: SegmentIntersection): boolean {
    return (
        intersection.firstProgress > SEGMENT_ENDPOINT_EPSILON &&
        intersection.firstProgress < 1 - SEGMENT_ENDPOINT_EPSILON &&
        intersection.secondProgress > SEGMENT_ENDPOINT_EPSILON &&
        intersection.secondProgress < 1 - SEGMENT_ENDPOINT_EPSILON
    );
}

function areSegmentsInSharedSpace(
    first: MovementPathSegment,
    second: MovementPathSegment,
): boolean {
    if (areParallelSegmentsInSameSection(first, second)) {
        return false;
    }

    const closestPoints: SegmentClosestPoints = findClosestSegmentPoints(
        first.start,
        first.end,
        second.start,
        second.end,
    );
    const clearance: number =
        (first.width + second.width) / 2 + CONFLICT_CLEARANCE_EPSILON;

    if (
        calculateDistance(closestPoints.first, closestPoints.second) > clearance
    ) {
        return false;
    }

    return !closestPoints.isEndpointOnly;
}

function areParallelSegmentsInSameSection(
    first: MovementPathSegment,
    second: MovementPathSegment,
): boolean {
    const sameRoadSegment: boolean =
        first.roadSegmentId !== undefined &&
        first.roadSegmentId === second.roadSegmentId;
    const sameNonTrajectorySection: boolean =
        first.section === second.section && first.section !== 'trajectory';

    if (!sameNonTrajectorySection && !sameRoadSegment) {
        return false;
    }

    const firstDirection: RoadPoint = subtract(first.end, first.start);
    const secondDirection: RoadPoint = subtract(second.end, second.start);
    const firstLength: number = Math.hypot(firstDirection.x, firstDirection.z);
    const secondLength: number = Math.hypot(
        secondDirection.x,
        secondDirection.z,
    );

    return (
        firstLength > GEOMETRY_EPSILON &&
        secondLength > GEOMETRY_EPSILON &&
        Math.abs(cross(firstDirection, secondDirection)) <=
            firstLength * secondLength * 0.25
    );
}

interface SegmentClosestPoints {
    readonly first: RoadPoint;
    readonly isEndpointOnly: boolean;
    readonly second: RoadPoint;
}

function findClosestSegmentPoints(
    firstStart: RoadPoint,
    firstEnd: RoadPoint,
    secondStart: RoadPoint,
    secondEnd: RoadPoint,
): SegmentClosestPoints {
    const candidates: readonly SegmentClosestCandidate[] = [
        projectPointToSegment(firstStart, secondStart, secondEnd, 0, true),
        projectPointToSegment(firstEnd, secondStart, secondEnd, 1, true),
        projectPointToSegment(secondStart, firstStart, firstEnd, 0, false),
        projectPointToSegment(secondEnd, firstStart, firstEnd, 1, false),
    ];
    const closest: SegmentClosestCandidate = candidates.reduce(
        (current, candidate) =>
            candidate.distance < current.distance ? candidate : current,
    );

    return {
        first: closest.first,
        isEndpointOnly: closest.isEndpointOnly,
        second: closest.second,
    };
}

interface SegmentClosestCandidate {
    readonly distance: number;
    readonly first: RoadPoint;
    readonly isEndpointOnly: boolean;
    readonly second: RoadPoint;
}

function projectPointToSegment(
    point: RoadPoint,
    segmentStart: RoadPoint,
    segmentEnd: RoadPoint,
    endpointProgress: number,
    pointBelongsToFirstSegment: boolean,
): SegmentClosestCandidate {
    const direction: RoadPoint = subtract(segmentEnd, segmentStart);
    const lengthSquared: number = dot(direction, direction);
    const projection: number =
        lengthSquared <= GEOMETRY_EPSILON
            ? 0
            : Math.max(
                  0,
                  Math.min(
                      1,
                      dot(subtract(point, segmentStart), direction) /
                          lengthSquared,
                  ),
              );
    const projectedPoint: RoadPoint = add(
        segmentStart,
        scale(direction, projection),
    );
    const isEndpointContact: boolean =
        calculateDistance(point, projectedPoint) <= GEOMETRY_EPSILON;
    const isEndpointOnly: boolean =
        isEndpointContact &&
        (endpointProgress <= SEGMENT_ENDPOINT_EPSILON ||
            endpointProgress >= 1 - SEGMENT_ENDPOINT_EPSILON) &&
        (projection <= SEGMENT_ENDPOINT_EPSILON ||
            projection >= 1 - SEGMENT_ENDPOINT_EPSILON);

    return {
        distance: calculateDistance(point, projectedPoint),
        first: pointBelongsToFirstSegment ? point : projectedPoint,
        isEndpointOnly,
        second: pointBelongsToFirstSegment ? projectedPoint : point,
    };
}

function isValidPolyline(points: readonly RoadPoint[]): boolean {
    return (
        points.length >= 2 &&
        points.every(
            (point) => Number.isFinite(point.x) && Number.isFinite(point.z),
        ) &&
        calculatePolylineLength(points) > GEOMETRY_EPSILON
    );
}

function isValidTrajectory(trajectory: LaneConnectionTrajectory): boolean {
    return (
        trajectory.points.length >= 1 &&
        trajectory.points.every(
            (point) => Number.isFinite(point.x) && Number.isFinite(point.z),
        )
    );
}

function samplePolyline(
    points: readonly RoadPoint[],
    distance: number,
): RoadPoint {
    const clampedDistance: number = Math.max(
        0,
        Math.min(distance, calculatePolylineLength(points)),
    );
    let accumulatedDistance: number = 0;

    for (let index: number = 1; index < points.length; index += 1) {
        const start: RoadPoint = points[index - 1];
        const end: RoadPoint = points[index];
        const segmentLength: number = calculateDistance(start, end);

        if (accumulatedDistance + segmentLength >= clampedDistance) {
            const progress: number =
                segmentLength <= GEOMETRY_EPSILON
                    ? 0
                    : (clampedDistance - accumulatedDistance) / segmentLength;
            return add(start, scale(subtract(end, start), progress));
        }

        accumulatedDistance += segmentLength;
    }

    return points.at(-1) ?? { x: 0, z: 0 };
}

function calculatePolylineLength(points: readonly RoadPoint[]): number {
    let length: number = 0;

    for (let index: number = 1; index < points.length; index += 1) {
        length += calculateDistance(points[index - 1], points[index]);
    }

    return length;
}

function removeConsecutiveDuplicatePoints(
    points: readonly RoadPoint[],
): RoadPoint[] {
    return points.filter(
        (point, index) =>
            index === 0 ||
            calculateDistance(point, points[index - 1]) > GEOMETRY_EPSILON,
    );
}

function subtract(first: RoadPoint, second: RoadPoint): RoadPoint {
    return { x: first.x - second.x, z: first.z - second.z };
}

function add(first: RoadPoint, second: RoadPoint): RoadPoint {
    return { x: first.x + second.x, z: first.z + second.z };
}

function scale(point: RoadPoint, factor: number): RoadPoint {
    return { x: point.x * factor, z: point.z * factor };
}

function dot(first: RoadPoint, second: RoadPoint): number {
    return first.x * second.x + first.z * second.z;
}

function cross(first: RoadPoint, second: RoadPoint): number {
    return first.x * second.z - first.z * second.x;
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
