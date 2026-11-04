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

});
