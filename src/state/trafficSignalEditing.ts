import type { RoadNodeId } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import type { LaneConnectionId } from '#/traffic/lanes/laneGraph';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import {
    generateAutomaticSignalProgram,
    validateTrafficSignalController,
    type JunctionTrafficSignalController,
    type TrafficSignalPhase,
} from '#/traffic/signals/trafficSignalProgram';
import { nodeTouchesAsymmetricRoad } from '#/roads/roadProfileSupport';
import { ASYMMETRIC_SIGNAL_UNSUPPORTED_MESSAGE } from '#/state/roadEditMessages';
import { pushHistoryEntry, useRoadEditorStore } from '#/state/roadEditorStore';

export type TrafficSignalEditResult =
    | { readonly success: true }
    | { readonly success: false; readonly error: string };

export function generateAndEnableTrafficSignals(
    nodeId: RoadNodeId,
): TrafficSignalEditResult {
    const network = useRoadEditorStore.getState().network;
    if (nodeTouchesAsymmetricRoad(network, nodeId)) {
        return { success: false, error: ASYMMETRIC_SIGNAL_UNSUPPORTED_MESSAGE };
    }
    const graph = buildLaneGraph(network);
    const result = generateAutomaticSignalProgram(graph, nodeId);
    if (!result.success) {
        return { success: false, error: result.error };
    }
    const previous = getController(network, nodeId);
    const previousPolicies = new Map(
        previous?.movementPermissions?.map((permission) => [
            permission.connectionId,
            permission.rightOnRedPolicy,
        ]),
    );
    return saveController(network, {
        ...result.controller,
        ...(previous?.rightOnRedPolicy === undefined
            ? {}
            : { rightOnRedPolicy: previous.rightOnRedPolicy }),
        movementPermissions: result.controller.movementPermissions?.map(
            (permission) => {
                const policy = graph.connections.some(
                    (connection) =>
                        connection.id === permission.connectionId &&
                        connection.movement === 'right',
                )
                    ? previousPolicies.get(permission.connectionId)
                    : undefined;
                return policy === undefined
                    ? permission
                    : { ...permission, rightOnRedPolicy: policy };
            },
        ),
    });
}

export function setTrafficSignalControllerEnabled(
    nodeId: RoadNodeId,
    isEnabled: boolean,
): TrafficSignalEditResult {
    const network = useRoadEditorStore.getState().network;
    const controller = getController(network, nodeId);
    if (controller === null) {
        return isEnabled
            ? generateAndEnableTrafficSignals(nodeId)
            : { success: true };
    }
    return saveController(network, { ...controller, enabled: isEnabled });
}

export function removeTrafficSignalController(nodeId: RoadNodeId): void {
    const network = useRoadEditorStore.getState().network;
    saveNetwork({
        ...network,
        trafficSignalControllers: (
            network.trafficSignalControllers ?? []
        ).filter((controller) => controller.nodeId !== nodeId),
    });
}

export function restoreAutomaticTrafficSignalProgram(
    nodeId: RoadNodeId,
): TrafficSignalEditResult {
    return generateAndEnableTrafficSignals(nodeId);
}

/** Validates and commits one complete phase editor draft as a history action. */
export function saveTrafficSignalControllerDraft(
    controller: JunctionTrafficSignalController,
): TrafficSignalEditResult {
    const network = useRoadEditorStore.getState().network;
    if (getController(network, controller.nodeId) === null) {
        return {
            success: false,
            error: 'The signal controller no longer exists.',
        };
    }
    const error = validateTrafficSignalController(
        buildLaneGraph(network),
        controller,
    );
    if (error !== null) {
        return { success: false, error: explainValidationError(error) };
    }
    return saveController(network, controller);
}

export function setTrafficSignalPhaseDuration(
    nodeId: RoadNodeId,
    phaseId: string,
    greenSeconds: number,
): TrafficSignalEditResult {
    return updateController(nodeId, (controller) => ({
        ...controller,
        phases: controller.phases.map((phase) =>
            phase.id === phaseId ? { ...phase, greenSeconds } : phase,
        ),
    }));
}

export function setTrafficSignalTransitionDurations(
    nodeId: RoadNodeId,
    yellowSeconds: number,
    allRedSeconds: number,
): TrafficSignalEditResult {
    return updateController(nodeId, (controller) => ({
        ...controller,
        allRedSeconds,
        yellowSeconds,
    }));
}

