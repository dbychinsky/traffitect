import { create, type StoreApi, type UseBoundStore } from 'zustand';
import type { RoadPoint } from '#/roads/model';

/**
 * Stores the current finger position for the non-interactive offset marker.
 */
export interface TouchPointerPresentationState {
    readonly screenPoint: TouchScreenPoint | null;
    readonly targetPoint: RoadPoint | null;
    clearScreenPoint: () => void;
    clearTargetPoint: () => void;
    setScreenPoint: (point: TouchScreenPoint) => void;
    setTargetPoint: (point: RoadPoint) => void;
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
    targetPoint: null,
    clearScreenPoint: () => set({ screenPoint: null }),
    clearTargetPoint: () => set({ targetPoint: null }),
    setScreenPoint: (screenPoint: TouchScreenPoint) => set({ screenPoint }),
    setTargetPoint: (targetPoint: RoadPoint) =>
        set({ targetPoint: Object.freeze({ ...targetPoint }) }),
}));
