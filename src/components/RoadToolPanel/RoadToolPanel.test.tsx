import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { RoadToolPanel } from './RoadToolPanel';
import { useRoadEditorStore } from '#/state/roadEditorStore';

describe('RoadToolPanel', () => {
    beforeEach(() => {
        useRoadEditorStore.getState().reset();
    });

    it('shows source identity and a read-only profile for a selected road', () => {
        const editor = useRoadEditorStore.getState();
        act(() => {
            editor.selectTool('road');
            editor.beginConstruction({ x: 0, z: 0 });
            editor.commitConstruction({ x: 10, z: 0 });
        });
        editor.selectTool('select');
        editor.selectRoad('segment-1');

        render(<RoadToolPanel />);

        expect(screen.getByText('segment-1')).toBeInTheDocument();
        expect(screen.getByText('local / 2 m')).toBeInTheDocument();
        expect(
            screen.queryByRole('combobox', { name: 'Road profile' }),
        ).not.toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Delete road' }),
        ).toBeInTheDocument();
    });

    it('shows the target profile selector only for the Upgrade tool', () => {
        render(<RoadToolPanel />);

        act(() => {
            fireEvent.click(
                screen.getByRole('button', { name: 'Upgrade road' }),
            );
        });

        expect(
            screen.getByRole('combobox', { name: 'Upgrade target profile' }),
        ).toHaveValue('wide');
    });

    it('provides disabled history controls and restores a road through them', () => {
        const view = render(<RoadToolPanel />);

        const undo = screen.getByRole('button', {
            name: 'Undo last road edit',
        });
        const redo = screen.getByRole('button', {
            name: 'Redo last road edit',
        });
        expect(undo).toBeDisabled();
        expect(redo).toBeDisabled();

        const editor = useRoadEditorStore.getState();
        act(() => {
            editor.selectTool('road');
            editor.beginConstruction({ x: 0, z: 0 });
            editor.commitConstruction({ x: 10, z: 0 });
        });
        view.rerender(<RoadToolPanel />);

        expect(
            screen.getByRole('button', { name: 'Undo last road edit' }),
        ).toBeEnabled();
        act(() => {
            fireEvent.click(
                screen.getByRole('button', { name: 'Undo last road edit' }),
            );
        });
        expect(
            Object.keys(useRoadEditorStore.getState().network.segments),
        ).toEqual([]);
        view.rerender(<RoadToolPanel />);
        expect(
            screen.getByRole('button', { name: 'Redo last road edit' }),
        ).toBeEnabled();
        act(() => {
            fireEvent.click(
                screen.getByRole('button', { name: 'Redo last road edit' }),
            );
        });
        expect(
            Object.keys(useRoadEditorStore.getState().network.segments),
        ).toEqual(['segment-1']);
    });
});