export function addTrafficSignalPhase(
    nodeId: RoadNodeId,
): TrafficSignalEditResult {
    const network = useRoadEditorStore.getState().network;
    const controller = getController(network, nodeId);
    if (controller === null) {
        return { success: false, error: 'Enable traffic signals first.' };
    }
    const graph = buildLaneGraph(network);
    const nextConnection = graph.connections.find(
        (connection) => connection.nodeId === nodeId,
    );
    if (nextConnection === undefined) {
        return { success: false, error: 'No permitted lane movements.' };
    }
    let phaseNumber: number = controller.phases.length + 1;
    while (
        controller.phases.some(
            (candidate) =>
                candidate.id === `${nodeId}:manual-phase:${phaseNumber}`,
        )
    ) {
        phaseNumber += 1;
    }
    const phase: TrafficSignalPhase = {
        greenSeconds: 18,
        id: `${nodeId}:manual-phase:${phaseNumber}`,
        movementConnectionIds: [nextConnection.id],
    };
    return saveController(network, {
        ...controller,
        phases: [...controller.phases, phase],
    });
}

export function removeTrafficSignalPhase(
    nodeId: RoadNodeId,
    phaseId: string,
): TrafficSignalEditResult {
    return updateController(nodeId, (controller) => ({
        ...controller,
        phases: controller.phases.filter((phase) => phase.id !== phaseId),
    }));
}

export function toggleTrafficSignalPhaseMovement(
    nodeId: RoadNodeId,
    phaseId: string,
    connectionId: LaneConnectionId,
): TrafficSignalEditResult {
    return updateController(nodeId, (controller) => ({
        ...controller,
        phases: controller.phases.map((phase) => {
            if (phase.id !== phaseId) {
                return phase;
            }
            const movementConnectionIds = phase.movementConnectionIds.includes(
                connectionId,
            )
                ? phase.movementConnectionIds.filter(
                      (id) => id !== connectionId,
                  )
                : [...phase.movementConnectionIds, connectionId];
            return { ...phase, movementConnectionIds };
        }),
    }));
}

function updateController(
    nodeId: RoadNodeId,
    update: (
        controller: JunctionTrafficSignalController,
    ) => JunctionTrafficSignalController,
): TrafficSignalEditResult {
    const network = useRoadEditorStore.getState().network;
    const controller = getController(network, nodeId);
    if (controller === null) {
        return { success: false, error: 'Enable traffic signals first.' };
    }
    return saveController(network, update(controller));
}

function saveController(
    network: RoadNetwork,
    controller: JunctionTrafficSignalController,
): TrafficSignalEditResult {
    if (
        controller.enabled &&
        nodeTouchesAsymmetricRoad(network, controller.nodeId)
    ) {
        return { success: false, error: ASYMMETRIC_SIGNAL_UNSUPPORTED_MESSAGE };
    }

    const graph = buildLaneGraph(network);
    if (controller.enabled) {
        const error = validateTrafficSignalController(graph, controller);
        if (error !== null) {
            return { success: false, error: explainValidationError(error) };
        }
    }

    const controllers = (network.trafficSignalControllers ?? []).filter(
        (candidate) => candidate.nodeId !== controller.nodeId,
    );
    saveNetwork({
        ...network,
        trafficSignalControllers: [...controllers, controller],
    });
    return { success: true };
}

function saveNetwork(network: RoadNetwork): void {
    const editor = useRoadEditorStore.getState();
    if (editor.network === network) {
        return;
    }
    useRoadEditorStore.setState({
        network,
        redoStack: [],
        undoStack: pushHistoryEntry(editor.undoStack, editor),
    });
}

function getController(
    network: RoadNetwork,
    nodeId: RoadNodeId,
): JunctionTrafficSignalController | null {
    return (
        network.trafficSignalControllers?.find(
            (controller) => controller.nodeId === nodeId,
        ) ?? null
    );
}

function explainValidationError(error: string): string {
    switch (error) {
        case 'invalid-phase':
            return 'This phase contains conflicting or invalid movements.';
        case 'missing-movement':
            return 'Every permitted movement needs a green phase.';
        case 'no-permitted-movements':
            return 'This junction has no permitted lane movements.';
        case 'unresolved-movements':
            return 'A lane trajectory is unresolved; signals remain inactive.';
        default:
            return 'The traffic signal edit is invalid.';
    }
}
