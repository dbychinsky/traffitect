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
    });

    it('opens a category catalogue and keeps the selected tool after hiding it', () => {
        render(<MobileHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));
        expect(screen.getByLabelText('Roads catalogue')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Two-lane road' }));
        expect(
            screen.queryByLabelText('Roads catalogue'),
        ).not.toBeInTheDocument();
        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(true);

        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));
        expect(screen.getByLabelText('Roads catalogue')).toBeInTheDocument();
        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(true);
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
