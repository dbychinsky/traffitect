import type { RoadNetwork } from '#/roads/network';
import {
    getLaneMovementConfiguration,
    setCustomLaneMovementConfiguration,
    setExplicitLaneMovementConfiguration,
} from '#/roads/markings/roadMarkingConfiguration';
import {
    createLaneMovementOwnerLaneId,
    normalizeLaneMovementTypes,
    type LaneMovementOwner,
    type LaneConnectionDestination,
} from '#/traffic/lanes/laneMovementConfiguration';
import type {
    LaneConnection,
    LaneGraph,
    LaneMovementType,
} from '#/traffic/lanes/laneGraph';

/**
 * Toggles one safe destination without changing any other outgoing connection.
 */
export function toggleLaneConnection(
    network: RoadNetwork,
    graph: LaneGraph,
    owner: LaneMovementOwner,
    destination: LaneConnectionDestination,
): RoadNetwork | null {
    const sourceId: string = createLaneMovementOwnerLaneId(owner);
    const targetId: string = createLaneMovementOwnerLaneId({
        ...destination,
        nodeId: owner.nodeId,
    });
    const candidates = (graph.candidateConnections ?? []).filter(
        (connection) =>
            connection.nodeId === owner.nodeId &&
            connection.sourceLaneId === sourceId &&
            (graph.candidateTrajectories ?? []).some(
                (trajectory) => trajectory.connectionId === connection.id,
            ),
    );
    if (
        !candidates.some((connection) => connection.targetLaneId === targetId)
    ) {
        return null;
    }
    const configuration = getLaneMovementConfiguration(network, owner);
    if (
        configuration?.mode !== 'explicit' &&
        !hasRepresentableEffectiveConnections(graph, owner)
    ) {
        return null;
    }
    const destinations: readonly LaneConnectionDestination[] =
        configuration?.mode === 'explicit'
            ? configuration.destinations
            : graph.connections
                  .filter(
                      (connection) =>
                          connection.nodeId === owner.nodeId &&
                          connection.sourceLaneId === sourceId &&
                          graph.trajectories.some(
                              (trajectory) =>
                                  trajectory.connectionId === connection.id,
                          ),
                  )
                  .flatMap((connection) => {
                      const lane = graph.lanes.find(
                          (candidate) =>
                              candidate.id === connection.targetLaneId,
                      );
                      return lane === undefined
                          ? []
                          : [
                                {
                                    direction: lane.direction,
                                    laneIndex: lane.index,
                                    segmentId: lane.segmentId,
                                },
                            ];
                  });
    const matches = (item: LaneConnectionDestination): boolean =>
        item.segmentId === destination.segmentId &&
        item.direction === destination.direction &&
        item.laneIndex === destination.laneIndex;
    const next = destinations.some(matches)
        ? destinations.filter((item) => !matches(item))
        : [...destinations, destination];
    if (
        !next.some((item) =>
            candidates.some(
                (connection) =>
                    connection.targetLaneId ===
                    createLaneMovementOwnerLaneId({
                        ...item,
                        nodeId: owner.nodeId,
                    }),
            ),
        )
    ) {
        return null;
    }
    return setExplicitLaneMovementConfiguration(network, owner, next);
}

/**
 * Explains the editable and effective movement choices for one incoming lane.
 */
export interface LaneMovementEditorSelection {
    readonly availableMovements: readonly LaneMovementType[];
    readonly effectiveMovements: readonly LaneMovementType[];
}

/**
 * Starts an explicit policy with the current effective outgoing connections.
 */
