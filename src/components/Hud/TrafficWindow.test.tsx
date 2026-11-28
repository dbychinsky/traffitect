import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { TrafficWindow } from '#/components/Hud/TrafficWindow';
import { useVehicleDemoStore } from '#/state/vehicleDemoStore';
import { useVehicleRoutingStore } from '#/state/vehicleRoutingStore';
import { useHudStore } from '#/state/hudStore';
import { useHudWindowStore } from '#/state/hudWindowStore';

describe('TrafficWindow', () => {
    beforeEach(() => {
        useHudStore.setState({ isTrafficPanelCollapsed: true });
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

    it('keeps essential traffic status visible while collapsed', () => {
        render(<TrafficWindow />);

        expect(screen.getByLabelText('Active vehicles')).toHaveTextContent(
            '3 / 50',
        );
        expect(
            screen.queryByRole('button', { name: 'Automatic traffic' }),
        ).not.toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('button', { name: 'Expand traffic window' }),
        );
        expect(
            screen.getByRole('button', { name: 'Automatic traffic' }),
        ).toBeInTheDocument();
    });

    it('offers pause and resume from the collapsed window', () => {
        useVehicleDemoStore.setState({ status: 'running' });
        render(<TrafficWindow />);

        fireEvent.click(
            screen.getByRole('button', { name: 'Pause simulation' }),
        );

        expect(useVehicleDemoStore.getState().command.type).toBe('pause');
    });

    it('exposes separate drag and collapse controls', () => {
        render(<TrafficWindow />);

        expect(
            screen.getByRole('button', { name: 'Drag Traffic window' }),
        ).toBeInTheDocument();
        fireEvent.click(
            screen.getByRole('button', { name: 'Collapse Traffic' }),
        );
        expect(
            screen.getByRole('button', { name: 'Restore Traffic' }),
        ).toBeInTheDocument();
    });

    it('shows one selected manual route while preserving both route settings', () => {
        render(<TrafficWindow />);

        fireEvent.click(
            screen.getByRole('button', { name: 'Expand traffic window' }),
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
            screen.getByRole('button', { name: 'Collapse traffic window' }),
        );
        fireEvent.click(
            screen.getByRole('button', { name: 'Expand traffic window' }),
        );
        fireEvent.click(screen.getByRole('button', { name: 'Route A' }));
        expect(
            screen.getByRole('slider', { name: 'Route A vehicle count' }),
        ).toHaveValue('5');
    });
});
