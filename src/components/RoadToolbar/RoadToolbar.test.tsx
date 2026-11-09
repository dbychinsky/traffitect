import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { createRoadNetwork } from '#/roads/network';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { RoadToolbar } from './RoadToolbar';

describe('RoadToolbar', () => {
    beforeEach(() => {
        useRoadEditorStore.setState({
            network: createRoadNetwork(),
            roads: [],
            draft: null,
            isRoadToolActive: false,
            isAngleSnapEnabled: true,
            selectedRoadShape: 'straight',
            selectedRoadDirection: 'two-way',
            hoveredRoadConnection: null,
        });
    });

    it('shows only the supported road choices and placeholders', () => {
        render(<RoadToolbar />);

        expect(
            screen.getByRole('button', { name: 'Straight road' }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(
            screen.getByRole('button', { name: 'Two-way road' }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(
            screen.getByRole('button', { name: 'Curved road (coming soon)' }),
        ).toBeDisabled();
        expect(
            screen.getByRole('button', { name: 'One-way road (coming soon)' }),
        ).toBeDisabled();
        expect(
            screen.queryByRole('button', { name: 'Build road' }),
        ).not.toBeInTheDocument();
        expect(screen.queryByText('90° angle snap')).not.toBeInTheDocument();
    });

    it('uses Escape to cancel a draft and then deactivate while idle', () => {
        const roadEditor = useRoadEditorStore.getState();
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
        const roadEditor = useRoadEditorStore.getState();
        roadEditor.activateRoadTool();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.updateRoadPreview({ x: 5, z: 0 });

        render(<RoadToolbar />);
        fireEvent.keyDown(window, { key: 'Enter' });

        expect(useRoadEditorStore.getState().roads).toEqual([]);
        expect(useRoadEditorStore.getState().draft).not.toBeNull();
    });
});
