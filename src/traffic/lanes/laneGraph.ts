import {
    getRoadProfileDescriptor,
    type RoadNodeId,
    type RoadPoint,
    type RoadProfile,
    type RoadProfileDefinition,
    type RoadProfileDescriptor,
    type RoadSegmentId,
} from '#/roads/model';
import {
    calculatePathOffsetPoint,
    calculateRoadPathLength,
    createCurvedRoadPath,
    createRoadRenderLayout,
    isVehiclePathWithinPavement,
    type RoadRenderSection,
    type RoadRenderLayout,
} from '#/roads/roadGeometry';
import {
    resolveRoadSegmentPoints,
    type RoadNetwork,
    type RoadSegment,
} from '#/roads/network';
import {
    createLanesWithConnectivity,
    resolveLaneConnectivity,
    type ResolvedLaneConnectivity,
} from '#/traffic/lanes/laneConnectivity';
import {
    resolveLaneConnectionTrajectories,
    type ResolvedLaneConnectionTrajectories,
} from '#/traffic/lanes/laneTrajectories';
import { LARGEST_VEHICLE_DIMENSIONS } from '#/traffic/vehicles/vehicleTypes';
import { getLaneMovementConfigurations } from '#/roads/markings/roadMarkingConfiguration';
import {
    createLaneMovementOwnerKey,
    type LaneMovementConfiguration,
    type LaneMovementOwner,
} from '#/traffic/lanes/laneMovementConfiguration';

/**
 * Identifies one directed traffic lane in a road segment.
 */
export type LaneId = string;

/**
 * Defines the direction of travel relative to its parent road segment.
 */
export type LaneDirection = 'forward' | 'backward';

/**
 * Identifies one permitted directed transition between two traffic lanes.
 */
export type LaneConnectionId = string;

/**
 * Defines the vehicle movement relative to its incoming lane direction.
 */
export type LaneMovementType = 'straight' | 'left' | 'right';

/**
 * Lists lane links reserved for future junction connectivity.
 */
export interface LaneConnectivity {
    readonly incomingLaneIds: readonly LaneId[];
    readonly outgoingLaneIds: readonly LaneId[];
}

/**
 * Represents one permitted directed transition through a shared road node.
 */
export interface LaneConnection {
    readonly id: LaneConnectionId;
    readonly sourceLaneId: LaneId;
    readonly targetLaneId: LaneId;
    readonly nodeId: RoadNodeId;
    readonly movement: LaneMovementType;
}

/**
 * Represents the physical centerline path for one permitted lane connection.
 */
export interface LaneConnectionTrajectory {
    readonly connectionId: LaneConnectionId;
    readonly points: readonly RoadPoint[];
}

/**
 * Describes why a lane connection has no constructible physical trajectory.
 */
export interface LaneConnectionTrajectoryIssue {
    readonly connectionId: LaneConnectionId;
    readonly reason:
        | 'coincident-turn-endpoints'
        | 'invalid-lane-tangent'
        | 'invalid-trajectory'
        | 'missing-lane'
        | 'unsafe-vehicle-footprint';
}

/**
 * Describes the geometry and identity of one physical directed lane before
 * junction connectivity is resolved.
 */
export interface PhysicalLane {
    /** Stable identifier: `<segment id>:<direction>:<index>`. */
    readonly id: LaneId;
    readonly segmentId: RoadSegmentId;
    /** Profile definition of the road that owns the lane. */
    readonly roadProfile: RoadProfileDefinition;
    /**
     * Position within the lanes of one direction, from the outermost lane
     * (`0`) toward the reference path.
     */
    readonly index: number;
    readonly direction: LaneDirection;
    readonly startNodeId: RoadNodeId;
    readonly endNodeId: RoadNodeId;
    /** Centerline ordered in the direction of travel. */
    readonly centerline: readonly RoadPoint[];
    readonly width: number;
}

/**
 * Represents one physical directed traffic lane.
 */
