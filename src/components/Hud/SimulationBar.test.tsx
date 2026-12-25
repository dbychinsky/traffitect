import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { SimulationBar } from '#/components/Hud/SimulationBar';
import { useHudWindowStore } from '#/state/hudWindowStore';
import { useInterfaceLayoutStore } from '#/state/interfaceLayoutStore';
import { useTrafficStatisticsStore } from '#/state/trafficStatisticsStore';
import {
    useVehicleDemoStore,
    type VehicleDemoStatus,
} from '#/state/vehicleDemoStore';

describe('SimulationBar', () => {
    beforeEach(() => {
        useInterfaceLayoutStore.setState({ preference: 'desktop' });
        useHudWindowStore.setState({ layouts: {} });
        useTrafficStatisticsStore.setState({ snapshot: null });
        useVehicleDemoStore.setState({
            activeVehicleCount: 3,
            status: 'idle',
            trafficMode: 'automatic',
        });
    });

    it.each<[VehicleDemoStatus, string, string]>([
        ['idle', 'Start simulation', 'start-automatic'],
        ['completed', 'Start simulation', 'start-automatic'],
        ['running', 'Pause simulation', 'pause'],
        ['paused', 'Resume simulation', 'resume'],
    ])('offers the command that fits the %s state', (status, name, command) => {
        useVehicleDemoStore.setState({ status });
        render(<SimulationBar />);

        fireEvent.click(screen.getByRole('button', { name }));

        expect(useVehicleDemoStore.getState().command.type).toBe(command);
    });

    it('leaves the start of manual routes to the Traffic window', () => {
        useVehicleDemoStore.setState({ trafficMode: 'manual' });
        render(<SimulationBar />);

        expect(
            screen.getByRole('button', { name: 'Start simulation' }),
        ).toBeDisabled();
    });

    it('opens and closes the windows behind its figures', () => {
        render(<SimulationBar />);

        fireEvent.click(
            screen.getByRole('button', { name: 'Open traffic statistics' }),
        );
        expect(useHudWindowStore.getState().layouts.desktop?.collapsed).toEqual(
            { 'traffic-statistics': false },
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'Close traffic statistics' }),
        );
        fireEvent.click(
            screen.getByRole('button', { name: 'Open traffic controls' }),
        );
        expect(useHudWindowStore.getState().layouts.desktop?.collapsed).toEqual(
            { traffic: false, 'traffic-statistics': true },
        );
    });
});
