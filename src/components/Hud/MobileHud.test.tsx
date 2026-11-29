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

        const categoryNavigation = screen.getByRole('navigation', {
            name: 'Editor tool categories',
        });
        expect(categoryNavigation).toHaveTextContent(
            'RoadsTraffic ManagementMarkingsSignsRemoveOptions',
        );
        expect(
            screen.getByRole('region', { name: 'History' }),
        ).toBeInTheDocument();
        expect(categoryNavigation.parentElement).not.toContainElement(
            screen.getByRole('region', { name: 'History' }),
        );
    });

    it('keeps road choices available while opening and closing the catalogue', () => {
        render(<MobileHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));
        expect(screen.getByLabelText('Roads catalogue')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Two-lane road' }));
        expect(
            screen.queryByLabelText('Roads catalogue'),
        ).not.toBeInTheDocument();
        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(true);
        expect(
            screen.queryByRole('region', { name: /Road settings/ }),
        ).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));
        expect(screen.getByLabelText('Roads catalogue')).toBeInTheDocument();
        expect(
            screen.getByRole('region', { name: /Road settings/ }),
        ).toBeInTheDocument();
        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(true);

        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));
        expect(
            screen.queryByLabelText('Roads catalogue'),
        ).not.toBeInTheDocument();
    });

    it('shows unlabeled road settings with accessible icon controls', () => {
        render(<MobileHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));
        fireEvent.click(screen.getByRole('button', { name: 'Two-lane road' }));
        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));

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

    it('keeps one-way selection available after choosing a two-lane road', () => {
        render(<MobileHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));
        fireEvent.click(screen.getByRole('button', { name: 'Two-lane road' }));
        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));

        const oneWayButton = screen.getByRole('button', {
            name: 'One-way road',
        });
        expect(oneWayButton).toBeEnabled();
        fireEvent.click(oneWayButton);

        expect(useRoadEditorStore.getState().selectedRoadProfile).toBe(
            'one-way-two-lane',
        );
        expect(
            screen.getByRole('button', { name: 'One-way road' }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByLabelText('Roads catalogue')).toBeInTheDocument();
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

    it('shows traffic controls without overlapping other mobile windows', () => {
        render(<MobileHud />);

        fireEvent.click(
            screen.getByRole('button', { name: 'Open traffic controls' }),
        );

        expect(
            screen.getByRole('region', { name: 'Traffic' }),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('region', { name: 'History' }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('region', { name: 'Camera' }),
        ).not.toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Close traffic controls' }),
        ).toHaveAttribute('aria-expanded', 'true');

        fireEvent.click(
            screen.getByRole('button', { name: 'Close traffic controls' }),
        );
        expect(
            screen.queryByRole('region', { name: 'Traffic' }),
        ).not.toBeInTheDocument();
        expect(
            screen.getByRole('region', { name: 'History' }),
        ).toBeInTheDocument();
    });
});
