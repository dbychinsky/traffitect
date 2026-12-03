import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import AsymmetricGeometryFixturePage from '#/scene/dev/AsymmetricGeometryFixturePage';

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
    it('toggles the junction lane connection overlay', () => {
        render(<AsymmetricGeometryFixturePage />);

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
});