export interface Lane extends PhysicalLane {
    /**
     * Profile of the road that owns the lane, used for junction right of way.
     */
    readonly roadProfile: RoadProfile;
    readonly connectivity: LaneConnectivity;
}

/**
 * Describes one road segment for physical lane generation without a road
 * network. It also accepts model-only profile definitions, so geometry
 * fixtures can generate lanes for profiles that networks do not support yet.
 */
export interface PhysicalLaneSegment {
    readonly id: RoadSegmentId;
    readonly startNodeId: RoadNodeId;
    readonly endNodeId: RoadNodeId;
    readonly profile: RoadProfileDefinition;
    /** Untrimmed reference path from the start node to the end node. */
    readonly referencePath: readonly RoadPoint[];
    /**
     * Reference path trimmed at junction approaches. It equals
     * `referencePath` when no endpoint meets a multi-road junction.
     */
    readonly trimmedReferencePath: readonly RoadPoint[];
}

/**
 * Contains every directed lane generated from a road network snapshot.
 */
export interface LaneGraph {
    /**
     * Physically safe directionally legal connections before automatic or custom
     * lane-use policy is applied.
     */
    readonly candidateConnections?: readonly LaneConnection[];
    /** Physical paths for every `candidateConnections` entry. */
    readonly candidateTrajectories?: readonly LaneConnectionTrajectory[];
    /** Existing automatic lane assignment after physical validation. */
    readonly automaticConnections?: readonly LaneConnection[];
    readonly lanes: readonly Lane[];
    readonly connections: readonly LaneConnection[];
    readonly trajectories: readonly LaneConnectionTrajectory[];
    readonly trajectoryIssues: readonly LaneConnectionTrajectoryIssue[];
    /** Candidate connections suppressed by a custom lane-use configuration. */
    readonly excludedByMovementRestrictionConnectionIds?: readonly LaneConnectionId[];
    /** Persisted custom owners without any physically valid selected movement. */
    readonly unavailableMovementConfigurationOwnerKeys?: readonly string[];
    /** Explicit destination keys that have no physically valid candidate. */
    readonly unavailableExplicitConnectionKeys?: readonly string[];
}

