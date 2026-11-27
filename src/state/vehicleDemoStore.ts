import { create, type UseBoundStore, type StoreApi } from 'zustand';
import type { RouteSlotId } from '#/state/vehicleRoutingStore';

/**
 * Identifies an explicit development vehicle control action.
 */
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

/**
 * Identifies the compact route panel view.
 */
export type VehicleTrafficMode = 'automatic' | 'manual';

/**
 * Selects the simulation-time interval used by automatic traffic generation.
 */
export type TrafficIntensity = 'high' | 'low' | 'normal';

/**
 * Defines the automatic spawn interval for each traffic intensity preference.
 */
export const TRAFFIC_INTENSITY_INTERVAL_SECONDS: Readonly<
    Record<TrafficIntensity, number>
> = Object.freeze({
    high: 1,
    low: 5,
    normal: 2,
});

/**
 * Selects the default automatic traffic intensity.
 */
export const DEFAULT_TRAFFIC_INTENSITY: TrafficIntensity = 'normal';

/**
 * Defines the allowed fleet size for one manually configured route.
 */
export type VehicleRouteCount =
    0 | 5 | 10 | 15 | 20 | 25 | 30 | 35 | 40 | 45 | 50;

/**
 * Describes the user-visible lifecycle state of the demo vehicle fleet.
 */
export type VehicleDemoStatus =
    | 'completed'
    | 'idle'
    | 'paused'
    | 'running'
    | 'spawn-blocked'
    | 'unavailable';

/**
 * Describes one command to the vehicle system, with an ID that makes repeated
 * commands distinct.
 */
export interface VehicleDemoCommandRequest {
    readonly id: number;
    readonly routeSlots: readonly RouteSlotId[];
    readonly type: VehicleDemoCommand;
}

/**
 * Holds the status, the traffic settings, and the commands of the vehicle demo.
 */
export interface VehicleDemoState {
    readonly activeVehicleCount: number;
    readonly automaticTrafficEnabled: boolean;
    readonly command: VehicleDemoCommandRequest;
    readonly leaderStopped: boolean;
    readonly routeCounts: Readonly<Record<RouteSlotId, VehicleRouteCount>>;
    readonly status: VehicleDemoStatus;
    readonly trafficIntensity: TrafficIntensity;
    readonly trafficMode: VehicleTrafficMode;
    requestSpawn: (routeSlots: readonly RouteSlotId[]) => void;
    requestCommand: (command: Exclude<VehicleDemoCommand, 'none'>) => void;
    setActiveVehicleCount: (activeVehicleCount: number) => void;
    setAutomaticTrafficEnabled: (automaticTrafficEnabled: boolean) => void;
    setLeaderStopped: (leaderStopped: boolean) => void;
    setRouteCount: (slot: RouteSlotId, count: VehicleRouteCount) => void;
    setStatus: (status: VehicleDemoStatus) => void;
    setTrafficIntensity: (trafficIntensity: TrafficIntensity) => void;
    setTrafficMode: (trafficMode: VehicleTrafficMode) => void;
}

/**
 * Holds fleet control commands without storing per-frame vehicle state.
 */
export const useVehicleDemoStore: UseBoundStore<StoreApi<VehicleDemoState>> =
    create<VehicleDemoState>()((set) => ({
        activeVehicleCount: 0,
        automaticTrafficEnabled: false,
        command: { id: 0, routeSlots: [], type: 'none' },
        leaderStopped: false,
        routeCounts: { a: 5, b: 5 },
        status: 'idle',
        trafficIntensity: DEFAULT_TRAFFIC_INTENSITY,
        trafficMode: 'automatic',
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
        setActiveVehicleCount: (activeVehicleCount) =>
            set({ activeVehicleCount }),
        setAutomaticTrafficEnabled: (automaticTrafficEnabled) =>
            set({ automaticTrafficEnabled }),
        setLeaderStopped: (leaderStopped) => set({ leaderStopped }),
        setRouteCount: (slot, count) =>
            set((state) => ({
                routeCounts: { ...state.routeCounts, [slot]: count },
            })),
        setStatus: (status) => set({ status }),
        setTrafficIntensity: (trafficIntensity) => set({ trafficIntensity }),
        setTrafficMode: (trafficMode) => set({ trafficMode }),
    }));
