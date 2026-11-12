import { create } from 'zustand';

/** Identifies an explicit development vehicle control action. */
export type VehicleDemoCommand =
    | 'none'
    | 'pause'
    | 'reset'
    | 'resume'
    | 'resume-leader'
    | 'spawn'
    | 'stop-leader';

/** Selects the supported demo fleet size. */
export type VehicleFleetSize = 5 | 10;

/** Describes the user-visible lifecycle state of the demo vehicle fleet. */
export type VehicleDemoStatus =
    | 'completed'
    | 'idle'
    | 'paused'
    | 'running'
    | 'spawn-blocked'
    | 'unavailable';

interface VehicleDemoCommandRequest {
    readonly id: number;
    readonly type: VehicleDemoCommand;
}

interface VehicleDemoState {
    readonly command: VehicleDemoCommandRequest;
    readonly fleetSize: VehicleFleetSize;
    readonly leaderStopped: boolean;
    readonly status: VehicleDemoStatus;
    requestCommand: (command: Exclude<VehicleDemoCommand, 'none'>) => void;
    setLeaderStopped: (leaderStopped: boolean) => void;
    setFleetSize: (fleetSize: VehicleFleetSize) => void;
    setStatus: (status: VehicleDemoStatus) => void;
}

/** Holds fleet control commands without storing per-frame vehicle state. */
export const useVehicleDemoStore = create<VehicleDemoState>()((set) => ({
    command: { id: 0, type: 'none' },
    fleetSize: 5,
    leaderStopped: false,
    status: 'idle',
    requestCommand: (type) =>
        set((state) => ({ command: { id: state.command.id + 1, type } })),
    setLeaderStopped: (leaderStopped) => set({ leaderStopped }),
    setFleetSize: (fleetSize) => set({ fleetSize }),
    setStatus: (status) => set({ status }),
}));