const MINIMUM_PATH_LENGTH: number = 0.000001;
const MAXIMUM_VEHICLE_LENGTH: number = LARGEST_VEHICLE_DIMENSIONS.length;
const MAXIMUM_VEHICLE_WIDTH: number = LARGEST_VEHICLE_DIMENSIONS.width;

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
    const renderLayout: RoadRenderLayout = createRoadRenderLayout(network);
    const renderSectionsById: ReadonlyMap<string, RoadRenderSection> = new Map(
        renderLayout.sections.map((section) => [section.id, section]),
    );
    for (const segment of segments) {
        appendSegmentLanes(
            lanes,
            network,
            segment,
            renderSectionsById.get(segment.id),
        );
    }

    const connectivity: ResolvedLaneConnectivity =
        resolveLaneConnectivity(lanes);
    const segmentsById: ReadonlyMap<RoadSegmentId, RoadSegment> = new Map(
        segments.map((segment) => [segment.id, segment]),
    );
    const multiRoadJunctionNodeIds: ReadonlySet<RoadNodeId> = new Set(
        renderLayout.junctions
            .filter((junction) => junction.pathPoints === null)
            .map((junction) => junction.nodeId),
    );
    const connectionIdsToOptimize: ReadonlySet<LaneConnectionId> =
        createVehicleAwareConnectionIds(
            connectivity.candidateConnections,
            lanes,
            segmentsById,
            multiRoadJunctionNodeIds,
        );
    const resolvedCandidateTrajectories: ResolvedLaneConnectionTrajectories =
        resolveLaneConnectionTrajectories(
            connectivity.lanes,
            connectivity.candidateConnections,
            {
                connectionIdsToOptimize,
                pavement: renderLayout,
                vehicleLength: MAXIMUM_VEHICLE_LENGTH,
                vehicleWidth: MAXIMUM_VEHICLE_WIDTH,
            },
        );
    const safeCandidateTrajectories: LaneConnectionTrajectory[] =
        resolvedCandidateTrajectories.trajectories.filter((trajectory) =>
            isTrajectoryVehicleFootprintSafe(
                trajectory,
                connectionIdsToOptimize,
                renderLayout,
            ),
        );
    const resolvedAutomaticTrajectories: ResolvedLaneConnectionTrajectories =
        resolveLaneConnectionTrajectories(
            connectivity.lanes,
            connectivity.connections,
            {
                connectionIdsToOptimize,
                pavement: renderLayout,
                vehicleLength: MAXIMUM_VEHICLE_LENGTH,
                vehicleWidth: MAXIMUM_VEHICLE_WIDTH,
            },
        );
    const safeAutomaticTrajectories: readonly LaneConnectionTrajectory[] =
        resolvedAutomaticTrajectories.trajectories.filter((trajectory) =>
            isTrajectoryVehicleFootprintSafe(
                trajectory,
                connectionIdsToOptimize,
                renderLayout,
            ),
        );
    const unsafeAutomaticTrajectoryIssues: readonly LaneConnectionTrajectoryIssue[] =
        resolvedAutomaticTrajectories.trajectories
            .filter(
                (trajectory) => !safeAutomaticTrajectories.includes(trajectory),
            )
            .map((trajectory) =>
                Object.freeze({
                    connectionId: trajectory.connectionId,
                    reason: 'unsafe-vehicle-footprint' as const,
                }),
            );

    const safeConnectionIds: ReadonlySet<LaneConnectionId> = new Set(
        safeCandidateTrajectories.map((trajectory) => trajectory.connectionId),
    );
    const candidateConnections: readonly LaneConnection[] =
        connectivity.candidateConnections.filter((connection) =>
            safeConnectionIds.has(connection.id),
        );
    const automaticConnections: readonly LaneConnection[] =
        connectivity.connections;
    const effectiveResolution: EffectiveLaneConnectionResolution =
        resolveEffectiveLaneConnections(
            network,
            lanes,
            candidateConnections,
            automaticConnections,
        );
    const effectiveConnectionIds: ReadonlySet<LaneConnectionId> = new Set(
        effectiveResolution.connections.map((connection) => connection.id),
    );
    const trajectoriesByConnectionId: ReadonlyMap<
        LaneConnectionId,
        LaneConnectionTrajectory
    > = new Map(
        [...safeAutomaticTrajectories, ...safeCandidateTrajectories].map(
            (trajectory) => [trajectory.connectionId, trajectory],
        ),
    );

    return Object.freeze({
        automaticConnections: Object.freeze(automaticConnections),
        candidateConnections: Object.freeze(candidateConnections),
        candidateTrajectories: Object.freeze(safeCandidateTrajectories),
        excludedByMovementRestrictionConnectionIds: Object.freeze(
            effectiveResolution.excludedConnectionIds,
        ),
        lanes: createLanesWithConnectivity(
            lanes,
            effectiveResolution.connections,
        ),
        connections: Object.freeze(effectiveResolution.connections),
        trajectories: Object.freeze(
            [...effectiveConnectionIds]
                .map((connectionId) =>
                    trajectoriesByConnectionId.get(connectionId),
                )
                .filter(
                    (trajectory): trajectory is LaneConnectionTrajectory =>
                        trajectory !== undefined,
                ),
        ),
        trajectoryIssues: Object.freeze([
            ...resolvedAutomaticTrajectories.issues,
            ...unsafeAutomaticTrajectoryIssues,
        ]),
        unavailableMovementConfigurationOwnerKeys: Object.freeze(
            effectiveResolution.unavailableConfigurationOwnerKeys,
        ),
        unavailableExplicitConnectionKeys: Object.freeze(
            getLaneMovementConfigurations(network)
                .flatMap((configuration) =>
                    configuration.mode !== 'explicit'
                        ? []
                        : configuration.destinations
                              .filter((destination) => {
                                  const sourceId =
                                      createLaneMovementOwnerLaneId(
                                          configuration,
                                      );
                                  const targetId =
                                      createLaneMovementOwnerLaneId({
                                          ...destination,
                                          nodeId: configuration.nodeId,
                                      });
                                  return !candidateConnections.some(
                                      (connection) =>
                                          connection.nodeId ===
                                              configuration.nodeId &&
                                          connection.sourceLaneId ===
                                              sourceId &&
                                          connection.targetLaneId === targetId,
                                  );
                              })
                              .map(
                                  (destination) =>
                                      `${createLaneMovementOwnerKey(configuration)}->${createLaneMovementOwnerLaneId({ ...destination, nodeId: configuration.nodeId })}`,
                              ),
                )
                .sort(),
        ),
    });
}

