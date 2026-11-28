import { create, type StoreApi, type UseBoundStore } from 'zustand';
import type {
    ConstructionInputMode,
    ConstructionInputState,
} from '#/scene/input/constructionInputMode';

/**
 * Holds the temporary development-only touch construction mode.
 */
export const useConstructionInputStore: UseBoundStore<
    StoreApi<ConstructionInputState>
> = create<ConstructionInputState>()((set) => ({
    mode: 'offset-pointer',
    offsetDistance: 72,
    selectMode: (mode: ConstructionInputMode) => set({ mode }),
    setOffsetDistance: (offsetDistance: number) => set({ offsetDistance }),
}));