export function initializeExplicitLaneConnections(
    network: RoadNetwork,
    graph: LaneGraph,
    owner: LaneMovementOwner,
): RoadNetwork | null {
    if (getLaneMovementConfiguration(network, owner)?.mode === 'explicit') {
        return network;
    }
    if (!hasRepresentableEffectiveConnections(graph, owner)) {
        return null;
    }
    const sourceId = createLaneMovementOwnerLaneId(owner);
    const trajectories = new Set(
        graph.trajectories.map((trajectory) => trajectory.connectionId),
    );
    const destinations = graph.connections
        .filter(
            (connection) =>
                connection.nodeId === owner.nodeId &&
                connection.sourceLaneId === sourceId &&
                trajectories.has(connection.id) &&
                (graph.candidateConnections ?? []).some(
                    (candidate) => candidate.id === connection.id,
                ) &&
                (graph.candidateTrajectories ?? []).some(
                    (trajectory) => trajectory.connectionId === connection.id,
                ),
        )
        .flatMap((connection) => {
            const lane = graph.lanes.find(
                (candidate) => candidate.id === connection.targetLaneId,
            );
            return lane === undefined
                ? []
                : [
                      {
                          direction: lane.direction,
                          laneIndex: lane.index,
                          segmentId: lane.segmentId,
                      },
                  ];
        });
    return setExplicitLaneMovementConfiguration(network, owner, destinations);
}

function hasRepresentableEffectiveConnections(
    graph: LaneGraph,
    owner: LaneMovementOwner,
): boolean {
    const sourceId = createLaneMovementOwnerLaneId(owner);
    const effectiveTrajectories = new Set(
        graph.trajectories.map((trajectory) => trajectory.connectionId),
    );
    const candidateTrajectories = new Set(
        (graph.candidateTrajectories ?? []).map(
            (trajectory) => trajectory.connectionId,
        ),
    );
    return graph.connections
        .filter(
            (connection) =>
                connection.nodeId === owner.nodeId &&
                connection.sourceLaneId === sourceId &&
                effectiveTrajectories.has(connection.id),
        )
        .every(
            (connection) =>
                candidateTrajectories.has(connection.id) &&
                (graph.candidateConnections ?? []).some(
                    (candidate) => candidate.id === connection.id,
                ),
        );
}

/**
 * Returns the movement owner of an incoming lane that has editable movements.
 *
 * The lane is identified by its ID, for example from a picked lane position.
 * Returns null for an unknown lane or a lane without safe movements.
 */
export function findEditableLaneMovementOwner(
    graph: LaneGraph,
    laneId: string | null | undefined,
): LaneMovementOwner | null {
    const lane = graph.lanes.find((candidate) => candidate.id === laneId);

    if (lane === undefined) {
        return null;
    }

    const owner: LaneMovementOwner = {
        direction: lane.direction,
        laneIndex: lane.index,
        nodeId: lane.endNodeId,
        segmentId: lane.segmentId,
    };

    return getLaneMovementEditorSelection(graph, owner).availableMovements
        .length > 0
        ? owner
        : null;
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

    const configuration = getLaneMovementConfiguration(network, owner);
    if (configuration?.mode === 'explicit') {
        const sourceId = createLaneMovementOwnerLaneId(owner);
        const effectiveMovements = selection.effectiveMovements;
        const candidateTrajectories = new Set(
            (graph.candidateTrajectories ?? []).map(
                (trajectory) => trajectory.connectionId,
            ),
        );
        const destinations = (graph.candidateConnections ?? [])
            .filter(
                (connection) =>
                    connection.sourceLaneId === sourceId &&
                    connection.nodeId === owner.nodeId &&
                    candidateTrajectories.has(connection.id) &&
                    allowedMovements.includes(connection.movement) &&
                    (!effectiveMovements.includes(connection.movement) ||
                        graph.connections.some(
                            (effective) => effective.id === connection.id,
                        )),
            )
            .flatMap((connection) => {
                const lane = graph.lanes.find(
                    (candidate) => candidate.id === connection.targetLaneId,
                );
                return lane === undefined
                    ? []
                    : [
                          {
                              direction: lane.direction,
                              laneIndex: lane.index,
                              segmentId: lane.segmentId,
                          },
                      ];
            });
        return setExplicitLaneMovementConfiguration(
            network,
            owner,
            destinations,
        );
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
