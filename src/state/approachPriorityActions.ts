import type { TrafficSignType } from '#/roads/trafficSigns';
import {
    createTrafficSignId,
    removeTrafficSign,
    setTrafficSign,
} from '#/roads/trafficSigns';
import { setApproachControl } from '#/roads/markings/roadMarkingConfiguration';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { createTrafficSignPlacements } from '#/traffic/signs/trafficSignPlacement';
import { pushHistoryEntry, useRoadEditorStore } from '#/state/roadEditorStore';
import { useApproachPriorityStore } from '#/state/approachPriorityStore';

/**
 * Assigns a right-of-way control to the selected incoming approach.
 */
export function assignApproachPriority(control: TrafficSignType | null): void {
    const selection = useApproachPriorityStore.getState();
    if (selection.nodeId === null || selection.segmentId === null) return;
    const editor = useRoadEditorStore.getState();
    const approach = {
        nodeId: selection.nodeId,
        segmentId: selection.segmentId,
    };
    const controlNetwork = setApproachControl(
        editor.network,
        approach,
        control,
    );
    if (controlNetwork === null) return;

    const signNetwork =
        control === null
            ? removeTrafficSign(controlNetwork, approach)
            : createControlSign(
                  editor.network,
                  controlNetwork,
                  approach,
                  control,
              );
    if (signNetwork === null || signNetwork === editor.network) return;
    useRoadEditorStore.setState({
        network: signNetwork,
        undoStack: pushHistoryEntry(editor.undoStack, editor),
        redoStack: [],
    });
}

function createControlSign(
    previousNetwork: ReturnType<typeof useRoadEditorStore.getState>['network'],
    network: ReturnType<typeof useRoadEditorStore.getState>['network'],
    approach: { readonly nodeId: string; readonly segmentId: string },
    type: TrafficSignType,
) {
    const existing = previousNetwork.trafficSigns?.find(
        (sign) =>
            sign.nodeId === approach.nodeId &&
            sign.segmentId === approach.segmentId,
    );
    const placement = createTrafficSignPlacements(
        network,
        buildLaneGraph(network),
    ).find(
        (candidate) =>
            candidate.nodeId === approach.nodeId &&
            candidate.segmentId === approach.segmentId,
    );
    const sign = existing ?? placement;
    if (sign === undefined) return null;
    const result = setTrafficSign(network, {
        ...sign,
        id: createTrafficSignId(approach),
        type,
    });
    return result.success ? result.network : null;
}
