import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { createRoadNetwork } from '#/roads/network';
import {
    useRoadEditorStore,
    type RoadEditorState,
} from '#/state/roadEditorStore';
import { RoadToolbar } from '#/components/RoadToolbar/RoadToolbar';

describe('RoadToolbar', () => {
    beforeEach(() => {
        useRoadEditorStore.setState({
            network: createRoadNetwork(),
            undoStack: [],
            redoStack: [],
            draft: null,
            isRoadToolActive: false,
            isRoadRemovalToolActive: false,
            trafficSignEditMode: null,
            hoveredTrafficSignApproach: null,
            crosswalkEditMode: null,
            hoveredCrosswalkApproach: null,
            selectedSegmentCrosswalkId: null,
            isRoadMagnetEnabled: true,
            isAngleSnapEnabled: true,
            selectedRoadShape: 'straight',
            selectedRoadProfile: 'two-lane',
            hoveredRoadConnection: null,
            hoveredRoadSegment: null,
        });
    });

    it('shows the reference sections and supported road choices', () => {
        render(<RoadToolbar />);

        expect(
            screen.getByRole('heading', { name: 'Road tools' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('heading', { name: 'Road type' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('heading', { name: 'Settings' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('heading', { name: 'Editing' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('heading', { name: 'Markings' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('heading', { name: 'History' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Straight two-lane road' }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(
            screen.getByRole('button', { name: 'Curved two-lane road' }),
        ).toHaveAttribute('aria-pressed', 'false');
        expect(
            screen.getByRole('button', { name: 'Straight four-lane road' }),
        ).toHaveAttribute('aria-pressed', 'false');
        expect(
            screen.getByRole('button', { name: 'Straight one-lane road' }),
        ).toHaveAttribute('aria-pressed', 'false');
        expect(
            screen.getByRole('button', { name: 'One-way road' }),
        ).toHaveAttribute('aria-pressed', 'false');
        expect(
            screen.queryByRole('button', { name: 'Build road' }),
        ).not.toBeInTheDocument();
        expect(screen.queryByText('90° angle snap')).not.toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Disable road magnet' }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(
            screen
                .getByRole('button', { name: 'Disable road magnet' })
                .querySelector('svg path'),
        ).toHaveAttribute('fill', 'currentColor');
        expect(
            screen.getByRole('button', { name: 'Undo last road action' }),
        ).toBeDisabled();
        expect(
            screen.getByRole('button', { name: 'Redo last road action' }),
        ).toBeDisabled();
    });

    it('toggles the road magnet off and on', () => {
        render(<RoadToolbar />);

        fireEvent.click(
            screen.getByRole('button', { name: 'Disable road magnet' }),
        );

        expect(useRoadEditorStore.getState().isRoadMagnetEnabled).toBe(false);
        expect(
            screen.getByRole('button', { name: 'Enable road magnet' }),
        ).toHaveAttribute('aria-pressed', 'false');

        fireEvent.click(
            screen.getByRole('button', { name: 'Enable road magnet' }),
        );

        expect(useRoadEditorStore.getState().isRoadMagnetEnabled).toBe(true);
    });

    it('activates curved road construction', () => {
        render(<RoadToolbar />);

        fireEvent.click(
            screen.getByRole('button', { name: 'Curved two-lane road' }),
        );

        expect(
            screen.getByRole('button', { name: 'Curved two-lane road' }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(useRoadEditorStore.getState().selectedRoadShape).toBe('curved');
    });

    it('activates road section removal', () => {
        render(<RoadToolbar />);

        fireEvent.click(
            screen.getByRole('button', { name: 'Remove road section' }),
        );

        expect(
            screen.getByRole('button', { name: 'Remove road section' }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(useRoadEditorStore.getState().isRoadRemovalToolActive).toBe(
            true,
        );
        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(false);
    });

    it('selects and cancels traffic sign editing modes', () => {
        render(<RoadToolbar />);

        fireEvent.click(
            screen.getByRole('button', { name: 'Place STOP sign' }),
        );

        expect(useRoadEditorStore.getState().trafficSignEditMode).toBe('stop');
        expect(
            screen.getByRole('button', { name: 'Place STOP sign' }),
        ).toHaveAttribute('aria-pressed', 'true');

        fireEvent.click(
            screen.getByRole('button', { name: 'Place YIELD sign' }),
        );

        expect(useRoadEditorStore.getState().trafficSignEditMode).toBe('yield');
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(useRoadEditorStore.getState().trafficSignEditMode).toBeNull();
    });

    it('selects one crosswalk editing mode at a time', () => {
        render(<RoadToolbar />);

        fireEvent.click(
            screen.getByRole('button', { name: 'Place crosswalk' }),
        );

        expect(useRoadEditorStore.getState().crosswalkEditMode).toBe(
            'place-crosswalk',
        );
        expect(
            screen.getByRole('button', { name: 'Place crosswalk' }),
        ).toHaveAttribute('aria-pressed', 'true');

        fireEvent.click(
            screen.getByRole('button', { name: 'Remove crosswalk' }),
        );

        expect(useRoadEditorStore.getState().crosswalkEditMode).toBe(
            'remove-crosswalk',
        );
    });

    it('selects the two-step segment crosswalk move mode', () => {
        render(<RoadToolbar />);

        fireEvent.click(screen.getByRole('button', { name: 'Move crosswalk' }));

        expect(useRoadEditorStore.getState().crosswalkEditMode).toBe(
            'move-crosswalk',
        );
    });

    it('selects the four-lane curved road tool', () => {
        render(<RoadToolbar />);

        fireEvent.click(
            screen.getByRole('button', { name: 'Curved four-lane road' }),
        );

        expect(useRoadEditorStore.getState().selectedRoadProfile).toBe(
            'four-lane',
        );
        expect(useRoadEditorStore.getState().selectedRoadShape).toBe('curved');
    });

    it('selects the additional one-way road type', () => {
        render(<RoadToolbar />);

        fireEvent.click(
            screen.getByRole('button', { name: 'Straight one-lane road' }),
        );

        expect(useRoadEditorStore.getState().selectedRoadProfile).toBe(
            'one-way-one-lane',
        );
        expect(
            screen.getByRole('button', { name: 'Straight one-lane road' }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(
            screen.getByRole('button', { name: 'Straight two-lane road' }),
        ).toHaveAttribute('aria-pressed', 'false');
        expect(
            screen.getByRole('button', { name: 'One-way road' }),
        ).toBeDisabled();
        fireEvent.click(
            screen.getByRole('button', { name: 'Straight two-lane road' }),
        );

        expect(useRoadEditorStore.getState().selectedRoadProfile).toBe(
            'two-lane',
        );
    });

    it('toggles direction without changing the selected lane count', () => {
        render(<RoadToolbar />);

        fireEvent.click(screen.getByRole('button', { name: 'One-way road' }));

        expect(useRoadEditorStore.getState().selectedRoadProfile).toBe(
            'one-way-two-lane',
        );
        expect(
            screen.getByRole('button', { name: 'Straight two-lane road' }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(
            screen.getByRole('button', { name: 'One-way road' }),
        ).toHaveAttribute('aria-pressed', 'true');

        fireEvent.click(screen.getByRole('button', { name: 'One-way road' }));

        expect(useRoadEditorStore.getState().selectedRoadProfile).toBe(
            'two-lane',
        );

        fireEvent.click(screen.getByRole('button', { name: 'One-way road' }));
        fireEvent.click(screen.getByRole('button', { name: 'Two-way road' }));

        expect(useRoadEditorStore.getState().selectedRoadProfile).toBe(
            'two-lane',
        );
    });

    it('uses Escape to cancel a draft and then deactivate while idle', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();
        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });

        render(<RoadToolbar />);
        fireEvent.keyDown(window, { key: 'Escape' });

        expect(useRoadEditorStore.getState().draft).toBeNull();
        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(true);

        fireEvent.keyDown(window, { key: 'Escape' });

        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(false);
    });

    it('does not use Enter to confirm a straight road', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();
        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.updateRoadPreview({ x: 5, z: 0 });

        render(<RoadToolbar />);
        fireEvent.keyDown(window, { key: 'Enter' });

        expect(useRoadEditorStore.getState().network.segments).toEqual([]);
        expect(useRoadEditorStore.getState().draft).not.toBeNull();
    });

    it('undoes and redoes a committed road with keyboard shortcuts', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();
        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });

        render(<RoadToolbar />);
        fireEvent.keyDown(window, { ctrlKey: true, key: 'z' });

        expect(useRoadEditorStore.getState().network.segments).toHaveLength(0);

        fireEvent.keyDown(window, { ctrlKey: true, key: 'y' });

        expect(useRoadEditorStore.getState().network.segments).toHaveLength(1);
    });

    it('provides undo and redo buttons for road history', () => {
        const roadEditor: RoadEditorState = useRoadEditorStore.getState();
        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 5, z: 0 });

        render(<RoadToolbar />);

        const undoButton: HTMLElement = screen.getByRole('button', {
            name: 'Undo last road action',
        });
        const redoButton: HTMLElement = screen.getByRole('button', {
            name: 'Redo last road action',
        });

        expect(undoButton).toBeEnabled();
        expect(redoButton).toBeDisabled();

        fireEvent.click(undoButton);
        expect(redoButton).toBeEnabled();
        expect(useRoadEditorStore.getState().network.segments).toHaveLength(0);

        fireEvent.click(redoButton);
        expect(useRoadEditorStore.getState().network.segments).toHaveLength(1);
    });
});
