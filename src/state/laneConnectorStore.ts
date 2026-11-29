import { create } from 'zustand';

interface LaneConnectorState {
    readonly isActive: boolean;
    readonly nodeId: string | null;
    activate: () => void;
    deactivate: () => void;
    selectNode: (nodeId: string | null) => void;
}

/**
 * Holds the temporary junction selection for the lane connector.
 */
export const useLaneConnectorStore = create<LaneConnectorState>()((set) => ({
    isActive: false,
    nodeId: null,
    activate: () => set({ isActive: true, nodeId: null }),
    deactivate: () => set({ isActive: false, nodeId: null }),
    selectNode: (nodeId) => set({ nodeId }),
}));
