import { create } from 'zustand';
import type { TrafficSignalPhase } from '#/traffic/signals/trafficSignalProgram';

/** Describes the draft phase currently displayed on the map. */
export interface TrafficSignalPreview {
    readonly nodeId: string;
    readonly phase: TrafficSignalPhase;
}

interface TrafficSignalPreviewState {
    readonly preview: TrafficSignalPreview | null;
    setPreview: (preview: TrafficSignalPreview | null) => void;
}

/** Shares presentation-only draft state with the scene. */
export const useTrafficSignalPreviewStore = create<TrafficSignalPreviewState>()(
    (set) => ({
        preview: null,
        setPreview: (preview) => set({ preview }),
    }),
);
