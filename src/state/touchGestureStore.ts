import { create, type StoreApi, type UseBoundStore } from 'zustand';
import type { TouchGestureOwner } from '#/scene/input/touchGestureOwnership';

export interface TouchGestureState {
    readonly isActive: boolean;
    readonly isEditorClickSuppressed: boolean;
    readonly owner: TouchGestureOwner;
    setOwner: (owner: TouchGestureOwner) => void;
    markEditorClickSuppressed: () => void;
    consumeEditorClickSuppression: () => boolean;
    clearEditorClickSuppression: () => void;
}

/**
 * Exposes touch gesture ownership to controls that must not change modes mid-gesture.
 */
export const useTouchGestureStore: UseBoundStore<StoreApi<TouchGestureState>> =
    create<TouchGestureState>()((set, get) => ({
        isActive: false,
        owner: 'idle',
        setOwner: (owner: TouchGestureOwner) =>
            set({ isActive: owner !== 'idle', owner }),
        markEditorClickSuppressed: () => set({ isEditorClickSuppressed: true }),
        consumeEditorClickSuppression: () => {
            const isEditorClickSuppressed: boolean =
                get().isEditorClickSuppressed;
            set({ isEditorClickSuppressed: false });
            return isEditorClickSuppressed;
        },
        clearEditorClickSuppression: () =>
            set({ isEditorClickSuppressed: false }),
        isEditorClickSuppressed: false,
    }));
