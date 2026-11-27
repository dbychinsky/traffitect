import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorHud } from '#/components/Hud/EditorHud';
import { HudPanel } from '#/components/Hud/HudPanel';
import { createRoadNetwork } from '#/roads/network';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { useHudStore } from '#/state/hudStore';

describe('EditorHud', () => {
    beforeEach(() => {
        useHudStore.setState({
            activeCategory: null,
            isGlobalPanelCollapsed: true,
            isTrafficPanelCollapsed: true,
            lastToolByCategory: {},
        });
        useRoadEditorStore.setState({
            crosswalkEditMode: null,
            draft: null,
            isRoadRemovalToolActive: false,
            isRoadToolActive: false,
            network: createRoadNetwork(),
            redoStack: [],
            selectedRoadProfile: 'two-lane',
            selectedRoadShape: 'straight',
            selectedSegmentCrosswalkId: null,
            trafficSignEditMode: null,
            undoStack: [],
        });
    });

    it('opens one shallow catalogue and closes it from its active category', () => {
        render(<EditorHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));
        expect(
            screen.getByRole('heading', { name: 'Roads' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('heading', { name: 'Road settings' }),
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Markings' }));
        expect(
            screen.getByRole('heading', { name: 'Markings' }),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('heading', { name: 'Road settings' }),
        ).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Markings' }));
        expect(
            screen.queryByRole('heading', { name: 'Markings' }),
        ).not.toBeInTheDocument();
    });

    it('selects a road profile and retains direct construction settings', () => {
        render(<EditorHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));
        fireEvent.click(screen.getByRole('button', { name: 'Four-lane road' }));
        fireEvent.click(
            screen.getByRole('button', { name: 'Curved construction' }),
        );

        expect(useRoadEditorStore.getState().selectedRoadProfile).toBe(
            'four-lane',
        );
        expect(useRoadEditorStore.getState().selectedRoadShape).toBe('curved');
        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(true);
    });

    it('selects crosswalk actions from the contextual settings window', () => {
        render(<EditorHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Markings' }));
        fireEvent.click(screen.getByRole('button', { name: 'Crosswalk' }));
        fireEvent.click(screen.getByRole('button', { name: 'Move crosswalk' }));

        expect(useRoadEditorStore.getState().crosswalkEditMode).toBe(
            'move-crosswalk',
        );
        expect(
            screen.getByText('Select a crossing to move.'),
        ).toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('button', { name: 'Remove crosswalk' }),
        );

        expect(useRoadEditorStore.getState().crosswalkEditMode).toBe(
            'remove-crosswalk',
        );
    });

    it('uses Escape to exit the active editor before closing its catalogue', () => {
        render(<EditorHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Signs' }));
        fireEvent.click(screen.getByRole('button', { name: 'STOP sign' }));
        fireEvent.keyDown(window, { key: 'Escape' });

        expect(useRoadEditorStore.getState().trafficSignEditMode).toBeNull();
        expect(useHudStore.getState().activeCategory).toBe('signs');

        fireEvent.keyDown(window, { key: 'Escape' });
        expect(useHudStore.getState().activeCategory).toBeNull();
    });

    it('deactivates the editor tool when its catalogue is closed', () => {
        render(<EditorHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Signs' }));
        fireEvent.click(screen.getByRole('button', { name: 'STOP sign' }));
        fireEvent.click(
            screen.getByRole('button', { name: 'Close Signs catalogue' }),
        );

        expect(useRoadEditorStore.getState().trafficSignEditMode).toBeNull();
        expect(useHudStore.getState().activeCategory).toBeNull();
    });

    it('reactivates the remembered tool when a category is reopened', () => {
        render(<EditorHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Signs' }));
        fireEvent.click(screen.getByRole('button', { name: 'YIELD sign' }));
        fireEvent.click(screen.getByRole('button', { name: 'Signs' }));
        expect(useRoadEditorStore.getState().trafficSignEditMode).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: 'Signs' }));
        expect(useRoadEditorStore.getState().trafficSignEditMode).toBe('yield');
    });

    it('stops HUD pointer input before it reaches the scene container', () => {
        const onScenePointerDown = vi.fn();
        render(
            <div onPointerDown={onScenePointerDown}>
                <HudPanel title="Test panel">
                    <button type="button">HUD action</button>
                </HudPanel>
            </div>,
        );

        fireEvent.pointerDown(
            screen.getByRole('button', { name: 'HUD action' }),
        );

        expect(onScenePointerDown).not.toHaveBeenCalled();
    });
});
