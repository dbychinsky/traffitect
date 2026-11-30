import { create } from 'zustand';

interface ApproachPriorityState {
    readonly isActive: boolean;
    readonly nodeId: string | null;
    readonly segmentId: string | null;
    activate: () => void;
    deactivate: () => void;
    selectNode: (nodeId: string | null) => void;
    selectApproach: (segmentId: string | null) => void;
}

/**
 * Holds transient junction and approach selection for the priority editor.
 */
export const useApproachPriorityStore = create<ApproachPriorityState>()(
    (set) => ({
        isActive: false,
        nodeId: null,
        segmentId: null,
        activate: () => set({ isActive: true, nodeId: null, segmentId: null }),
        deactivate: () =>
            set({ isActive: false, nodeId: null, segmentId: null }),
        selectNode: (nodeId) => set({ nodeId, segmentId: null }),
        selectApproach: (segmentId) => set({ segmentId }),
    }),
);