interface EffectiveLaneConnectionResolution {
    readonly connections: readonly LaneConnection[];
    readonly excludedConnectionIds: readonly LaneConnectionId[];
    readonly unavailableConfigurationOwnerKeys: readonly string[];
}

function resolveEffectiveLaneConnections(
    network: RoadNetwork,
    lanes: readonly Lane[],
    candidateConnections: readonly LaneConnection[],
    automaticConnections: readonly LaneConnection[],
): EffectiveLaneConnectionResolution {
    const configurationsByOwnerKey: ReadonlyMap<
        string,
        LaneMovementConfiguration
    > = new Map(
        getLaneMovementConfigurations(network).map((configuration) => [
            createLaneMovementOwnerKey(configuration),
            configuration,
        ]),
    );
    const lanesById: ReadonlyMap<LaneId, Lane> = new Map(
        lanes.map((lane) => [lane.id, lane]),
    );
    const excludedConnectionIds: LaneConnectionId[] = [];
    const connections: LaneConnection[] = [];

    for (const connection of automaticConnections) {
        const sourceLane: Lane | undefined = lanesById.get(
            connection.sourceLaneId,
        );
        const configuration: LaneMovementConfiguration | undefined =
            sourceLane === undefined
                ? undefined
                : configurationsByOwnerKey.get(
                      createLaneMovementOwnerKey(
                          createLaneMovementOwner(sourceLane),
                      ),
                  );
        if (configuration === undefined || configuration.mode === 'automatic') {
            connections.push(connection);
        }
    }

    for (const connection of candidateConnections) {
        const sourceLane: Lane | undefined = lanesById.get(
            connection.sourceLaneId,
        );
        const configuration: LaneMovementConfiguration | undefined =
            sourceLane === undefined
                ? undefined
                : configurationsByOwnerKey.get(
                      createLaneMovementOwnerKey(
                          createLaneMovementOwner(sourceLane),
                      ),
                  );

        if (configuration === undefined || configuration.mode === 'automatic') {
            continue;
        }
        if (
            configuration.mode === 'custom'
                ? configuration.allowedMovements.includes(connection.movement)
                : configuration.destinations.some(
                      (destination) =>
                          createLaneMovementOwnerLaneId({
                              ...destination,
                              nodeId: configuration.nodeId,
                          }) === connection.targetLaneId,
                  )
        ) {
            connections.push(connection);
        } else {
            excludedConnectionIds.push(connection.id);
        }
    }

    const unavailableConfigurationOwnerKeys: readonly string[] =
        getLaneMovementConfigurations(network)
            .filter(
                (configuration) =>
                    configuration.mode !== 'automatic' &&
                    !connections.some(
                        (connection) =>
                            connection.sourceLaneId ===
                                createLaneMovementOwnerLaneId(configuration) &&
                            connection.nodeId === configuration.nodeId,
                    ),
            )
            .map(createLaneMovementOwnerKey)
            .sort();

    return {
        connections: Object.freeze(connections),
        excludedConnectionIds: Object.freeze(excludedConnectionIds.sort()),
        unavailableConfigurationOwnerKeys: Object.freeze(
            unavailableConfigurationOwnerKeys,
        ),
    };
}

function createLaneMovementOwner(lane: Lane): LaneMovementOwner {
    return {
        direction: lane.direction,
        laneIndex: lane.index,
        nodeId: lane.endNodeId,
        segmentId: lane.segmentId,
    };
}

