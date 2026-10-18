import { beforeEach, describe, expect, it } from 'vitest';
import { useRoadEditorStore } from './roadEditorStore';

describe('useRoadEditorStore', () => {
    beforeEach(() => {
        useRoadEditorStore.getState().reset();
        useRoadEditorStore.getState().selectTool('road');
    });

    it('keeps pointer preview out of the published geometry', () => {
        useRoadEditorStore.getState().beginConstruction({ x: 0, z: 0 });
        useRoadEditorStore.getState().updatePreview({ x: 10, z: 0 });

        const state = useRoadEditorStore.getState();
        expect(state.network.segments).toEqual({});
        expect(state.compiledGeometry).toBeUndefined();
        expect(state.previewEnd).toEqual({ x: 10, z: 0 });
    });

    it('publishes successive roads and returns to ready-to-start state', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        editor.beginConstruction({ x: 10, z: 0 });
        editor.commitConstruction({ x: 10, z: 10 });

        const state = useRoadEditorStore.getState();
        expect(Object.keys(state.network.segments)).toHaveLength(2);
        expect(state.compiledGeometry).toBeDefined();
        expect(state.constructionStart).toBeUndefined();
        expect(state.previewEnd).toBeUndefined();
    });

    it('cancels preview without deleting accepted roads', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        editor.beginConstruction({ x: 5, z: 0 });
        editor.updatePreview({ x: 5, z: 8 });
        editor.cancelConstruction();

        const state = useRoadEditorStore.getState();
        expect(Object.keys(state.network.segments)).toHaveLength(1);
        expect(state.compiledGeometry).toBeDefined();
        expect(state.constructionStart).toBeUndefined();
    });

    it('keeps rejected candidate diagnostics after pointer movement', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 0, z: 0 });
        editor.updatePreview({ x: 4, z: 0 });

        const state = useRoadEditorStore.getState();
        expect(state.lastAttempt?.status).toBe('rejected');
        expect(state.lastAttempt?.diagnostics[0]?.code).toBe(
            'ZERO_LENGTH_SEGMENT',
        );
        expect(state.previewEnd).toEqual({ x: 4, z: 0 });
        expect(state.network.segments).toEqual({});
        expect(state.lastRejectedCandidate).toBeDefined();
    });

    it('rejects duplicate construction atomically after an accepted road', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        const acceptedNetwork = useRoadEditorStore.getState().network;
        const acceptedGeometry = useRoadEditorStore.getState().compiledGeometry;

        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });

        const state = useRoadEditorStore.getState();
        expect(state.network).toBe(acceptedNetwork);
        expect(state.compiledGeometry).toBe(acceptedGeometry);
        expect(state.lastAttempt?.diagnostics[0]?.code).toBe(
            'DUPLICATE_SEGMENT',
        );
    });
});
