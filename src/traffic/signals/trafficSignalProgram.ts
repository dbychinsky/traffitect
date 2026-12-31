import type { RoadNodeId } from '#/roads/model';
import type {
    LaneConnection,
    LaneConnectionId,
    LaneGraph,
    Lane,
    LaneMovementType,
} from '#/traffic/lanes/laneGraph';
import { buildIntersectionConflicts } from '#/traffic/intersections/intersectionConflicts';

export const DEFAULT_SIGNAL_GREEN_SECONDS: number = 18;
export const DEFAULT_SIGNAL_YELLOW_SECONDS: number = 3;
export const DEFAULT_SIGNAL_ALL_RED_SECONDS: number = 1;
export const MIN_SIGNAL_YELLOW_SECONDS: number = 1;
export const MIN_SIGNAL_ALL_RED_SECONDS: number = 1;

export interface TrafficSignalPhase {
    readonly id: string;
    readonly movementConnectionIds: readonly LaneConnectionId[];
    readonly greenSeconds: number;
}

/**
 * Describes whether a lane movement may proceed under its signal indication.
 */
export type TrafficSignalMovementPermissionKind =
    'prohibited' | 'protected' | 'permissive';

/**
 * Describes whether right turns may proceed on circular red.
 */
export type TrafficSignalRightOnRedPolicy = 'allowed' | 'prohibited';

/**
 * Associates one lane connection with its green permission and red-turn policy.
 */
export interface TrafficSignalMovementPermission {
    readonly connectionId: LaneConnectionId;
    readonly kind: TrafficSignalMovementPermissionKind;
    /**
     * Overrides the inherited right-on-red policy for this right-turn movement.
     */
    readonly rightOnRedPolicy?: TrafficSignalRightOnRedPolicy;
}

/**
 * Stores one junction's signal phases and independent movement policies.
 */
export interface JunctionTrafficSignalController {
    readonly enabled: boolean;
    readonly nodeId: RoadNodeId;
    readonly yellowSeconds: number;
    readonly allRedSeconds: number;
    readonly phases: readonly TrafficSignalPhase[];
    readonly movementPermissions?: readonly TrafficSignalMovementPermission[];
    /**
     * Overrides the regional default for right turns on circular red.
     */
    readonly rightOnRedPolicy?: TrafficSignalRightOnRedPolicy;
}

export type TrafficSignalProgramError =
    | 'no-permitted-movements'
    | 'unresolved-movements'
    | 'invalid-phase'
    | 'invalid-movement-permission'
    | 'invalid-right-on-red-policy'
    | 'missing-movement';

export type TrafficSignalProgramResult =
    | {
          readonly success: true;
          readonly controller: JunctionTrafficSignalController;
      }
    | {
          readonly success: false;
          readonly error: TrafficSignalProgramError;
      };

/**
 * Creates a deterministic conflict-free program for one junction.
 */
export function generateAutomaticSignalProgram(
    graph: LaneGraph,
    nodeId: RoadNodeId,
): TrafficSignalProgramResult {
    const lanesById = new Map(graph.lanes.map((lane) => [lane.id, lane]));
    const movements: readonly LaneConnection[] = graph.connections
        .filter((connection) => connection.nodeId === nodeId)
        .sort((first, second) =>
            compareAutomaticMovements(first, second, lanesById),
        );

    if (movements.length === 0) {
        return { success: false, error: 'no-permitted-movements' };
    }

    const conflicts = buildIntersectionConflicts(graph);
    if (
        conflicts.unresolvedMovements.some(
            (movement) => movement.nodeId === nodeId,
        )
    ) {
        return { success: false, error: 'unresolved-movements' };
    }

    const conflictIdsByMovement: Map<
        LaneConnectionId,
        Set<LaneConnectionId>
    > = new Map(movements.map(({ id }) => [id, new Set()]));

    for (const conflict of conflicts.conflicts) {
        if (conflict.nodeId !== nodeId) {
            continue;
        }
        conflictIdsByMovement
            .get(conflict.firstConnectionId)
            ?.add(conflict.secondConnectionId);
        conflictIdsByMovement
            .get(conflict.secondConnectionId)
            ?.add(conflict.firstConnectionId);
    }

    const approachGroups = createApproachGroups(movements, lanesById);
    const conventionalGroups =
        approachGroups !== null &&
        approachGroups.every((group) =>
            hasCompatibleApproachMovements(
                group,
                conflictIdsByMovement,
                lanesById,
            ),
        )
            ? approachGroups
            : null;
    const mergingIds: ReadonlySet<LaneConnectionId> = new Set(
        movements
            .filter((movement) =>
                movements.some(
                    (other) =>
                        isLaneMerge(movement, other, lanesById) &&
                        getLaneIndex(movement, lanesById) >
                            getLaneIndex(other, lanesById),
                ),
            )
            .map(({ id }) => id),
    );
    const groups: LaneConnectionId[][] = conventionalGroups
        ? conventionalGroups.map((group) =>
              group.map((movement) => movement.id),
          )
        : createConflictFreeGroups(movements, conflictIdsByMovement);

    return {
        success: true,
        controller: Object.freeze({
            allRedSeconds: DEFAULT_SIGNAL_ALL_RED_SECONDS,
            enabled: true,
            nodeId,
            movementPermissions: Object.freeze(
                movements.map((movement) =>
                    Object.freeze({
                        connectionId: movement.id,
                        kind:
                            conventionalGroups !== null &&
                            (movement.movement === 'left' ||
                                mergingIds.has(movement.id))
                                ? ('permissive' as const)
                                : ('protected' as const),
                    }),
                ),
            ),
            phases: Object.freeze(
                groups.map((movementConnectionIds, index) =>
                    Object.freeze({
                        greenSeconds: DEFAULT_SIGNAL_GREEN_SECONDS,
                        id: `${nodeId}:signal-phase:${index + 1}`,
                        movementConnectionIds: Object.freeze(
                            movementConnectionIds,
                        ),
                    }),
                ),
            ),
            yellowSeconds: DEFAULT_SIGNAL_YELLOW_SECONDS,
        }),
    };
}

