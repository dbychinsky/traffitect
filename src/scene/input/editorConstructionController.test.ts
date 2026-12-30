import { beforeEach, describe, expect, it } from 'vitest';
import { createRoadNetwork } from '#/roads/network';
import { editorConstructionController } from '#/scene/input/editorConstructionController';
import { useRoadEditorStore } from '#/state/roadEditorStore';

describe('editorConstructionController', () => {
    beforeEach(() => {
        useRoadEditorStore.setState({
            network: createRoadNetwork(),
            undoStack: [],
            redoStack: [],
            draft: null,
            isRoadToolActive: false,
            isRoadRemovalToolActive: false,
            selectedRoadProfile: 'two-lane',
            selectedRoadShape: 'straight',
        });
    });

    it('uses the existing construction state machine for preview and confirmation', () => {
        useRoadEditorStore.getState().activateRoadTool();

        editorConstructionController.confirm({ x: 0, z: 0 });
        editorConstructionController.preview({ x: 12, z: 0 }, true);
        editorConstructionController.confirm({ x: 12, z: 0 });

        expect(useRoadEditorStore.getState().network.segments).toHaveLength(1);
        expect(useRoadEditorStore.getState().undoStack).toHaveLength(1);
    });

    it('does not start a road without a selected road tool', () => {
        editorConstructionController.confirm({ x: 0, z: 0 });

        expect(useRoadEditorStore.getState().draft).toBeNull();
        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(false);
    });

    it('cancels a draft without changing the road network', () => {
        useRoadEditorStore.getState().activateRoadTool();
        editorConstructionController.confirm({ x: 0, z: 0 });

        editorConstructionController.cancel();

        expect(useRoadEditorStore.getState().draft).toBeNull();
        expect(useRoadEditorStore.getState().network.segments).toHaveLength(0);
    });

    it('finishes an unfinished straight construction without committing it', () => {
        useRoadEditorStore.getState().activateRoadTool();
        editorConstructionController.confirm({ x: 0, z: 0 });

        editorConstructionController.finish();

        expect(useRoadEditorStore.getState().draft).toBeNull();
        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(true);
    });
});
