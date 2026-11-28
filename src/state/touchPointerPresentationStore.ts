import { create, type StoreApi, type UseBoundStore } from 'zustand';

/**
 * Stores the current finger position for the non-interactive offset marker.
 */
export interface TouchPointerPresentationState {
    readonly screenPoint: TouchScreenPoint | null;
    clearScreenPoint: () => void;
    setScreenPoint: (point: TouchScreenPoint) => void;
}

/**
 * Describes a viewport-relative CSS pixel coordinate.
 */
export interface TouchScreenPoint {
    readonly x: number;
    readonly y: number;
}

/**
 * Keeps touch presentation separate from construction semantics.
 */
export const useTouchPointerPresentationStore: UseBoundStore<
    StoreApi<TouchPointerPresentationState>
> = create<TouchPointerPresentationState>()((set) => ({
    screenPoint: null,
    clearScreenPoint: () => set({ screenPoint: null }),
    setScreenPoint: (screenPoint: TouchScreenPoint) => set({ screenPoint }),
}));
