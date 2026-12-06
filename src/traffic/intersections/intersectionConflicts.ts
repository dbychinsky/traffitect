import type { RoadNodeId, RoadPoint } from '#/roads/model';
import { calculateRoadPathLength } from '#/roads/roadGeometry';
import type {
    Lane,
    LaneConnection,
    LaneConnectionId,
    LaneConnectionTrajectory,
    LaneGraph,
} from '#/traffic/lanes/laneGraph';
import { createPathSection } from '#/traffic/vehicles/vehiclePath';
import {
    createMovementBody,
    findMovementBodyOverlap,
    type MovementBody,
    type MovementBodyOverlap,
} from '#/traffic/intersections/movementBodyClearance';

/**
 * Classifies how two permitted movements can occupy the same junction space.
 */
export type IntersectionConflictType = 'crossing' | 'merging' | 'shared-space';

/**
 * Describes the occupied interval of one movement inside a junction.
 */
export interface IntersectionPathInterval {
    readonly end: number;
    readonly start: number;
}

/**
 * Describes one symmetric pair of conflicting lane movements.
 */
export interface IntersectionConflict {
    readonly firstConnectionId: LaneConnectionId;
    readonly firstPathInterval: IntersectionPathInterval;
    readonly nodeId: RoadNodeId;
    readonly secondConnectionId: LaneConnectionId;
    readonly secondPathInterval: IntersectionPathInterval;
    readonly type: IntersectionConflictType;
}

/**
 * Explains why a permitted movement could not be analyzed safely.
 */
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

/**
 * Contains deterministic conflict pairs and movements requiring later handling.
 */
export interface IntersectionConflictGraph {
    readonly conflicts: readonly IntersectionConflict[];
    readonly unresolvedMovements: readonly UnresolvedIntersectionMovement[];
}

interface MovementPath {
    /**
     * Vehicle bodies sampled along the movement, used for tight turns.
     */
    readonly body: MovementBody;
    readonly connection: LaneConnection;
    readonly segments: readonly MovementPathSegment[];
    readonly targetLane: Lane;
}

