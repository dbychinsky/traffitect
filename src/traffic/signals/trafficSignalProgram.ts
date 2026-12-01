import type { RoadNodeId } from '#/roads/model';
import type {
    LaneConnection,
    LaneConnectionId,
    LaneGraph,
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

export interface JunctionTrafficSignalController {
    readonly enabled: boolean;
    readonly nodeId: RoadNodeId;
    readonly yellowSeconds: number;
    readonly allRedSeconds: number;
    readonly phases: readonly TrafficSignalPhase[];
}

export type TrafficSignalProgramError =
    | 'no-permitted-movements'
    | 'unresolved-movements'
    | 'invalid-phase'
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
    const movements: readonly LaneConnection[] = graph.connections
        .filter((connection) => connection.nodeId === nodeId)
        .sort((first, second) => first.id.localeCompare(second.id));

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

    return {
        success: true,
        controller: Object.freeze({
            allRedSeconds: DEFAULT_SIGNAL_ALL_RED_SECONDS,
            enabled: true,
            nodeId,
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

    const coveredMovements: Set<LaneConnectionId> = new Set();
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
            coveredMovements.add(id);
            if (
                conflicts.conflicts.some(
                    (conflict) =>
                        conflict.nodeId === controller.nodeId &&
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

    return [...nodeMovements].every((id) => coveredMovements.has(id))
        ? null
        : 'missing-movement';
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
