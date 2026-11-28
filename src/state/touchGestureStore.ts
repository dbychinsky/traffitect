import { create, type StoreApi, type UseBoundStore } from 'zustand';

export interface TouchGestureState {
    readonly isActive: boolean;
    setActive: (isActive: boolean) => void;
}

/**
 * Exposes touch gesture ownership to controls that must not change modes mid-gesture.
 */
export const useTouchGestureStore: UseBoundStore<StoreApi<TouchGestureState>> =
    create<TouchGestureState>()((set) => ({
        isActive: false,
        setActive: (isActive: boolean) => set({ isActive }),
    }));
