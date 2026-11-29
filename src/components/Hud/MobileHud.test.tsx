import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { createRoadNetwork } from '#/roads/network';
import { MobileHud } from '#/components/Hud/MobileHud';
import { useHudStore } from '#/state/hudStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';

describe('MobileHud', () => {
    beforeEach(() => {
        useHudStore.setState({
            activeCategory: null,
            isTrafficPanelCollapsed: true,
            lastToolByCategory: {},
        });
        useRoadEditorStore.setState({
            draft: null,
            isRoadRemovalToolActive: false,
            isRoadToolActive: false,
            network: createRoadNetwork(),
            redoStack: [],
            selectedRoadProfile: 'two-lane',
            selectedRoadShape: 'straight',
            undoStack: [],
        });
    });

    it('keeps the primary categories in one bottom toolbar', () => {
        render(<MobileHud />);

        expect(
            screen.getByRole('navigation', {
                name: 'Editor tool categories',
            }),
        ).toHaveTextContent(
            'RoadsTraffic ManagementMarkingsSignsRemoveOptions',
        );
        expect(
            screen.getByRole('region', { name: 'History' }),
        ).toBeInTheDocument();
    });

    it('closes the category and its nested panels when tapped again', () => {
        render(<MobileHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));
        expect(screen.getByLabelText('Roads catalogue')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Two-lane road' }));
        expect(
            screen.queryByLabelText('Roads catalogue'),
        ).not.toBeInTheDocument();
        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(true);
        expect(
            screen.getByRole('region', { name: /Road settings/ }),
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));
        expect(
            screen.queryByLabelText('Roads catalogue'),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('region', { name: /Road settings/ }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('region', { name: 'Road construction actions' }),
        ).not.toBeInTheDocument();
        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(false);

        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));
        expect(screen.getByLabelText('Roads catalogue')).toBeInTheDocument();
    });

    it('shows unlabeled road settings with accessible icon controls', () => {
        render(<MobileHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));
        fireEvent.click(screen.getByRole('button', { name: 'Two-lane road' }));

        expect(screen.queryByText('Construction')).not.toBeInTheDocument();
        expect(screen.queryByText('Direction')).not.toBeInTheDocument();
        expect(
            screen.getByRole('group', { name: 'Road shape' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('group', { name: 'Road direction' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'One-way road' }),
        ).toBeInTheDocument();
    });

    it('opens touch and interface preferences from Options', () => {
        render(<MobileHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Options' }));

        expect(
            screen.getByRole('region', { name: 'Options' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('combobox', { name: 'Interface mode' }),
        ).toBeInTheDocument();
    });
});
