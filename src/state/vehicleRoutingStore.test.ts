import { beforeEach, describe, expect, it } from 'vitest';
import type {
    CalculatedRoute,
    RoutingLanePosition,
} from '#/traffic/routing/model';
import {
    useVehicleRoutingStore,
    type VehicleRoutingState,
} from '#/state/vehicleRoutingStore';

const start = { distance: 1, laneId: 'road:forward:0' } as const;
const destination = { distance: 8, laneId: 'road:forward:0' } as const;

describe('useVehicleRoutingStore', () => {
    beforeEach(() => {
        useVehicleRoutingStore.setState({
            activeSlot: 'a',
            selectionMode: 'none',
            slots: {
                a: createEmptySlot(),
                b: createEmptySlot(),
            },
        });
    });

    it('keeps endpoint selection independent between route slots', () => {
        const store: VehicleRoutingState = useVehicleRoutingStore.getState();

        store.setStart(start);
        store.setActiveSlot('b');
        store.setDestination(destination);

        expect(useVehicleRoutingStore.getState().slots).toMatchObject({
            a: { start, destination: null },
            b: { start: null, destination },
        });
    });

    it('recalculates one route without changing the other route', () => {
        const store: VehicleRoutingState = useVehicleRoutingStore.getState();
        const routeA: CalculatedRoute = createRoute(start, destination);
        const routeB: CalculatedRoute = createRoute(destination, start);

        store.setStart(start);
        store.setDestination(destination);
        store.setRoute(routeA);
        store.setActiveSlot('b');
        store.setStart(destination);
        store.setDestination(start);
        store.setRoute(routeB);
        store.setActiveSlot('a');
        store.setStart({ distance: 2, laneId: 'road:forward:0' });

        expect(useVehicleRoutingStore.getState().slots.a.route).toBeNull();
        expect(useVehicleRoutingStore.getState().slots.b.route).toBe(routeB);
        expect(useVehicleRoutingStore.getState().slots.b.start).toEqual(
            destination,
        );
    });

    it('invalidates both routes while retaining their selected endpoints', () => {
        const store: VehicleRoutingState = useVehicleRoutingStore.getState();

        store.setStart(start);
        store.setDestination(destination);
        store.setRoute(createRoute(start, destination));
        store.setActiveSlot('b');
        store.setStart(destination);
        store.setDestination(start);
        store.setRoute(createRoute(destination, start));
        store.invalidateRoute();

        expect(useVehicleRoutingStore.getState().slots).toMatchObject({
            a: { destination, route: null, start, status: 'invalid' },
            b: {
                destination: start,
                route: null,
                start: destination,
                status: 'invalid',
            },
        });
    });
});

function createEmptySlot(): {
    readonly destination: null;
    readonly route: null;
    readonly start: null;
    readonly status: 'idle';
} {
    return { destination: null, route: null, start: null, status: 'idle' };
}

function createRoute(
    routeStart: RoutingLanePosition,
    routeDestination: RoutingLanePosition,
): CalculatedRoute {
    return {
        costSeconds: 1,
        destination: routeDestination,
        distance: Math.abs(routeDestination.distance - routeStart.distance),
        start: routeStart,
        steps: [{ id: 'road:forward:0', kind: 'lane' as const }],
    };
}
