import { create } from 'zustand';

export type SceneStatus = 'loading' | 'ready';

interface ViewState {
    sceneStatus: SceneStatus;
    markSceneReady: () => void;
}

export const useViewStore = create<ViewState>()((set) => ({
    sceneStatus: 'loading',
    markSceneReady: () => set({ sceneStatus: 'ready' }),
}));
