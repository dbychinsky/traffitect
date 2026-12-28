import { create, type StoreApi, type UseBoundStore } from 'zustand';
import type { RoadPoint } from '#/roads/model';
import type { RoadsideTripStatus } from '#/traffic/vehicles/roadsideAccess';
import type { ServiceDispatchResult } from '#/roadService/serviceDispatch';

/**
 * Describes one order for the service car. The number makes repeated orders
 * distinct.
 */
export type ServiceDispatchCommand =
    | { readonly id: number; readonly type: 'none' | 'return' }
    | {
          readonly id: number;
          readonly point: RoadPoint;
          readonly type: 'send';
      };

/**
 * Connects the dispatch controls with the vehicle system.
 *
 * It contains only changes of the trip state, not the movement of the car.
 */
export interface ServiceDispatchState {
    readonly command: ServiceDispatchCommand;
    /** Why the last order was rejected, or null. */
    readonly rejection: Exclude<ServiceDispatchResult, 'accepted'> | null;
    /** State of the trip, or null while every vehicle is parked. */
    readonly status: RoadsideTripStatus | null;
    /** Vehicle that is away from its parking space. */
    readonly vehicleId: string | null;
    requestReturn: () => void;
    requestSend: (point: RoadPoint) => void;
    setResult: (result: ServiceDispatchResult) => void;
    setTrip: (
        vehicleId: string | null,
        status: RoadsideTripStatus | null,
    ) => void;
}

/**
 * Holds the orders and the visible state of the service car.
 */
export const useServiceDispatchStore: UseBoundStore<
    StoreApi<ServiceDispatchState>
> = create<ServiceDispatchState>()((set) => ({
    command: { id: 0, type: 'none' },
    rejection: null,
    status: null,
    vehicleId: null,
    requestReturn: () =>
        set(({ command }) => ({
            command: { id: command.id + 1, type: 'return' },
        })),
    requestSend: (point) =>
        set(({ command }) => ({
            command: { id: command.id + 1, point, type: 'send' },
        })),
    setResult: (result) =>
        set({ rejection: result === 'accepted' ? null : result }),
    setTrip: (vehicleId, status) =>
        set((state) =>
            state.vehicleId === vehicleId && state.status === status
                ? state
                : { status, vehicleId },
        ),
}));
