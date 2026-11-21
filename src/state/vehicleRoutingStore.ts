import { create, type UseBoundStore, type StoreApi } from 'zustand';
import type {
    CalculatedRoute,
    RoutingLanePosition,
} from '#/traffic/routing/model';

/**
 * Identifies the endpoint currently selected from the road scene.
 */
export type RouteSelectionMode = 'destination' | 'none' | 'start';

/**
 * Identifies one independently configured vehicle route.
 */
export type RouteSlotId = 'a' | 'b';

/**
 * Stores the selected points and calculated route for one route slot.
 */
export interface VehicleRouteSlot {
    readonly destination: RoutingLanePosition | null;
    readonly route: CalculatedRoute | null;
    readonly start: RoutingLanePosition | null;
    readonly status: VehicleRoutingStatus;
}

/**
 * Describes the lifecycle of one configured vehicle route.
 */
export type VehicleRoutingStatus =
    | 'idle'
    | 'invalid'
    | 'ready'
    | 'running'
    | 'selecting-destination'
    | 'selecting-start'
    | 'unavailable';

/**
 * Holds the route slots and the selection state of manual routes.
 */
export interface VehicleRoutingState {
    readonly activeSlot: RouteSlotId;
    readonly slots: Readonly<Record<RouteSlotId, VehicleRouteSlot>>;
    invalidateRoute: () => void;
    readonly selectionMode: RouteSelectionMode;
    clearRoute: () => void;
    setDestination: (destination: RoutingLanePosition) => void;
    setRoute: (route: CalculatedRoute | null) => void;
    setRouteForSlot: (slot: RouteSlotId, route: CalculatedRoute | null) => void;
    setActiveSlot: (slot: RouteSlotId) => void;
    setSelectionMode: (selectionMode: RouteSelectionMode) => void;
    setStart: (start: RoutingLanePosition) => void;
    setStatus: (status: VehicleRoutingStatus) => void;
    setStatusForSlot: (slot: RouteSlotId, status: VehicleRoutingStatus) => void;
}

/**
 * Holds selected route endpoints and route lifecycle state without frame data.
 */
export const useVehicleRoutingStore: UseBoundStore<
    StoreApi<VehicleRoutingState>
> = create<VehicleRoutingState>()((set) => ({
    activeSlot: 'a',
    slots: {
        a: createEmptyRouteSlot(),
        b: createEmptyRouteSlot(),
    },
    invalidateRoute: () =>
        set((state) => ({
            selectionMode: 'none',
            slots: invalidateRouteSlots(state.slots),
        })),
    selectionMode: 'none',
    clearRoute: () =>
        set((state) => ({
            selectionMode: 'none',
            slots: updateRouteSlot(state.slots, state.activeSlot, () =>
                createEmptyRouteSlot(),
            ),
        })),
    setDestination: (destination) =>
        set((state) => ({
            selectionMode: 'none',
            slots: updateRouteSlot(state.slots, state.activeSlot, (slot) => ({
                ...slot,
                destination,
                route: null,
                status: 'idle',
            })),
        })),
    setRoute: (route) =>
        set((state) => ({
            slots: updateRouteSlot(state.slots, state.activeSlot, (slot) => ({
                ...slot,
                route,
                status: route === null ? 'unavailable' : 'ready',
            })),
        })),
    setRouteForSlot: (slotId, route) =>
        set((state) => ({
            slots: updateRouteSlot(state.slots, slotId, (slot) => ({
                ...slot,
                route,
                status: route === null ? 'unavailable' : 'ready',
            })),
        })),
    setActiveSlot: (activeSlot) => set({ activeSlot, selectionMode: 'none' }),
    setSelectionMode: (selectionMode) =>
        set((state) => ({
            selectionMode,
            slots: updateRouteSlot(state.slots, state.activeSlot, (slot) => ({
                ...slot,
                status:
                    selectionMode === 'none'
                        ? 'idle'
                        : selectionMode === 'start'
                          ? 'selecting-start'
                          : 'selecting-destination',
            })),
        })),
    setStart: (start) =>
        set((state) => ({
            selectionMode: 'none',
            slots: updateRouteSlot(state.slots, state.activeSlot, (slot) => ({
                ...slot,
                route: null,
                start,
                status: 'idle',
            })),
        })),
    setStatus: (status) =>
        set((state) => ({
            slots: updateRouteSlot(state.slots, state.activeSlot, (slot) => ({
                ...slot,
                status,
            })),
        })),
    setStatusForSlot: (slotId, status) =>
        set((state) => ({
            slots: updateRouteSlot(state.slots, slotId, (slot) => ({
                ...slot,
                status,
            })),
        })),
}));

function createEmptyRouteSlot(): VehicleRouteSlot {
    return {
        destination: null,
        route: null,
        start: null,
        status: 'idle',
    };
}

function invalidateRouteSlots(
    slots: Readonly<Record<RouteSlotId, VehicleRouteSlot>>,
): Readonly<Record<RouteSlotId, VehicleRouteSlot>> {
    return {
        a: invalidateRouteSlot(slots.a),
        b: invalidateRouteSlot(slots.b),
    };
}

function invalidateRouteSlot(slot: VehicleRouteSlot): VehicleRouteSlot {
    return { ...slot, route: null, status: 'invalid' };
}

function updateRouteSlot(
    slots: Readonly<Record<RouteSlotId, VehicleRouteSlot>>,
    slotId: RouteSlotId,
    update: (slot: VehicleRouteSlot) => VehicleRouteSlot,
): Readonly<Record<RouteSlotId, VehicleRouteSlot>> {
    return { ...slots, [slotId]: update(slots[slotId]) };
}
