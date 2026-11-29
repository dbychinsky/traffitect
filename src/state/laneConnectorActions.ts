import type { LaneConnectorSelection } from '#/state/laneConnectorSelection';
import { useLaneConnectorStore } from '#/state/laneConnectorStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';

/**
 * Applies a confirmed connector selection through the existing editor store.
 */
export function applyLaneConnectorSelection(
    selection: LaneConnectorSelection,
): void {
    const editor = useRoadEditorStore.getState();
    if (!useLaneConnectorStore.getState().isActive) return;
    if (selection.kind === 'junction') {
        editor.selectLaneMovementTool(true);
        useRoadEditorStore.setState({ selectedLaneMovementOwner: null });
        useLaneConnectorStore.getState().selectNode(selection.nodeId);
        return;
    }
    if (selection.kind === 'incoming') {
        editor.selectLaneMovementOwner({
            direction: selection.lane.direction,
            laneIndex: selection.lane.index,
            nodeId: selection.lane.endNodeId,
            segmentId: selection.lane.segmentId,
        });
        return;
    }
    editor.toggleLaneConnection({
        direction: selection.lane.direction,
        laneIndex: selection.lane.index,
        segmentId: selection.lane.segmentId,
    });
}
