import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type {
    CalculatedRoute,
    RoutingLanePosition,
} from '#/traffic/routing/model';
import { useVehicleDemoStore } from '#/state/vehicleDemoStore';
import {
    useVehicleRoutingStore,
    type VehicleRouteSlot,
} from '#/state/vehicleRoutingStore';
import { RouteControls } from '#/components/RouteControls/RouteControls';

const start = { distance: 2, laneId: 'road:forward:0' } as const;
const destination = { distance: 8, laneId: 'road:forward:0' } as const;
const route: CalculatedRoute = {
    costSeconds: 3,
    destination,
    distance: 6,
    start,
    steps: [{ id: 'road:forward:0', kind: 'lane' }],
};

describe('RouteControls', () => {
    beforeEach(() => {
        useVehicleDemoStore.setState({
            activeVehicleCount: 0,
            automaticTrafficEnabled: false,
            command: { id: 0, routeSlots: [], type: 'none' },
            leaderStopped: false,
            routeCounts: { a: 5, b: 5 },
            status: 'idle',
            trafficIntensity: 'normal',
            trafficMode: 'manual',
        });
        useVehicleRoutingStore.setState({
            activeSlot: 'a',
            selectionMode: 'none',
            slots: {
                a: createEmptySlot(),
                b: createEmptySlot(),
            },
        });
    });

    it('shows the selected route fleet slider with five vehicles by default', () => {
        render(<RouteControls />);

        expect(
            screen.getByRole('heading', { name: 'Vehicle routes' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('slider', { name: 'Route A vehicle count' }),
        ).toHaveValue('5');
        expect(
            screen.queryByRole('slider', { name: 'Route B vehicle count' }),
        ).not.toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Start both routes' }),
        ).toBeDisabled();
    });

    it('keeps Canvas selection state independent for Route A and Route B', () => {
        render(<RouteControls />);

        fireEvent.click(
            screen.getByRole('button', { name: 'Route A start selection' }),
        );
        expect(useVehicleRoutingStore.getState().activeSlot).toBe('a');
        expect(useVehicleRoutingStore.getState().selectionMode).toBe('start');

        act(() => useVehicleRoutingStore.getState().setStart(start));
        fireEvent.click(screen.getByRole('button', { name: 'Route B' }));
        fireEvent.click(
            screen.getByRole('button', { name: 'Route B start selection' }),
        );
        act(() => useVehicleRoutingStore.getState().setStart(destination));

        expect(useVehicleRoutingStore.getState().slots.a.start).toEqual(start);
        expect(useVehicleRoutingStore.getState().slots.b.start).toEqual(
            destination,
        );
    });

    it('changes only the selected route count in five-vehicle steps', () => {
        render(<RouteControls />);

        fireEvent.change(
            screen.getByRole('slider', { name: 'Route A vehicle count' }),
            { target: { value: '50' } },
        );

        expect(useVehicleDemoStore.getState().routeCounts).toEqual({
            a: 50,
            b: 5,
        });
    });

    it('disables a route launch when its slider is set to zero', () => {
        useVehicleRoutingStore.setState({
            slots: {
                a: createReadySlot(start, destination),
                b: createReadySlot(destination, start),
            },
        });
        render(<RouteControls />);

        fireEvent.change(
            screen.getByRole('slider', { name: 'Route A vehicle count' }),
            { target: { value: '0' } },
        );

        expect(
            screen.getByRole('button', { name: 'Start Route A' }),
        ).toBeDisabled();
        expect(
            screen.getByRole('button', { name: 'Start both routes' }),
        ).toBeEnabled();
    });

    it('enables the simultaneous action only when both routes are ready', () => {
        useVehicleRoutingStore.setState({
            slots: {
                a: createReadySlot(start, destination),
                b: createReadySlot(destination, start),
            },
        });
        render(<RouteControls />);

        expect(
            screen.getByRole('button', { name: 'Start both routes' }),
        ).toBeEnabled();
        fireEvent.click(
            screen.getByRole('button', { name: 'Start both routes' }),
        );

        expect(useVehicleDemoStore.getState().command).toMatchObject({
            routeSlots: ['a', 'b'],
            type: 'spawn',
        });
    });

    it('preserves individual route launch', () => {
        useVehicleRoutingStore.setState({
            slots: {
                a: createReadySlot(start, destination),
                b: createEmptySlot(),
            },
        });
        render(<RouteControls />);

        fireEvent.click(screen.getByRole('button', { name: 'Start Route A' }));

        expect(useVehicleDemoStore.getState().command).toMatchObject({
            routeSlots: ['a'],
            type: 'spawn',
        });
    });

    it('shows explicit invalid route feedback', () => {
        useVehicleRoutingStore.setState({
            slots: {
                a: {
                    ...createReadySlot(start, destination),
                    route: null,
                    status: 'unavailable',
                },
                b: createEmptySlot(),
            },
        });
        render(<RouteControls />);

        expect(screen.getByText('No legal route')).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Start Route A' }),
        ).toBeDisabled();
    });

    it('provides pause, resume and reset for the active simulation', () => {
        useVehicleRoutingStore.setState({
            slots: {
                a: createReadySlot(start, destination),
                b: createEmptySlot(),
            },
        });
        useVehicleDemoStore.setState({ status: 'running' });
        render(<RouteControls />);

        fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
        expect(useVehicleDemoStore.getState().command.type).toBe('pause');

        act(() => useVehicleDemoStore.setState({ status: 'paused' }));
        fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
        expect(useVehicleDemoStore.getState().command.type).toBe('resume');

        fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
        expect(useVehicleDemoStore.getState().command.type).toBe('reset');
    });

    it('starts and stops automatic traffic without replacing manual routes', () => {
        useVehicleRoutingStore.setState({
            slots: {
                a: createReadySlot(start, destination),
                b: createEmptySlot(),
            },
        });
        useVehicleDemoStore.setState({ activeVehicleCount: 3 });
        render(<RouteControls />);

        fireEvent.click(
            screen.getByRole('button', { name: 'Automatic traffic' }),
        );

        expect(screen.getByText('Active vehicles: 3 / 50')).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Start traffic' }),
        ).toBeEnabled();
        fireEvent.click(screen.getByRole('button', { name: 'Start traffic' }));
        expect(useVehicleDemoStore.getState().command.type).toBe(
            'start-automatic',
        );
        expect(useVehicleRoutingStore.getState().slots.a.route).toEqual(route);

        act(() =>
            useVehicleDemoStore.setState({ automaticTrafficEnabled: true }),
        );
        fireEvent.click(screen.getByRole('button', { name: 'Stop spawning' }));
        expect(useVehicleDemoStore.getState().command.type).toBe(
            'stop-automatic',
        );

        fireEvent.click(screen.getByRole('button', { name: 'Reset vehicles' }));
        expect(useVehicleDemoStore.getState().command.type).toBe('reset');
    });

    it('changes automatic intensity and exposes pause and resume controls', () => {
        useVehicleDemoStore.setState({
            automaticTrafficEnabled: true,
            status: 'running',
            trafficMode: 'automatic',
        });
        render(<RouteControls />);

        const intensity: HTMLElement = screen.getByRole('slider', {
            name: 'Traffic intensity',
        });

        expect(intensity).toHaveValue('1');
        expect(
            screen.getByText('Normal', { selector: 'output' }),
        ).toBeInTheDocument();
        expect(
            screen.getByText('Spawn interval: 2 seconds'),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Pause' }),
        ).toBeInTheDocument();

        fireEvent.change(intensity, { target: { value: '0' } });
        expect(useVehicleDemoStore.getState().trafficIntensity).toBe('low');
        expect(
            screen.getByText('Spawn interval: 5 seconds'),
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
        expect(useVehicleDemoStore.getState().command.type).toBe('pause');

        act(() => useVehicleDemoStore.setState({ status: 'paused' }));
        expect(
            screen.getByRole('button', { name: 'Resume' }),
        ).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
        expect(useVehicleDemoStore.getState().command.type).toBe('resume');

        fireEvent.click(screen.getByRole('button', { name: 'Reset vehicles' }));
        expect(useVehicleDemoStore.getState().trafficIntensity).toBe('low');
    });
});

function createEmptySlot(): VehicleRouteSlot {
    return {
        destination: null,
        route: null,
        start: null,
        status: 'idle',
    };
}

function createReadySlot(
    routeStart: RoutingLanePosition,
    routeDestination: RoutingLanePosition,
): VehicleRouteSlot {
    return {
        destination: routeDestination,
        route,
        start: routeStart,
        status: 'ready',
    };
}
