import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useVehicleDemoStore } from '#/state/vehicleDemoStore';
import { VehicleControls } from './VehicleControls';

describe('VehicleControls', () => {
    beforeEach(() => {
        useVehicleDemoStore.setState({
            command: { id: 0, type: 'none' },
            status: 'idle',
        });
    });

    it('requests spawning a vehicle', () => {
        render(<VehicleControls />);

        fireEvent.click(screen.getByRole('button', { name: 'Spawn' }));

        expect(useVehicleDemoStore.getState().command).toEqual({
            id: 1,
            type: 'spawn',
        });
    });

    it('switches pause control to resume for a paused vehicle', () => {
        useVehicleDemoStore.setState({ status: 'paused' });
        render(<VehicleControls />);

        fireEvent.click(screen.getByRole('button', { name: 'Resume' }));

        expect(useVehicleDemoStore.getState().command).toEqual({
            id: 1,
            type: 'resume',
        });
    });

    it('shows an unavailable route status', () => {
        useVehicleDemoStore.setState({ status: 'unavailable' });
        render(<VehicleControls />);

        expect(screen.getByRole('status')).toHaveTextContent(
            'No valid vehicle route',
        );
    });
});
