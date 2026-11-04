import { beforeEach, describe, expect, it } from 'vitest';
import { useRoadEditorStore } from './roadEditorStore';

describe('useRoadEditorStore', () => {
    beforeEach(() => {
        useRoadEditorStore.setState({
            roads: [],
            draft: null,
            isRoadToolActive: false,
            isAngleSnapEnabled: true,
        });
    });

    it('retains a completed road and clears its draft', () => {
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });
        roadEditor.finishRoad();

        expect(useRoadEditorStore.getState().roads).toEqual([
            {
                id: 'road-1',
                points: [
                    { x: 0, z: 0 },
                    { x: 5, z: 0 },
                ],
            },
        ]);
        expect(useRoadEditorStore.getState().draft).toBeNull();
    });

    it('confirms every placed section while discarding the preview section', () => {
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 5 });
        roadEditor.updateRoadPreview({ x: 10, z: 5 });
        roadEditor.finishRoadWithoutPreviewSection();

        expect(useRoadEditorStore.getState().roads).toEqual([
            {
                id: 'road-1',
                points: [
                    { x: 0, z: 0 },
                    { x: 5, z: 0 },
                    { x: 5, z: 5 },
                ],
            },
        ]);
        expect(useRoadEditorStore.getState().draft).toBeNull();
        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(false);
    });

    it('keeps an incomplete draft active when no section can be confirmed', () => {
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.finishRoadWithoutPreviewSection();

        expect(useRoadEditorStore.getState().roads).toEqual([]);
        expect(useRoadEditorStore.getState().draft).not.toBeNull();
        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(true);
    });
});
