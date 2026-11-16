import { create } from 'zustand';
import type { RouteSlotId } from './vehicleRoutingStore';

/** Identifies an explicit development vehicle control action. */
export type VehicleDemoCommand =
    | 'none'
    | 'pause'
    | 'reset'
    | 'resume'
    | 'resume-leader'
    | 'spawn'
    | 'start-automatic'
    | 'stop-automatic'
    | 'stop-leader';

/** Identifies the compact route panel view. */
export type VehicleTrafficMode = 'automatic' | 'manual';

/** Selects the number of vehicles requested for one route slot. */
export type VehicleRouteCount = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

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
    readonly routeSlots: readonly RouteSlotId[];
    readonly type: VehicleDemoCommand;
}

interface VehicleDemoState {
    readonly activeVehicleCount: number;
    readonly automaticTrafficEnabled: boolean;
    readonly command: VehicleDemoCommandRequest;
    readonly leaderStopped: boolean;
    readonly routeCounts: Readonly<Record<RouteSlotId, VehicleRouteCount>>;
    readonly status: VehicleDemoStatus;
    readonly trafficMode: VehicleTrafficMode;
    requestSpawn: (routeSlots: readonly RouteSlotId[]) => void;
    requestCommand: (command: Exclude<VehicleDemoCommand, 'none'>) => void;
    setActiveVehicleCount: (activeVehicleCount: number) => void;
    setAutomaticTrafficEnabled: (automaticTrafficEnabled: boolean) => void;
    setLeaderStopped: (leaderStopped: boolean) => void;
    setRouteCount: (slot: RouteSlotId, count: VehicleRouteCount) => void;
    setStatus: (status: VehicleDemoStatus) => void;
    setTrafficMode: (trafficMode: VehicleTrafficMode) => void;
}

/** Holds fleet control commands without storing per-frame vehicle state. */
export const useVehicleDemoStore = create<VehicleDemoState>()((set) => ({
    activeVehicleCount: 0,
    automaticTrafficEnabled: false,
    command: { id: 0, routeSlots: [], type: 'none' },
    leaderStopped: false,
    routeCounts: { a: 1, b: 1 },
    status: 'idle',
    trafficMode: 'manual',
    requestSpawn: (routeSlots) =>
        set((state) => ({
            command: {
                id: state.command.id + 1,
                routeSlots: Object.freeze([...routeSlots]),
                type: 'spawn',
            },
        })),
    requestCommand: (type) =>
        set((state) => ({
            command: { id: state.command.id + 1, routeSlots: [], type },
        })),
    setActiveVehicleCount: (activeVehicleCount) => set({ activeVehicleCount }),
    setAutomaticTrafficEnabled: (automaticTrafficEnabled) =>
        set({ automaticTrafficEnabled }),
    setLeaderStopped: (leaderStopped) => set({ leaderStopped }),
    setRouteCount: (slot, count) =>
        set((state) => ({
            routeCounts: { ...state.routeCounts, [slot]: count },
        })),
    setStatus: (status) => set({ status }),
    setTrafficMode: (trafficMode) => set({ trafficMode }),
}));
