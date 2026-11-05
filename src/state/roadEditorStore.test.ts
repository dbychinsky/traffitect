import { beforeEach, describe, expect, it } from 'vitest';
import { useRoadEditorStore } from './roadEditorStore';

describe('useRoadEditorStore', () => {
    beforeEach(() => {
        useRoadEditorStore.setState({
            roads: [],
            draft: null,
            isRoadToolActive: false,
            isAngleSnapEnabled: true,
            selectedRoadShape: 'straight',
            selectedRoadDirection: 'two-way',
            hoveredRoadEndpoint: null,
        });
    });

    it('starts a straight road draft with the first click', () => {
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });

        expect(useRoadEditorStore.getState().draft).toEqual({
            points: [{ x: 0, z: 0 }],
            previewPoint: null,
            isPreviewAngleSnapped: false,
        });
        expect(useRoadEditorStore.getState().roads).toEqual([]);
    });

    it('commits exactly one straight road on the second click', () => {
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.updateRoadPreview({ x: 5, z: 0 });
        const previewPoint = useRoadEditorStore.getState().draft?.previewPoint;
        roadEditor.placeRoadPoint({ x: 5, z: 0 });

        expect(useRoadEditorStore.getState().roads).toEqual([
            {
                id: 'road-1',
                points: [
                    { x: 0, z: 0 },
                    { x: 5, z: 0 },
                ],
            },
        ]);
        expect(useRoadEditorStore.getState().roads[0].points[1]).toEqual(
            previewPoint,
        );
        expect(useRoadEditorStore.getState().draft).toBeNull();
    });

    it('keeps the straight tool active after committing a road', () => {
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });

        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(true);
    });

    it('starts a new draft on the third click instead of extending the road', () => {
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });
        roadEditor.placeRoadPoint({ x: 10, z: 0 });

        expect(useRoadEditorStore.getState().roads).toHaveLength(1);
        expect(useRoadEditorStore.getState().roads[0].points).toEqual([
            { x: 0, z: 0 },
            { x: 5, z: 0 },
        ]);
        expect(useRoadEditorStore.getState().draft?.points).toEqual([
            { x: 10, z: 0 },
        ]);
    });

    it('cancels only the unfinished straight draft on a short right click', () => {
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.updateRoadPreview({ x: 5, z: 0 });
        roadEditor.finishRoadWithoutPreviewSection();

        expect(useRoadEditorStore.getState().roads).toEqual([]);
        expect(useRoadEditorStore.getState().draft).toBeNull();
        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(true);
    });

    it('deactivates the straight tool on a short right click while idle', () => {
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.finishRoadWithoutPreviewSection();

        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(false);
    });

    it('does not create zero-length or duplicate roads', () => {
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 0.1, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });

        expect(useRoadEditorStore.getState().roads).toHaveLength(1);
        expect(useRoadEditorStore.getState().roads[0].points).toEqual([
            { x: 0, z: 0 },
            { x: 5, z: 0 },
        ]);
    });

    it('cancels a current draft without deactivating the selected tool', () => {
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.cancelRoad();

        expect(useRoadEditorStore.getState().draft).toBeNull();
        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(true);
    });

    it('preserves multi-point behavior for the non-straight editor path', () => {
        useRoadEditorStore.setState({ selectedRoadShape: 'curved' });
        const roadEditor = useRoadEditorStore.getState();

        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 5 });
        roadEditor.finishRoad();

        expect(useRoadEditorStore.getState().roads[0].points).toEqual([
            { x: 0, z: 0 },
            { x: 5, z: 0 },
            { x: 5, z: 5 },
        ]);
    });
});