interface AutomaticApproach {
    readonly segmentId: string;
    readonly angle: number;
    readonly movements: LaneConnection[];
}

const OPPOSING_APPROACH_COSINE: number = -0.75;
const SAME_APPROACH_COSINE: number = 0.9;

function createApproachGroups(
    movements: readonly LaneConnection[],
    lanesById: ReadonlyMap<string, Lane>,
): LaneConnection[][] | null {
    const approaches: AutomaticApproach[] = [];
    for (const movement of movements) {
        const lane: Lane | undefined = lanesById.get(movement.sourceLaneId);
        const end = lane?.centerline.at(-1);
        const previous = lane?.centerline.at(-2);
        if (
            lane === undefined ||
            end === undefined ||
            previous === undefined ||
            Math.hypot(end.x - previous.x, end.z - previous.z) < 0.000001
        ) {
            return null;
        }
        const angle: number = getApproachAngle(lane);
        const approach = approaches.find(
            (candidate) => candidate.segmentId === lane.segmentId,
        );
        if (approach === undefined) {
            approaches.push({
                angle,
                movements: [movement],
                segmentId: lane.segmentId,
            });
        } else {
            if (Math.cos(approach.angle - angle) < SAME_APPROACH_COSINE) {
                return null;
            }
            approach.movements.push(movement);
        }
    }

    if (approaches.length > 4) {
        return null;
    }
    if (
        approaches.some(
            (approach) =>
                approaches.filter(
                    (candidate) =>
                        candidate !== approach &&
                        Math.cos(approach.angle - candidate.angle) <=
                            OPPOSING_APPROACH_COSINE,
                ).length > 1,
        )
    ) {
        return null;
    }
    const remaining = new Set(approaches);
    const groups: LaneConnection[][] = [];
    for (const approach of approaches) {
        if (!remaining.has(approach)) {
            continue;
        }
        const opposites = approaches.filter(
            (candidate) =>
                candidate !== approach &&
                Math.cos(approach.angle - candidate.angle) <=
                    OPPOSING_APPROACH_COSINE,
        );
        if (opposites.length > 1) {
            return null;
        }
        const opposite = opposites[0];
        if (opposite !== undefined && !remaining.has(opposite)) {
            return null;
        }
        remaining.delete(approach);
        if (opposite !== undefined) {
            remaining.delete(opposite);
        }
        const selected = new Set([approach, opposite]);
        groups.push(
            movements.filter((movement) =>
                approaches.some(
                    (candidate) =>
                        selected.has(candidate) &&
                        candidate.movements.includes(movement),
                ),
            ),
        );
    }
    return groups;
}

