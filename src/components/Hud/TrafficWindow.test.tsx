import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { TrafficWindow } from '#/components/Hud/TrafficWindow';
import { useVehicleDemoStore } from '#/state/vehicleDemoStore';
import { useVehicleRoutingStore } from '#/state/vehicleRoutingStore';
import { useHudWindowStore } from '#/state/hudWindowStore';

describe('TrafficWindow', () => {
    beforeEach(() => {
        useHudWindowStore.setState({ layouts: {} });
        useVehicleDemoStore.setState({
            activeVehicleCount: 3,
            automaticTrafficEnabled: false,
            routeCounts: { a: 5, b: 15 },
            status: 'idle',
            trafficIntensity: 'normal',
            trafficMode: 'automatic',
        });
        useVehicleRoutingStore.setState({
            activeSlot: 'a',
            selectionMode: 'none',
        });
    });

    it('opens from its header', () => {
        render(<TrafficWindow />);

        expect(
            screen.queryByRole('button', { name: 'Automatic traffic' }),
        ).not.toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('button', { name: 'Restore Traffic' }),
        );
        expect(
            screen.getByRole('button', { name: 'Automatic traffic' }),
        ).toBeInTheDocument();
    });

    it('exposes separate drag and collapse controls', () => {
        render(<TrafficWindow />);

        expect(
            screen.getByRole('button', { name: 'Drag Traffic window' }),
        ).toBeInTheDocument();
        fireEvent.click(
            screen.getByRole('button', { name: 'Restore Traffic' }),
        );
        expect(
            screen.getByRole('button', { name: 'Collapse Traffic' }),
        ).toBeInTheDocument();
    });

    it('shows one selected manual route while preserving both route settings', () => {
        render(<TrafficWindow />);

        fireEvent.click(
            screen.getByRole('button', { name: 'Restore Traffic' }),
        );
        fireEvent.click(screen.getByRole('button', { name: 'Manual routes' }));
        expect(
            screen.getByRole('slider', { name: 'Route A vehicle count' }),
        ).toHaveValue('5');
        expect(
            screen.queryByRole('slider', { name: 'Route B vehicle count' }),
        ).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Route B' }));
        expect(
            screen.getByRole('slider', { name: 'Route B vehicle count' }),
        ).toHaveValue('15');

        fireEvent.click(
            screen.getByRole('button', { name: 'Collapse Traffic' }),
        );
        fireEvent.click(
            screen.getByRole('button', { name: 'Restore Traffic' }),
        );
        fireEvent.click(screen.getByRole('button', { name: 'Route A' }));
        expect(
            screen.getByRole('slider', { name: 'Route A vehicle count' }),
        ).toHaveValue('5');
    });
});
