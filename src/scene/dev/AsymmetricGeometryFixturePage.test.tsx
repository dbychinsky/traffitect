import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AsymmetricGeometryFixturePage from '#/scene/dev/AsymmetricGeometryFixturePage';
import type { RoutePlanTrafficStatus } from '#/traffic/vehicles/routePlanTrafficSession';

const trafficState: {
    activeVehicleCount: number;
    completedVehicleCount: number;
    status: RoutePlanTrafficStatus;
} = { activeVehicleCount: 0, completedVehicleCount: 0, status: 'idle' };

vi.mock('#/traffic/vehicles/asymmetricFixtureTraffic', () => ({
    ASYMMETRIC_FIXTURE_MAXIMUM_VEHICLE_COUNT: 12,
    createAsymmetricFixtureTraffic: () => ({
        graph: {},
        routePlan: new Array(60).fill(null),
        session: {
            getActiveVehicleCount: () => trafficState.activeVehicleCount,
            getCompletedVehicleCount: () => trafficState.completedVehicleCount,
            getStatus: () => trafficState.status,
            pause: () => {
                trafficState.status = 'paused';
            },
            reset: () => {
                trafficState.activeVehicleCount = 0;
                trafficState.completedVehicleCount = 0;
                trafficState.status = 'idle';
            },
            resume: () => {
                trafficState.status = 'running';
            },
            start: () => {
                trafficState.status = 'running';
            },
        },
    }),
}));

vi.mock('#/scene/dev/AsymmetricGeometryFixtureTraffic', () => ({
    AsymmetricGeometryFixtureTraffic: (): null => null,
}));

vi.mock('#/scene/roads/TrafficSignalMeshes', () => ({
    TrafficSignalMeshes: (): ReactElement => (
        <div data-testid="fixture-signals" />
    ),
}));

vi.mock('@react-three/fiber', () => ({
    Canvas: ({ children }: { readonly children: ReactNode }): ReactElement => (
        <div data-testid="fixture-canvas">{children}</div>
    ),
}));

vi.mock('#/scene/camera/MapCameraControls', () => ({
    MapCameraControls: (): null => null,
}));

vi.mock('#/scene/dev/AsymmetricGeometryFixtureMeshes', () => ({
    AsymmetricGeometryFixtureMeshes: ({
        showConnections,
    }: {
        readonly showConnections: boolean;
    }): ReactElement => (
        <div
            data-show-connections={String(showConnections)}
            data-testid="meshes"
        />
    ),
}));

describe('AsymmetricGeometryFixturePage', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        trafficState.activeVehicleCount = 0;
        trafficState.completedVehicleCount = 0;
        trafficState.status = 'idle';
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('toggles the junction lane connection overlay', () => {
        render(<AsymmetricGeometryFixturePage />);
        expect(screen.getByTestId('fixture-signals')).toBeInTheDocument();

        const toggle: HTMLElement = screen.getByRole('checkbox', {
            name: 'Show junction lane connections',
        });
        const meshes: HTMLElement = screen.getByTestId('meshes');

        expect(toggle).toBeChecked();
        expect(meshes.dataset.showConnections).toBe('true');

        fireEvent.click(toggle);

        expect(toggle).not.toBeChecked();
        expect(screen.getByTestId('meshes').dataset.showConnections).toBe(
            'false',
        );
    });

    it('shows a colour legend for every movement type', () => {
        render(<AsymmetricGeometryFixturePage />);

        const legend: HTMLElement = screen.getByRole('list', {
            name: 'Lane connection movement colours',
        });

        expect(legend.textContent).toBe('StraightLeftRight');
    });

    it('offers start, pause, resume and reset controls for fixture traffic', () => {
        render(<AsymmetricGeometryFixturePage />);

        expect(
            screen.queryByRole('button', { name: 'Pause' }),
        ).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Start traffic' }));

        expect(trafficState.status).toBe('running');
        expect(
            screen.queryByRole('button', { name: 'Start traffic' }),
        ).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Pause' }));

        expect(trafficState.status).toBe('paused');

        fireEvent.click(screen.getByRole('button', { name: 'Resume' }));

        expect(trafficState.status).toBe('running');

        fireEvent.click(screen.getByRole('button', { name: 'Reset traffic' }));

        expect(trafficState.status).toBe('idle');
        expect(
            screen.getByRole('button', { name: 'Start traffic' }),
        ).toBeInTheDocument();
    });

    it('shows the active and completed vehicle counts', () => {
        render(<AsymmetricGeometryFixturePage />);

        const status: HTMLElement = screen.getByRole('status');

        expect(status.textContent).toContain('Active vehicles: 0');
        expect(status.textContent).toContain('Completed vehicles: 0');

        trafficState.activeVehicleCount = 7;
        trafficState.completedVehicleCount = 3;
        act(() => {
            vi.advanceTimersByTime(300);
        });

        expect(status.textContent).toContain('Active vehicles: 7');
        expect(status.textContent).toContain('Completed vehicles: 3');

        fireEvent.click(screen.getByRole('button', { name: 'Reset traffic' }));

        expect(status.textContent).toContain('Active vehicles: 0');
        expect(status.textContent).toContain('Completed vehicles: 0');
    });
});