interface MovementLookups {
    readonly lanesById: ReadonlyMap<string, Lane>;
    readonly trajectoriesById: ReadonlyMap<
        LaneConnectionId,
        LaneConnectionTrajectory
    >;
    readonly trajectoryIssueIds: ReadonlySet<LaneConnectionId>;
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

interface ContactRays {
    readonly backward: RoadPoint;
    readonly forward: RoadPoint;
}

interface GeometryConflict {
    readonly firstSegment: MovementPathSegment;
    /**
     * Marks a conflict that comes only from lane strips lying close together,
     * without any contact between the paths.
     * Vehicle bodies are narrower than lane strips, so such a pair is no
     * conflict when the bodies fit.
     */
    readonly isProximityOnly?: boolean;
    readonly secondSegment: MovementPathSegment;
    readonly type: IntersectionConflictType;
}

const JUNCTION_CONTEXT_LENGTH: number = 2.5;
const GEOMETRY_EPSILON: number = 0.000001;
const SEGMENT_ENDPOINT_EPSILON: number = 0.000001;
const ANGLE_EPSILON: number = 0.000001;
/**
 * Lane strips must overlap by more than this margin to share space.
 */
const CONFLICT_CLEARANCE_EPSILON: number = 0.05;
/**
 * Segments within about 14.5 degrees are treated as parallel lanes.
 */
const PARALLEL_SEGMENT_SINE: number = 0.25;

const conflictGraphsByLaneGraph: WeakMap<LaneGraph, IntersectionConflictGraph> =
    new WeakMap();

/**
 * Builds immutable, symmetric movement conflicts for every valid junction.
 *
 * The result depends only on the lane graph. Frozen lane graphs, such as the
 * output of `buildLaneGraph`, cannot change, so their result is cached and
 * shared by every caller that validates or renders the same graph.
 */
export function buildIntersectionConflicts(
    laneGraph: LaneGraph,
): IntersectionConflictGraph {
    const isImmutable: boolean = isImmutableLaneGraph(laneGraph);
    const cached: IntersectionConflictGraph | undefined = isImmutable
        ? conflictGraphsByLaneGraph.get(laneGraph)
        : undefined;
    if (cached !== undefined) {
        return cached;
    }

    const conflictGraph: IntersectionConflictGraph =
        createIntersectionConflicts(laneGraph);
    if (isImmutable) {
        conflictGraphsByLaneGraph.set(laneGraph, conflictGraph);
    }
    return conflictGraph;
}

function isImmutableLaneGraph(laneGraph: LaneGraph): boolean {
    return (
        Object.isFrozen(laneGraph) &&
        Object.isFrozen(laneGraph.connections) &&
        Object.isFrozen(laneGraph.lanes) &&
        Object.isFrozen(laneGraph.trajectories) &&
        Object.isFrozen(laneGraph.trajectoryIssues)
    );
}

function createIntersectionConflicts(
    laneGraph: LaneGraph,
): IntersectionConflictGraph {
    const unresolvedMovements: UnresolvedIntersectionMovement[] = [];
    const movementsByNode: Map<string, MovementPath[]> = groupMovementsByNode(
        laneGraph,
        unresolvedMovements,
    );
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

function groupMovementsByNode(
    laneGraph: LaneGraph,
    unresolvedMovements: UnresolvedIntersectionMovement[],
): Map<string, MovementPath[]> {
    const lookups: MovementLookups = createMovementLookups(laneGraph);
    const movementsByNode: Map<string, MovementPath[]> = new Map();

    for (const connection of [...laneGraph.connections].sort(
        compareConnections,
    )) {
        const movement: MovementPath | null = createMovementPath(
            connection,
            lookups,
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

    return movementsByNode;
}

function createMovementLookups(laneGraph: LaneGraph): MovementLookups {
    return {
        lanesById: new Map(laneGraph.lanes.map((lane) => [lane.id, lane])),
        trajectoriesById: new Map(
            laneGraph.trajectories.map((trajectory) => [
                trajectory.connectionId,
                trajectory,
            ]),
        ),
        trajectoryIssueIds: new Set(
            laneGraph.trajectoryIssues.map((issue) => issue.connectionId),
        ),
    };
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
    lookups: MovementLookups,
    unresolvedMovements: UnresolvedIntersectionMovement[],
): MovementPath | null {
    const sourceLane: Lane | undefined = lookups.lanesById.get(
        connection.sourceLaneId,
    );
    const targetLane: Lane | undefined = lookups.lanesById.get(
        connection.targetLaneId,
    );

    if (sourceLane === undefined || targetLane === undefined) {
        unresolvedMovements.push({
            connectionId: connection.id,
            nodeId: connection.nodeId,
            reason: 'missing-lane',
        });
        return null;
    }

    const trajectory: LaneConnectionTrajectory | undefined =
        lookups.trajectoriesById.get(connection.id);

    if (lookups.trajectoryIssueIds.has(connection.id)) {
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

    const segments: readonly MovementPathSegment[] = createMovementPathSegments(
        sourceLane.centerline,
        sourceLane.width,
        sourceLane.segmentId,
        trajectory.points,
        targetLane.centerline,
        targetLane.width,
        targetLane.segmentId,
    );

    return {
        body: createMovementBody(getSegmentPoints(segments)),
        connection,
        segments,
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

    // The groups form one continuous polyline.
    // A segment that bridges two groups belongs to the later group and is
    // usually zero-length.
    for (const group of pathGroups) {
        for (const point of group.points) {
            if (previousPoint === null) {
                previousPoint = point;
                continue;
            }

            const length: number = calculateDistance(previousPoint, point);

            if (length <= GEOMETRY_EPSILON) {
                continue;
            }

            segments.push({
                end: point,
                endDistance: pathDistance + length,
                roadSegmentId: group.roadSegmentId,
                section: group.section,
                start: previousPoint,
                startDistance: pathDistance,
                width: group.width,
            });
            pathDistance += length;
            previousPoint = point;
        }
    }

    return Object.freeze(segments);
}

function takePathSection(
    points: readonly RoadPoint[],
    isFromStart: boolean,
): readonly RoadPoint[] {
    const totalLength: number = calculateRoadPathLength(points);
    const startDistance: number = isFromStart
        ? 0
        : Math.max(totalLength - JUNCTION_CONTEXT_LENGTH, 0);
    const endDistance: number = isFromStart
        ? Math.min(totalLength, JUNCTION_CONTEXT_LENGTH)
        : totalLength;

    return createPathSection(points, startDistance, endDistance) ?? [];
}

function detectConflict(
    nodeId: RoadNodeId,
    first: MovementPath,
    second: MovementPath,
): IntersectionConflict | null {
    if (hasSameSourceLane(first, second)) {
        return null;
    }

    const geometryConflicts: GeometryConflict[] = [];

    for (
        let firstIndex: number = 0;
        firstIndex < first.segments.length;
        firstIndex += 1
    ) {
        for (
            let secondIndex: number = 0;
            secondIndex < second.segments.length;
            secondIndex += 1
        ) {
            const firstSegment: MovementPathSegment =
                first.segments[firstIndex];
            const secondSegment: MovementPathSegment =
                second.segments[secondIndex];
            const intersection: SegmentIntersection | null =
                findSegmentIntersection(firstSegment, secondSegment);

            // Any contact between non-parallel segments, including one at a
            // polyline vertex, puts both movements on the same point.
            if (intersection !== null) {
                geometryConflicts.push({
                    firstSegment,
                    secondSegment,
                    type: classifyContact(
                        first.segments,
                        firstIndex,
                        second.segments,
                        secondIndex,
                        intersection,
                    ),
                });
                continue;
            }

            if (isInSharedSpace(firstSegment, secondSegment)) {
                geometryConflicts.push({
                    firstSegment,
                    isProximityOnly: true,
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
        return detectBodyConflict(nodeId, first, second);
    }

    // Two movements that only pass close to each other, such as opposing left
    // turns that turn in front of each other, can proceed at the same time as
    // long as the vehicle bodies do not overlap.
    if (
        geometryConflicts.every(
            (conflict) => conflict.isProximityOnly === true,
        ) &&
        findMovementBodyOverlap(first.body, second.body) === null
    ) {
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

/**
 * Reports movements whose lane strips stay apart but whose vehicle bodies can
 * still overlap, which happens when a tight turn swings a body sideways.
 */
function detectBodyConflict(
    nodeId: RoadNodeId,
    first: MovementPath,
    second: MovementPath,
): IntersectionConflict | null {
    const overlap: MovementBodyOverlap | null = findMovementBodyOverlap(
        first.body,
        second.body,
    );

    if (overlap === null) {
        return null;
    }

    return Object.freeze({
        firstConnectionId: first.connection.id,
        firstPathInterval: Object.freeze({
            end: overlap.firstEnd,
            start: overlap.firstStart,
        }),
        nodeId,
        secondConnectionId: second.connection.id,
        secondPathInterval: Object.freeze({
            end: overlap.secondEnd,
            start: overlap.secondStart,
        }),
        type: 'shared-space',
    });
}

function getSegmentPoints(
    segments: readonly MovementPathSegment[],
): readonly RoadPoint[] {
    return segments.length === 0
        ? []
        : [segments[0].start, ...segments.map((segment) => segment.end)];
}

function hasSameSourceLane(first: MovementPath, second: MovementPath): boolean {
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

/**
 * Classifies a segment contact as a crossing when the second path passes from
 * one side of the first path to the other, and as shared space when it only
 * touches the first path.
 */
function classifyContact(
    firstSegments: readonly MovementPathSegment[],
    firstIndex: number,
    secondSegments: readonly MovementPathSegment[],
    secondIndex: number,
    intersection: SegmentIntersection,
): IntersectionConflictType {
    const firstRays: ContactRays | null = getContactRays(
        firstSegments,
        firstIndex,
        intersection.firstProgress,
    );
    const secondRays: ContactRays | null = getContactRays(
        secondSegments,
        secondIndex,
        intersection.secondProgress,
    );

    if (firstRays === null || secondRays === null) {
        return 'shared-space';
    }

    const backwardSide: number = getContactSide(firstRays, secondRays.backward);
    const forwardSide: number = getContactSide(firstRays, secondRays.forward);

    return backwardSide !== 0 &&
        forwardSide !== 0 &&
        backwardSide !== forwardSide
        ? 'crossing'
        : 'shared-space';
}

/**
 * Returns the directions from a contact point back along the path and forward
 * along it.
 * A contact at a segment endpoint uses the adjacent segment, and a contact at
 * the first or last path point has no crossing directions.
 */
function getContactRays(
    segments: readonly MovementPathSegment[],
    index: number,
    progress: number,
): ContactRays | null {
    const segment: MovementPathSegment = segments[index];
    const point: RoadPoint = add(
        segment.start,
        scale(subtract(segment.end, segment.start), progress),
    );
    const previousPoint: RoadPoint | undefined =
        progress <= SEGMENT_ENDPOINT_EPSILON
            ? segments[index - 1]?.start
            : segment.start;
    const nextPoint: RoadPoint | undefined =
        progress >= 1 - SEGMENT_ENDPOINT_EPSILON
            ? segments[index + 1]?.end
            : segment.end;

    return previousPoint === undefined || nextPoint === undefined
        ? null
        : {
              backward: subtract(previousPoint, point),
              forward: subtract(nextPoint, point),
          };
}

/**
 * Returns which of the two angular regions formed by the first path's rays
 * contains the direction, or 0 when the direction runs along the first path.
 */
function getContactSide(rays: ContactRays, direction: RoadPoint): number {
    const pathAngle: number = getCounterClockwiseAngle(
        rays.forward,
        rays.backward,
    );
    const directionAngle: number = getCounterClockwiseAngle(
        rays.forward,
        direction,
    );

    if (
        directionAngle <= ANGLE_EPSILON ||
        directionAngle >= Math.PI * 2 - ANGLE_EPSILON ||
        Math.abs(directionAngle - pathAngle) <= ANGLE_EPSILON
    ) {
        return 0;
    }

    return directionAngle < pathAngle ? 1 : -1;
}

function getCounterClockwiseAngle(from: RoadPoint, to: RoadPoint): number {
    const angle: number = Math.atan2(cross(from, to), dot(from, to));

    return angle < 0 ? angle + Math.PI * 2 : angle;
}

function isInSharedSpace(
    first: MovementPathSegment,
    second: MovementPathSegment,
): boolean {
    if (isParallelOnSameRoadSegment(first, second)) {
        return false;
    }

    const closestPoints: SegmentClosestPoints = findClosestSegmentPoints(
        first.start,
        first.end,
        second.start,
        second.end,
    );
    // Adjacent lanes are exactly one lane width apart and only touch at their
    // edges, so the lane strips must actually overlap to share space.
    const clearance: number =
        (first.width + second.width) / 2 - CONFLICT_CLEARANCE_EPSILON;

    if (
        calculateDistance(closestPoints.first, closestPoints.second) >=
        clearance
    ) {
        return false;
    }

    return !closestPoints.isEndpointOnly;
}

function isParallelOnSameRoadSegment(
    first: MovementPathSegment,
    second: MovementPathSegment,
): boolean {
    if (
        first.roadSegmentId === undefined ||
        first.roadSegmentId !== second.roadSegmentId
    ) {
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
            firstLength * secondLength * PARALLEL_SEGMENT_SINE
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
        projectPointToSegment(firstStart, secondStart, secondEnd, true),
        projectPointToSegment(firstEnd, secondStart, secondEnd, true),
        projectPointToSegment(secondStart, firstStart, firstEnd, false),
        projectPointToSegment(secondEnd, firstStart, firstEnd, false),
    ];
    // On equal distances, an interior contact wins over an endpoint-only
    // contact, so collinear overlaps behind a shared endpoint are kept.
    const closest: SegmentClosestCandidate = candidates.reduce(
        (current, candidate) =>
            candidate.distance < current.distance - GEOMETRY_EPSILON ||
            (candidate.distance <= current.distance + GEOMETRY_EPSILON &&
                current.isEndpointOnly &&
                !candidate.isEndpointOnly)
                ? candidate
                : current,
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

/**
 * Projects an endpoint of one segment onto the other segment.
 */
function projectPointToSegment(
    point: RoadPoint,
    segmentStart: RoadPoint,
    segmentEnd: RoadPoint,
    isFirstSegmentPoint: boolean,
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
    const distance: number = calculateDistance(point, projectedPoint);
    const isEndpointOnly: boolean =
        distance <= GEOMETRY_EPSILON &&
        (projection <= SEGMENT_ENDPOINT_EPSILON ||
            projection >= 1 - SEGMENT_ENDPOINT_EPSILON);

    return {
        distance,
        first: isFirstSegmentPoint ? point : projectedPoint,
        isEndpointOnly,
        second: isFirstSegmentPoint ? projectedPoint : point,
    };
}

function isValidPolyline(points: readonly RoadPoint[]): boolean {
    return (
        points.length >= 2 &&
        points.every(
            (point) => Number.isFinite(point.x) && Number.isFinite(point.z),
        ) &&
        calculateRoadPathLength(points) > GEOMETRY_EPSILON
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