function createLaneMovementOwnerLaneId(owner: LaneMovementOwner): LaneId {
    return `${owner.segmentId}:${owner.direction}:${owner.laneIndex}`;
}

function createVehicleAwareConnectionIds(
    connections: readonly LaneConnection[],
    lanes: readonly Lane[],
    segmentsById: ReadonlyMap<RoadSegmentId, RoadSegment>,
    multiRoadJunctionNodeIds: ReadonlySet<RoadNodeId>,
): ReadonlySet<LaneConnectionId> {
    const lanesById: ReadonlyMap<LaneId, Lane> = new Map(
        lanes.map((lane) => [lane.id, lane]),
    );
    const connectionIds: Set<LaneConnectionId> = new Set();

    for (const connection of connections) {
        const sourceLane: Lane | undefined = lanesById.get(
            connection.sourceLaneId,
        );
        const targetLane: Lane | undefined = lanesById.get(
            connection.targetLaneId,
        );
        const sourceSegment: RoadSegment | undefined =
            sourceLane === undefined
                ? undefined
                : segmentsById.get(sourceLane.segmentId);
        const targetSegment: RoadSegment | undefined =
            targetLane === undefined
                ? undefined
                : segmentsById.get(targetLane.segmentId);

        if (
            multiRoadJunctionNodeIds.has(connection.nodeId) ||
            sourceSegment?.controlPoint !== undefined ||
            targetSegment?.controlPoint !== undefined
        ) {
            connectionIds.add(connection.id);
        }
    }

    return connectionIds;
}

function isTrajectoryVehicleFootprintSafe(
    trajectory: LaneConnectionTrajectory,
    vehicleAwareConnectionIds: ReadonlySet<LaneConnectionId>,
    renderLayout: ReturnType<typeof createRoadRenderLayout>,
): boolean {
    if (
        trajectory.points.length < 2 ||
        !vehicleAwareConnectionIds.has(trajectory.connectionId)
    ) {
        return true;
    }

    return isVehiclePathWithinPavement(
        renderLayout,
        trajectory.points,
        MAXIMUM_VEHICLE_LENGTH,
        MAXIMUM_VEHICLE_WIDTH,
    );
}

function appendSegmentLanes(
    lanes: Lane[],
    network: RoadNetwork,
    segment: RoadSegment,
    renderSection: RoadRenderSection | undefined,
): void {
    const fullCenterPath: readonly RoadPoint[] | null = createSegmentCenterPath(
        network,
        segment,
    );

    if (fullCenterPath === null) {
        return;
    }

    const centerPath: readonly RoadPoint[] =
        renderSection !== undefined &&
        (renderSection.hasStartJunction || renderSection.hasEndJunction)
            ? renderSection.pathPoints
            : fullCenterPath;

    for (const physicalLane of createPhysicalSegmentLanes({
        id: segment.id,
        startNodeId: segment.startNodeId,
        endNodeId: segment.endNodeId,
        profile: segment.profile,
        referencePath: fullCenterPath,
        trimmedReferencePath: centerPath,
    })) {
        lanes.push(createLane(physicalLane, segment.profile));
    }
}

/**
 * Generates the physical lanes of one road segment from its profile.
 *
 * Forward lanes are created before backward lanes. Within each direction the
 * lanes are ordered from the outermost lane toward the reference path, at the
 * signed center offsets of the profile descriptor. Invalid or degenerate paths
 * produce no lanes.
 */
export function createPhysicalSegmentLanes(
    segment: PhysicalLaneSegment,
): readonly PhysicalLane[] {
    if (
        !isValidCenterPath(segment.referencePath) ||
        !isValidCenterPath(segment.trimmedReferencePath)
    ) {
        return Object.freeze([]);
    }

    const lanes: PhysicalLane[] = [];
    const layout: RoadProfileDescriptor = getRoadProfileDescriptor(
        segment.profile,
    );

    appendDirectionalLanes(
        lanes,
        segment,
        'forward',
        layout.forwardLaneCount,
        layout,
    );
    appendDirectionalLanes(
        lanes,
        segment,
        'backward',
        layout.backwardLaneCount,
        layout,
    );

    return Object.freeze(lanes);
}

