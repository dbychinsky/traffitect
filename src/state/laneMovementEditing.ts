import type { RoadNetwork } from '#/roads/network';
import {
    getLaneMovementConfiguration,
    setCustomLaneMovementConfiguration,
} from '#/roads/markings/roadMarkingConfiguration';
import {
    createLaneMovementOwnerLaneId,
    normalizeLaneMovementTypes,
    type LaneMovementOwner,
} from '#/traffic/lanes/laneMovementConfiguration';
import type {
    LaneConnection,
    LaneGraph,
    LaneMovementType,
} from '#/traffic/lanes/laneGraph';

/**
 * Explains the editable and effective movement choices for one incoming lane.
 */
export interface LaneMovementEditorSelection {
    readonly availableMovements: readonly LaneMovementType[];
    readonly effectiveMovements: readonly LaneMovementType[];
}

/**
 * Returns the movements that are safe physical candidates for a lane owner.
 */
export function getLaneMovementEditorSelection(
    graph: LaneGraph,
    owner: LaneMovementOwner,
): LaneMovementEditorSelection {
    const sourceLaneId: string = createLaneMovementOwnerLaneId(owner);
    const candidateTrajectoryConnectionIds: ReadonlySet<string> = new Set(
        (graph.candidateTrajectories ?? graph.trajectories).map(
            (trajectory) => trajectory.connectionId,
        ),
    );
    const candidateConnections: readonly LaneConnection[] = (
        graph.candidateConnections ?? graph.connections
    ).filter(
        (connection) =>
            connection.sourceLaneId === sourceLaneId &&
            candidateTrajectoryConnectionIds.has(connection.id),
    );
    const effectiveTrajectoryConnectionIds: ReadonlySet<string> = new Set(
        graph.trajectories.map((trajectory) => trajectory.connectionId),
    );
    const effectiveConnections: readonly LaneConnection[] =
        graph.connections.filter(
            (connection) =>
                connection.sourceLaneId === sourceLaneId &&
                effectiveTrajectoryConnectionIds.has(connection.id),
        );
    return {
        availableMovements: normalizeLaneMovementTypes(
            candidateConnections.map((connection) => connection.movement),
        ),
        effectiveMovements: normalizeLaneMovementTypes(
            effectiveConnections.map((connection) => connection.movement),
        ),
    };
}

/**
 * Applies a selected movement set after ensuring every movement has a safe
 * physical candidate for the selected lane.
 */
export function setLaneMovementEditorMovements(
    network: RoadNetwork,
    graph: LaneGraph,
    owner: LaneMovementOwner,
    movements: readonly LaneMovementType[],
): RoadNetwork | null {
    const selection: LaneMovementEditorSelection =
        getLaneMovementEditorSelection(graph, owner);
    const allowedMovements: readonly LaneMovementType[] =
        normalizeLaneMovementTypes(movements);

    if (
        allowedMovements.length === 0 ||
        !allowedMovements.every((movement) =>
            selection.availableMovements.includes(movement),
        )
    ) {
        return null;
    }

    return setCustomLaneMovementConfiguration(network, {
        allowedMovements,
        owner,
    });
}

/**
 * Toggles a permitted movement while retaining at least one legal exit.
 */
export function toggleLaneMovementEditorMovement(
    network: RoadNetwork,
    graph: LaneGraph,
    owner: LaneMovementOwner,
    movement: LaneMovementType,
): RoadNetwork | null {
    const selection: LaneMovementEditorSelection =
        getLaneMovementEditorSelection(graph, owner);
    const configuration = getLaneMovementConfiguration(network, owner);
    const currentMovements: readonly LaneMovementType[] =
        configuration?.mode === 'custom'
            ? configuration.allowedMovements
            : selection.effectiveMovements;

    if (!selection.availableMovements.includes(movement)) {
        return null;
    }

    const nextMovements: readonly LaneMovementType[] =
        currentMovements.includes(movement)
            ? currentMovements.filter((candidate) => candidate !== movement)
            : [...currentMovements, movement];

    return setLaneMovementEditorMovements(network, graph, owner, nextMovements);
}
