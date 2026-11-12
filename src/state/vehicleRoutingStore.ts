import { create } from 'zustand';
import type {
    CalculatedRoute,
    RoutingLanePosition,
} from '#/traffic/routing/model';

/** Identifies the endpoint currently selected from the road scene. */
export type RouteSelectionMode = 'destination' | 'none' | 'start';

/** Describes the current UI state of the single vehicle route. */
export type VehicleRoutingStatus =
    | 'idle'
    | 'invalid'
    | 'ready'
    | 'running'
    | 'selecting-destination'
    | 'selecting-start'
    | 'unavailable';

interface VehicleRoutingState {
    readonly destination: RoutingLanePosition | null;
    invalidateRoute: () => void;
    readonly route: CalculatedRoute | null;
    readonly selectionMode: RouteSelectionMode;
    readonly start: RoutingLanePosition | null;
    readonly status: VehicleRoutingStatus;
    clearRoute: () => void;
    setDestination: (destination: RoutingLanePosition) => void;
    setRoute: (route: CalculatedRoute | null) => void;
    setSelectionMode: (selectionMode: RouteSelectionMode) => void;
    setStart: (start: RoutingLanePosition) => void;
    setStatus: (status: VehicleRoutingStatus) => void;
}

/** Holds selected route endpoints and route lifecycle state without frame data. */
export const useVehicleRoutingStore = create<VehicleRoutingState>()((set) => ({
    destination: null,
    invalidateRoute: () =>
        set({ route: null, selectionMode: 'none', status: 'invalid' }),
    route: null,
    selectionMode: 'none',
    start: null,
    status: 'idle',
    clearRoute: () =>
        set({
            destination: null,
            route: null,
            selectionMode: 'none',
            start: null,
            status: 'idle',
        }),
    setDestination: (destination) =>
        set({
            destination,
            route: null,
            selectionMode: 'none',
            status: 'idle',
        }),
    setRoute: (route) =>
        set({ route, status: route === null ? 'unavailable' : 'ready' }),
    setSelectionMode: (selectionMode) =>
        set({
            selectionMode,
            status:
                selectionMode === 'none'
                    ? 'idle'
                    : selectionMode === 'start'
                      ? 'selecting-start'
                      : 'selecting-destination',
        }),
    setStart: (start) =>
        set({
            route: null,
            selectionMode: 'none',
            start,
            status: 'idle',
        }),
    setStatus: (status) => set({ status }),
}));