function hasCompatibleApproachMovements(
    movements: readonly LaneConnection[],
    conflicts: ReadonlyMap<LaneConnectionId, ReadonlySet<LaneConnectionId>>,
    lanesById: ReadonlyMap<string, Lane>,
): boolean {
    return movements.every((movement) =>
        movements.every((other) => {
            if (
                !conflicts.get(movement.id)?.has(other.id) ||
                isLaneMerge(movement, other, lanesById)
            ) {
                return true;
            }
            if (movement.movement !== 'left' && other.movement !== 'left') {
                return false;
            }
            const lane = lanesById.get(movement.sourceLaneId);
            const otherLane = lanesById.get(other.sourceLaneId);
            return (
                lane !== undefined &&
                otherLane !== undefined &&
                lane.segmentId !== otherLane.segmentId &&
                Math.cos(
                    getApproachAngle(lane) - getApproachAngle(otherLane),
                ) <= OPPOSING_APPROACH_COSINE
            );
        }),
    );
}

/**
 * Reports whether two lanes of one road lead into the same lane.
 *
 * They share a green, and the lane nearer to the centre gives way. Otherwise a
 * road that is narrower behind the junction would need a phase for every lane.
 */
function isLaneMerge(
    first: LaneConnection,
    second: LaneConnection,
    lanesById: ReadonlyMap<string, Lane>,
): boolean {
    return (
        first.sourceLaneId !== second.sourceLaneId &&
        first.targetLaneId === second.targetLaneId &&
        lanesById.get(first.sourceLaneId)?.segmentId ===
            lanesById.get(second.sourceLaneId)?.segmentId
    );
}

function getLaneIndex(
    movement: LaneConnection,
    lanesById: ReadonlyMap<string, Lane>,
): number {
    return lanesById.get(movement.sourceLaneId)?.index ?? 0;
}

function createConflictFreeGroups(
    movements: readonly LaneConnection[],
    conflictIdsByMovement: ReadonlyMap<
        LaneConnectionId,
        ReadonlySet<LaneConnectionId>
    >,
): LaneConnectionId[][] {
    const groups: LaneConnectionId[][] = [];

    for (const movement of movements) {
        const group: LaneConnectionId[] | undefined = groups.find((candidate) =>
            candidate.every(
                (movementId) =>
                    !conflictIdsByMovement.get(movement.id)?.has(movementId),
            ),
        );

        if (group === undefined) {
            groups.push([movement.id]);
        } else {
            group.push(movement.id);
        }
    }

    return groups;
}

function compareAutomaticMovements(
    first: LaneConnection,
    second: LaneConnection,
    lanesById: ReadonlyMap<string, Lane>,
): number {
    const movementOrder = { straight: 0, right: 1, left: 2 } as const;
    return (
        movementOrder[first.movement] - movementOrder[second.movement] ||
        getApproachAngle(lanesById.get(first.sourceLaneId)) -
            getApproachAngle(lanesById.get(second.sourceLaneId)) ||
        first.id.localeCompare(second.id)
    );
}

function getApproachAngle(lane: Lane | undefined): number {
    const end = lane?.centerline.at(-1);
    const previous = lane?.centerline.at(-2);
    return end === undefined || previous === undefined
        ? 0
        : Math.atan2(end.z - previous.z, end.x - previous.x);
}

/**
 * Validates phase membership and prevents conflicting protected greens.
 */
