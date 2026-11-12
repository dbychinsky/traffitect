import { create } from 'zustand';

/** Identifies an explicit development vehicle control action. */
export type VehicleDemoCommand =
    'none' | 'pause' | 'reset' | 'resume' | 'spawn';

/** Describes the user-visible lifecycle state of the demo vehicle. */
export type VehicleDemoStatus =
    'completed' | 'idle' | 'paused' | 'running' | 'unavailable';

interface VehicleDemoCommandRequest {
    readonly id: number;
    readonly type: VehicleDemoCommand;
}

interface VehicleDemoState {
    readonly command: VehicleDemoCommandRequest;
    readonly status: VehicleDemoStatus;
    requestCommand: (command: Exclude<VehicleDemoCommand, 'none'>) => void;
    setStatus: (status: VehicleDemoStatus) => void;
}

/** Holds development control commands without storing per-frame vehicle state. */
export const useVehicleDemoStore = create<VehicleDemoState>()((set) => ({
    command: { id: 0, type: 'none' },
    status: 'idle',
    requestCommand: (type) =>
        set((state) => ({ command: { id: state.command.id + 1, type } })),
    setStatus: (status) => set({ status }),
}));
