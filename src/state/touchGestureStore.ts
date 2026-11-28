import { create, type StoreApi, type UseBoundStore } from 'zustand';
import type { TouchGestureOwner } from '#/scene/input/touchGestureOwnership';

export interface TouchGestureState {
    readonly isActive: boolean;
    readonly owner: TouchGestureOwner;
    setOwner: (owner: TouchGestureOwner) => void;
}

/**
 * Exposes touch gesture ownership to controls that must not change modes mid-gesture.
 */
export const useTouchGestureStore: UseBoundStore<StoreApi<TouchGestureState>> =
    create<TouchGestureState>()((set) => ({
        isActive: false,
        owner: 'idle',
        setOwner: (owner: TouchGestureOwner) =>
            set({ isActive: owner !== 'idle', owner }),
    }));