export function validateTrafficSignalController(
    graph: LaneGraph,
    controller: JunctionTrafficSignalController,
): TrafficSignalProgramError | null {
    const nodeMovements: ReadonlySet<LaneConnectionId> = new Set(
        graph.connections
            .filter((connection) => connection.nodeId === controller.nodeId)
            .map((connection) => connection.id),
    );
    if (nodeMovements.size === 0) {
        return 'no-permitted-movements';
    }

    const conflicts = buildIntersectionConflicts(graph);
    if (
        conflicts.unresolvedMovements.some(
            (movement) => movement.nodeId === controller.nodeId,
        )
    ) {
        return 'unresolved-movements';
    }

    const movementPermissions = resolveControllerMovementPermissions(
        controller,
        nodeMovements,
    );
    if (movementPermissions === null) {
        return 'invalid-movement-permission';
    }
    if (
        controller.rightOnRedPolicy !== undefined &&
        !isTrafficSignalRightOnRedPolicy(controller.rightOnRedPolicy)
    ) {
        return 'invalid-right-on-red-policy';
    }
    const movementById: ReadonlyMap<LaneConnectionId, LaneMovementType> =
        new Map(
            graph.connections
                .filter((connection) => connection.nodeId === controller.nodeId)
                .map((connection) => [connection.id, connection.movement]),
        );
    if (
        [...movementPermissions.values()].some(
            (permission) =>
                permission.rightOnRedPolicy !== undefined &&
                (!isTrafficSignalRightOnRedPolicy(
                    permission.rightOnRedPolicy,
                ) ||
                    movementById.get(permission.connectionId) !== 'right'),
        )
    ) {
        return 'invalid-right-on-red-policy';
    }

    const indicatedMovements: Set<LaneConnectionId> = new Set();
    const phaseIds: Set<string> = new Set();
    for (const phase of controller.phases) {
        if (
            phase.id.length === 0 ||
            phaseIds.has(phase.id) ||
            !Number.isFinite(phase.greenSeconds) ||
            phase.greenSeconds <= 0 ||
            phase.movementConnectionIds.length === 0
        ) {
            return 'invalid-phase';
        }
        phaseIds.add(phase.id);

        const movementIds: Set<LaneConnectionId> = new Set(
            phase.movementConnectionIds,
        );
        if (
            movementIds.size !== phase.movementConnectionIds.length ||
            [...movementIds].some((id) => !nodeMovements.has(id))
        ) {
            return 'invalid-phase';
        }

        for (const id of movementIds) {
            const permission = movementPermissions.get(id);
            if (permission?.kind === 'prohibited') {
                return 'invalid-movement-permission';
            }
            indicatedMovements.add(id);
            if (
                permission?.kind === 'protected' &&
                conflicts.conflicts.some(
                    (conflict) =>
                        conflict.nodeId === controller.nodeId &&
                        movementPermissions.get(
                            conflict.firstConnectionId === id
                                ? conflict.secondConnectionId
                                : conflict.firstConnectionId,
                        )?.kind === 'protected' &&
                        ((conflict.firstConnectionId === id &&
                            movementIds.has(conflict.secondConnectionId)) ||
                            (conflict.secondConnectionId === id &&
                                movementIds.has(conflict.firstConnectionId))),
                )
            ) {
                return 'invalid-phase';
            }
        }
    }

    if (
        !Number.isFinite(controller.yellowSeconds) ||
        controller.yellowSeconds < MIN_SIGNAL_YELLOW_SECONDS ||
        !Number.isFinite(controller.allRedSeconds) ||
        controller.allRedSeconds < MIN_SIGNAL_ALL_RED_SECONDS ||
        controller.phases.length === 0
    ) {
        return 'invalid-phase';
    }

    return [...nodeMovements].every((id) => {
        const permission = movementPermissions.get(id);
        if (permission?.kind === 'prohibited') {
            return !indicatedMovements.has(id);
        }
        return permission?.kind === 'permissive' || indicatedMovements.has(id);
    })
        ? null
        : 'missing-movement';
}

function resolveControllerMovementPermissions(
    controller: JunctionTrafficSignalController,
    nodeMovements: ReadonlySet<LaneConnectionId>,
): ReadonlyMap<LaneConnectionId, TrafficSignalMovementPermission> | null {
    if (controller.movementPermissions === undefined) {
        const permissions = new Map<
            LaneConnectionId,
            TrafficSignalMovementPermission
        >();
        for (const phase of controller.phases) {
            for (const connectionId of phase.movementConnectionIds) {
                permissions.set(connectionId, {
                    connectionId,
                    kind: 'protected',
                });
            }
        }
        return permissions;
    }

    const permissions = new Map<
        LaneConnectionId,
        TrafficSignalMovementPermission
    >();
    for (const permission of controller.movementPermissions) {
        if (
            !nodeMovements.has(permission.connectionId) ||
            permissions.has(permission.connectionId) ||
            !isTrafficSignalMovementPermissionKind(permission.kind)
        ) {
            return null;
        }
        permissions.set(permission.connectionId, permission);
    }
    if (
        permissions.size !== nodeMovements.size ||
        [...nodeMovements].some(
            (connectionId) => !permissions.has(connectionId),
        )
    ) {
        return null;
    }
    return permissions;
}

function isTrafficSignalMovementPermissionKind(
    kind: unknown,
): kind is TrafficSignalMovementPermissionKind {
    return (
        kind === 'protected' || kind === 'permissive' || kind === 'prohibited'
    );
}

function isTrafficSignalRightOnRedPolicy(
    policy: unknown,
): policy is TrafficSignalRightOnRedPolicy {
    return policy === 'allowed' || policy === 'prohibited';
}

export function getEffectiveTrafficSignalControllers(
    graph: LaneGraph,
    controllers: readonly JunctionTrafficSignalController[] = [],
): readonly JunctionTrafficSignalController[] {
    return controllers.filter(
        (controller) =>
            controller.enabled &&
            validateTrafficSignalController(graph, controller) === null,
    );
}
