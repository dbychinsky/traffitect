import { create, type StoreApi, type UseBoundStore } from 'zustand';
import type { RoadPoint } from '#/roads/model';
import { useTouchPointerPresentationStore } from '#/state/touchPointerPresentationStore';

/**
 * Selects the active depot operation.
 */
export type DepotToolMode = 'place' | 'remove' | 'work-zone';

/** Rotation applied by one press of a rotation control. */
export const DEPOT_ROTATION_STEP_RADIANS: number = Math.PI / 12;
const ROTATION_STEPS_PER_TURN: number = 24;

/**
 * Holds the transient state of the depot tool. Placed depots belong to the
 * map in the editor store.
 */
export interface DepotToolState {
    readonly mode: DepotToolMode | null;
    /** Rotation relative to the direction of the nearest road. */
    readonly rotationSteps: number;
    /** Depot that the player chose for the next work zone. */
    readonly selectedDepotId: string | null;
    readonly targetPoint: RoadPoint | null;
    activate: (mode: DepotToolMode) => void;
    deactivate: () => void;
    resetRotation: () => void;
    rotate: (steps: number) => void;
    selectDepot: (depotId: string) => void;
    setTargetPoint: (point: RoadPoint | null) => void;
}

/**
 * Exposes the depot tool to the input, the scene, and the HUD.
 */
export const useDepotToolStore: UseBoundStore<StoreApi<DepotToolState>> =
    create<DepotToolState>()((set) => ({
        mode: null,
        rotationSteps: 0,
        selectedDepotId: null,
        targetPoint: null,
        activate: (mode) =>
            set({
                mode,
                rotationSteps: 0,
                // The touch crosshair does not move when a tool is selected.
                targetPoint:
                    useTouchPointerPresentationStore.getState().targetPoint,
            }),
        deactivate: () => set({ mode: null, targetPoint: null }),
        resetRotation: () => set({ rotationSteps: 0 }),
        rotate: (steps) =>
            set((state) => ({
                rotationSteps:
                    (state.rotationSteps + steps) % ROTATION_STEPS_PER_TURN,
            })),
        selectDepot: (selectedDepotId) => set({ selectedDepotId }),
        setTargetPoint: (targetPoint) => set({ targetPoint }),
    }));
