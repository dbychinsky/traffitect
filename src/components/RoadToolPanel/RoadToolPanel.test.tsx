import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { RoadToolPanel } from './RoadToolPanel';
import { useRoadEditorStore } from '#/state/roadEditorStore';

describe('RoadToolPanel', () => {
    beforeEach(() => {
        useRoadEditorStore.getState().reset();
    });

    it('starts in Build mode with the local road profile', () => {
        render(<RoadToolPanel />);

        expect(screen.getByRole('button', { name: 'Build' })).toHaveAttribute(
            'aria-pressed',
            'true',
        );
        expect(
            screen.getByRole('combobox', { name: 'Road profile' }),
        ).toHaveValue('local');
        expect(
            screen.getByRole('combobox', { name: 'Road shape' }),
        ).toHaveValue('straight');
        expect(
            screen.getByRole('checkbox', { name: 'Magnetic snapping' }),
        ).toBeChecked();

        fireEvent.change(
            screen.getByRole('combobox', { name: 'Road profile' }),
            {
                target: { value: 'wide' },
            },
        );
        expect(useRoadEditorStore.getState().sourceProfileId).toBe('wide');

        fireEvent.change(screen.getByRole('combobox', { name: 'Road shape' }), {
            target: { value: 'cubic-bezier' },
        });
        expect(useRoadEditorStore.getState().sourceGeometryKind).toBe(
            'cubic-bezier',
        );

        fireEvent.click(
            screen.getByRole('checkbox', { name: 'Magnetic snapping' }),
        );
        expect(useRoadEditorStore.getState().snapToRoadEndpoints).toBe(false);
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
        expect(screen.getByText('Local road / 2 m')).toBeInTheDocument();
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
            fireEvent.click(screen.getByRole('button', { name: 'Upgrade' }));
        });

        expect(
            screen.getByRole('combobox', { name: 'Upgrade target profile' }),
        ).toHaveValue('wide');
    });

    it('keeps history controls out of the panel', () => {
        render(<RoadToolPanel />);

        expect(
            screen.queryByRole('button', { name: 'Undo last road edit' }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: 'Redo last road edit' }),
        ).not.toBeInTheDocument();
    });
});
