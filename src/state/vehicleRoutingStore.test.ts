import { beforeEach, describe, expect, it } from 'vitest';
import { useVehicleRoutingStore } from './vehicleRoutingStore';

describe('useVehicleRoutingStore', () => {
    beforeEach(() => {
        useVehicleRoutingStore.setState({
            destination: null,
            route: null,
            selectionMode: 'none',
            start: null,
            status: 'idle',
        });
    });

    it('invalidates the active route while retaining endpoints for recalculation', () => {
        const store = useVehicleRoutingStore.getState();
        const start = { distance: 1, laneId: 'road:forward:0' };
        const destination = { distance: 8, laneId: 'road:forward:0' };

        store.setStart(start);
        store.setDestination(destination);
        store.setRoute({
            destination,
            distance: 7,
            start,
            steps: [{ id: 'road:forward:0', kind: 'lane' }],
        });
        store.invalidateRoute();

        expect(useVehicleRoutingStore.getState()).toMatchObject({
            destination,
            route: null,
            selectionMode: 'none',
            start,
            status: 'invalid',
        });
    });
});
