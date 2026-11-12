import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { CalculatedRoute } from '#/traffic/routing/model';
import { useVehicleDemoStore } from '#/state/vehicleDemoStore';
import { useVehicleRoutingStore } from '#/state/vehicleRoutingStore';
import { RouteControls } from './RouteControls';

const start = { distance: 2, laneId: 'road:forward:0' } as const;
const destination = { distance: 8, laneId: 'road:forward:0' } as const;
const route: CalculatedRoute = {
    destination,
    distance: 6,
    start,
    steps: [{ id: 'road:forward:0', kind: 'lane' }],
};

describe('RouteControls', () => {
    beforeEach(() => {
        useVehicleDemoStore.setState({
            command: { id: 0, type: 'none' },
            fleetSize: 5,
            leaderStopped: false,
            status: 'idle',
        });
        useVehicleRoutingStore.setState({
            destination: null,
            route: null,
            selectionMode: 'none',
            start: null,
            status: 'idle',
        });
    });

    it('shows one compact panel with start as the initial step', () => {
        render(<RouteControls />);

        expect(
            screen.getByRole('heading', { name: 'Vehicle route' }),
        ).toBeInTheDocument();
        expect(screen.getByRole('status')).toHaveTextContent(
            'Select start point',
        );
        expect(
            screen.getByRole('button', { name: 'Start vehicles' }),
        ).toBeDisabled();
        expect(
            screen.queryByRole('button', { name: 'Calculate route' }),
        ).toBeNull();
        expect(
            screen.queryByRole('button', { name: 'Start route' }),
        ).toBeNull();
    });

    it('activates start and destination selection and reflects selected points', () => {
        render(<RouteControls />);

        fireEvent.click(screen.getByRole('button', { name: 'Select start' }));
        expect(useVehicleRoutingStore.getState().selectionMode).toBe('start');
        expect(screen.getByRole('status')).toHaveTextContent(
            'Select start point',
        );

        act(() => useVehicleRoutingStore.getState().setStart(start));
        fireEvent.click(
            screen.getByRole('button', { name: 'Select destination' }),
        );
        expect(useVehicleRoutingStore.getState().selectionMode).toBe(
            'destination',
        );

        act(() =>
            useVehicleRoutingStore.getState().setDestination(destination),
        );
        expect(
            screen.getByRole('button', { name: 'Change start' }),
        ).toHaveTextContent('Selected');
        expect(
            screen.getByRole('button', { name: 'Change destination' }),
        ).toHaveTextContent('Selected');
    });

    it('selects a supported fleet size before spawning', () => {
        render(<RouteControls />);

        fireEvent.click(screen.getByRole('button', { name: 'Ten vehicles' }));

        expect(useVehicleDemoStore.getState().fleetSize).toBe(10);
        expect(
            screen.getByRole('button', { name: 'Ten vehicles' }),
        ).toHaveAttribute('aria-pressed', 'true');
    });

    it('enables start only after an automatic legal route is available', () => {
        useVehicleRoutingStore.setState({
            destination,
            route,
            selectionMode: 'none',
            start,
            status: 'ready',
        });
        render(<RouteControls />);

        expect(screen.getByRole('status')).toHaveTextContent('Route ready');
        expect(
            screen.getByRole('button', { name: 'Start vehicles' }),
        ).toBeEnabled();
        fireEvent.click(screen.getByRole('button', { name: 'Start vehicles' }));

        expect(useVehicleDemoStore.getState().command.type).toBe('spawn');
    });

    it('shows no legal route only after both points are selected', () => {
        useVehicleRoutingStore.setState({
            destination,
            route: null,
            selectionMode: 'none',
            start,
            status: 'unavailable',
        });
        render(<RouteControls />);

        expect(screen.getByRole('status')).toHaveTextContent('No legal route');
    });

    it('provides pause, resume and reset for the active vehicle', () => {
        useVehicleRoutingStore.setState({
            destination,
            route,
            selectionMode: 'none',
            start,
            status: 'ready',
        });
        useVehicleDemoStore.setState({
            command: { id: 0, type: 'none' },
            status: 'running',
        });
        render(<RouteControls />);

        fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
        expect(useVehicleDemoStore.getState().command.type).toBe('pause');

        act(() => useVehicleDemoStore.setState({ status: 'paused' }));
        fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
        expect(useVehicleDemoStore.getState().command.type).toBe('resume');

        fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
        expect(useVehicleDemoStore.getState().command.type).toBe('reset');
    });

    it('provides development-only leader stop and resume commands', () => {
        useVehicleRoutingStore.setState({
            destination,
            route,
            selectionMode: 'none',
            start,
            status: 'ready',
        });
        useVehicleDemoStore.setState({
            command: { id: 0, type: 'none' },
            leaderStopped: false,
            status: 'running',
        });
        render(<RouteControls />);

        if (!import.meta.env.DEV) {
            expect(
                screen.queryByRole('button', { name: 'Stop leader' }),
            ).toBeNull();
            return;
        }

        fireEvent.click(screen.getByRole('button', { name: 'Stop leader' }));
        expect(useVehicleDemoStore.getState().command.type).toBe('stop-leader');

        act(() => useVehicleDemoStore.setState({ leaderStopped: true }));
        fireEvent.click(screen.getByRole('button', { name: 'Start leader' }));
        expect(useVehicleDemoStore.getState().command.type).toBe(
            'resume-leader',
        );
    });
});