function createSegmentCenterPath(
    network: RoadNetwork,
    segment: RoadSegment,
): readonly RoadPoint[] | null {
    const segmentPoints: readonly [RoadPoint, RoadPoint] | null =
        resolveRoadSegmentPoints(network, segment);

    if (segmentPoints === null || !hasOnlyFinitePoints(segmentPoints)) {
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
    lanes: PhysicalLane[],
    segment: PhysicalLaneSegment,
    direction: LaneDirection,
    laneCount: number,
    layout: RoadProfileDescriptor,
): void {
    const offsets: readonly number[] =
        direction === 'forward'
            ? layout.forwardLaneCenterOffsets
            : layout.backwardLaneCenterOffsets;
    for (let index: number = 0; index < laneCount; index += 1) {
        const offset: number = offsets[index];
        const centerline: readonly RoadPoint[] = createLaneCenterline(
            segment.trimmedReferencePath,
            offset,
            direction,
            segment.referencePath,
        );

        if (isValidCenterPath(centerline)) {
            lanes.push(
                createPhysicalLane(
                    segment,
                    index,
                    direction,
                    layout.laneWidth,
                    centerline,
                ),
            );
        }
    }
}

function createLaneCenterline(
    centerPath: readonly RoadPoint[],
    offset: number,
    direction: LaneDirection,
    fullCenterPath: readonly RoadPoint[],
): readonly RoadPoint[] {
    const offsetPath: readonly RoadPoint[] = centerPath.map(
        (_, pointIndex: number) =>
            calculatePathOffsetPoint(centerPath, pointIndex, offset),
    );
    const tangentStablePath: readonly RoadPoint[] =
        stabilizeTrimmedPathTangents(offsetPath, centerPath, fullCenterPath);

    return direction === 'forward'
        ? tangentStablePath
        : [...tangentStablePath].reverse();
}

const TANGENT_TRANSITION_SUBDIVISIONS: number = 4;
const TANGENT_TRANSITION_PATH_POINT_COUNT: number = 2;

function stabilizeTrimmedPathTangents(
    offsetPath: readonly RoadPoint[],
    centerPath: readonly RoadPoint[],
    fullCenterPath: readonly RoadPoint[],
): readonly RoadPoint[] {
    if (
        offsetPath.length < 2 ||
        centerPath.length < 2 ||
        fullCenterPath.length < 2 ||
        (isSamePoint(centerPath[0], fullCenterPath[0]) &&
            isSamePoint(centerPath.at(-1)!, fullCenterPath.at(-1)!))
    ) {
        return offsetPath;
    }

    const firstTangent: RoadPoint | null = normalizeDifference(
        fullCenterPath[1],
        fullCenterPath[0],
    );
    const lastIndex: number = offsetPath.length - 1;
    const lastTangent: RoadPoint | null = normalizeDifference(
        fullCenterPath.at(-1)!,
        fullCenterPath.at(-2)!,
    );

    if (offsetPath.length <= TANGENT_TRANSITION_PATH_POINT_COUNT * 2) {
        return offsetPath;
    }

    const startTransitionEndIndex: number = TANGENT_TRANSITION_PATH_POINT_COUNT;
    const endTransitionStartIndex: number =
        lastIndex - TANGENT_TRANSITION_PATH_POINT_COUNT;
    const startTransitionEndTangent: RoadPoint | null = normalizeDifference(
        offsetPath[startTransitionEndIndex + 1],
        offsetPath[startTransitionEndIndex],
    );
    const endTransitionStartTangent: RoadPoint | null = normalizeDifference(
        offsetPath[endTransitionStartIndex],
        offsetPath[endTransitionStartIndex - 1],
    );

    return [
        offsetPath[0],
        ...createTangentTransitionSamples(
            offsetPath[0],
            offsetPath[startTransitionEndIndex],
            firstTangent,
            startTransitionEndTangent,
        ),
        ...offsetPath.slice(startTransitionEndIndex, endTransitionStartIndex),
        ...createTangentTransitionSamples(
            offsetPath[endTransitionStartIndex],
            offsetPath[lastIndex],
            endTransitionStartTangent,
            lastTangent,
        ),
        offsetPath[lastIndex],
    ];
}

function createTangentTransitionSamples(
    startPoint: RoadPoint,
    endPoint: RoadPoint,
    startTangent: RoadPoint | null,
    endTangent: RoadPoint | null,
): readonly RoadPoint[] {
    if (startTangent === null || endTangent === null) {
        return [];
    }

    const handleLength: number = calculateDistance(startPoint, endPoint) / 3;
    const firstControlPoint: RoadPoint = movePointAlongDirection(
        startPoint,
        startTangent,
        handleLength,
    );
    const secondControlPoint: RoadPoint = movePointAlongDirection(
        endPoint,
        endTangent,
        -handleLength,
    );

    return Array.from(
        { length: TANGENT_TRANSITION_SUBDIVISIONS - 1 },
        (_, index: number) =>
            calculateCubicBezierPoint(
                startPoint,
                firstControlPoint,
                secondControlPoint,
                endPoint,
                (index + 1) / TANGENT_TRANSITION_SUBDIVISIONS,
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

function normalizeDifference(from: RoadPoint, to: RoadPoint): RoadPoint | null {
    const x: number = from.x - to.x;
    const z: number = from.z - to.z;
    const length: number = Math.hypot(x, z);

    return length === 0 ? null : { x: x / length, z: z / length };
}

function movePointAlongDirection(
    point: RoadPoint,
    direction: RoadPoint,
    distance: number,
): RoadPoint {
    return {
        x: point.x + direction.x * distance,
        z: point.z + direction.z * distance,
    };
}

function isSamePoint(first: RoadPoint, second: RoadPoint): boolean {
    return (
        Math.abs(first.x - second.x) <= 0.000001 &&
        Math.abs(first.z - second.z) <= 0.000001
    );
}

function calculateDistance(first: RoadPoint, second: RoadPoint): number {
    return Math.hypot(second.x - first.x, second.z - first.z);
}

function createPhysicalLane(
    segment: PhysicalLaneSegment,
    index: number,
    direction: LaneDirection,
    width: number,
    centerline: readonly RoadPoint[],
): PhysicalLane {
    const immutableCenterline: readonly RoadPoint[] = Object.freeze(
        centerline.map((point: RoadPoint) => Object.freeze({ ...point })),
    );

    return Object.freeze({
        id: `${segment.id}:${direction}:${index}`,
        segmentId: segment.id,
        roadProfile: segment.profile,
        index,
        direction,
        startNodeId:
            direction === 'forward' ? segment.startNodeId : segment.endNodeId,
        endNodeId:
            direction === 'forward' ? segment.endNodeId : segment.startNodeId,
        centerline: immutableCenterline,
        width,
    });
}

/** Adds the network road profile and empty connectivity to a physical lane. */
function createLane(
    physicalLane: PhysicalLane,
    roadProfile: RoadProfile,
): Lane {
    const connectivity: LaneConnectivity = Object.freeze({
        incomingLaneIds: Object.freeze([]),
        outgoingLaneIds: Object.freeze([]),
    });

    return Object.freeze({ ...physicalLane, roadProfile, connectivity });
}

function isValidCenterPath(points: readonly RoadPoint[]): boolean {
    return (
        points.length >= 2 &&
        hasOnlyFinitePoints(points) &&
        calculateRoadPathLength(points) > MINIMUM_PATH_LENGTH
    );
}

function hasOnlyFinitePoints(points: readonly RoadPoint[]): boolean {
    return points.every(
        (point: RoadPoint) =>
            Number.isFinite(point.x) && Number.isFinite(point.z),
    );
}

function compareRoadSegments(first: RoadSegment, second: RoadSegment): number {
    return first.id.localeCompare(second.id);
}
