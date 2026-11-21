import { beforeEach, describe, expect, it } from 'vitest';
import { useViewStore } from '#/state/viewStore';

describe('useViewStore', () => {
    beforeEach(() => {
        useViewStore.setState({ sceneStatus: 'loading' });
    });

    it('marks the scene as ready', () => {
        useViewStore.getState().markSceneReady();

        expect(useViewStore.getState().sceneStatus).toBe('ready');
    });
});
