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
        expect(
            screen.getByRole('checkbox', { name: 'Smooth continuation' }),
        ).not.toBeChecked();
        expect(
            screen.getByRole('checkbox', { name: 'Lane debug overlay' }),
        ).not.toBeChecked();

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

        fireEvent.click(
            screen.getByRole('checkbox', { name: 'Smooth continuation' }),
        );
        expect(useRoadEditorStore.getState().smoothContinuation).toBe(true);

        fireEvent.click(
            screen.getByRole('checkbox', { name: 'Lane debug overlay' }),
        );
        expect(useRoadEditorStore.getState().laneDebugVisible).toBe(true);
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

    it('resets the editor to its initial state', () => {
        const editor = useRoadEditorStore.getState();
        editor.selectTool('route');
        editor.selectSourceProfile('wide');
        editor.selectSourceGeometry('cubic-bezier');
        editor.setSnapToRoadEndpoints(false);
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });

        render(<RoadToolPanel />);

        act(() => {
            fireEvent.click(
                screen.getByRole('button', { name: 'Reset editor' }),
            );
        });

        const state = useRoadEditorStore.getState();
        expect(state.activeTool).toBe('road');
        expect(state.sourceProfileId).toBe('local');
        expect(state.sourceGeometryKind).toBe('straight');
        expect(state.snapToRoadEndpoints).toBe(true);
        expect(state.smoothContinuation).toBe(false);
        expect(state.laneDebugVisible).toBe(false);
        expect(state.network.segments).toEqual({});
        expect(state.routeSelection).toEqual({ waypointNodeIds: [] });
        expect(state.past).toEqual([]);
        expect(state.future).toEqual([]);
        expect(screen.getByRole('button', { name: 'Build' })).toHaveAttribute(
            'aria-pressed',
            'true',
        );
        expect(
            screen.getByRole('checkbox', { name: 'Magnetic snapping' }),
        ).toBeChecked();
        expect(
            screen.getByRole('checkbox', { name: 'Smooth continuation' }),
        ).not.toBeChecked();
        expect(
            screen.getByRole('checkbox', { name: 'Lane debug overlay' }),
        ).not.toBeChecked();
    });

    it('uses progressive map-first route construction', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        editor.beginConstruction({ x: 10, z: 0 });
        editor.commitConstruction({ x: 20, z: 0 });
        editor.selectTool('route');

        render(<RoadToolPanel />);

        expect(
            screen.getByText('Select starting point on the map.'),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Clear route' }),
        ).toBeDisabled();
        expect(
            screen.queryByRole('button', { name: 'Remove waypoint 1' }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: 'Add waypoint' }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: 'Change start' }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: 'Change destination' }),
        ).not.toBeInTheDocument();

        act(() => {
            editor.selectRouteNode('node-1');
        });
        expect(
            screen.getByText('Select the next point on the map.'),
        ).toBeInTheDocument();

        act(() => {
            editor.selectRouteNode('node-3');
        });
        expect(screen.getByText('Route found')).toBeInTheDocument();
        expect(screen.getByText('Distance: 20.00 m')).toBeInTheDocument();
        expect(screen.getByText('User points: 2')).toBeInTheDocument();
        expect(screen.getAllByText('2 roads')).toHaveLength(2);

        act(() => {
            editor.selectRouteNode('node-2');
        });
        expect(screen.getByText('User points: 3')).toBeInTheDocument();

        act(() => {
            editor.finishRouteConstruction();
        });
        expect(
            screen.getByText(
                'Route complete. Click Clear route to start again.',
            ),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Clear route' }),
        ).not.toBeDisabled();

        act(() => {
            fireEvent.click(
                screen.getByRole('button', { name: 'Clear route' }),
            );
        });
        expect(
            screen.getByText('Select starting point on the map.'),
        ).toBeInTheDocument();
    });

    it('keeps the previous route visible when a new leg is unavailable', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        editor.beginConstruction({ x: 10, z: 0 });
        editor.commitConstruction({ x: 20, z: 0 });
        editor.beginConstruction({ x: 100, z: 0 });
        editor.commitConstruction({ x: 110, z: 0 });
        editor.selectTool('route');

        render(<RoadToolPanel />);
        act(() => {
            editor.selectRouteNode('node-1');
            editor.selectRouteNode('node-2');
            editor.selectRouteNode('node-4');
        });

        expect(screen.getByText('Route found')).toBeInTheDocument();
        expect(screen.getByText('Distance: 10.00 m')).toBeInTheDocument();
        expect(screen.getByText('No route available.')).toBeInTheDocument();
        expect(
            screen.getByText(
                'No route available for the new segment. Select another node.',
            ),
        ).toBeInTheDocument();

        act(() => {
            editor.selectRouteNode('node-3');
        });
        expect(
            screen.queryByText('No route available.'),
        ).not.toBeInTheDocument();
        expect(screen.getByText('User points: 3')).toBeInTheDocument();
    });

    it('exposes a separate close-roads route submode', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        editor.selectTool('route');

        render(<RoadToolPanel />);

        act(() => {
            fireEvent.click(
                screen.getByRole('button', { name: 'Close roads' }),
            );
        });
        expect(
            screen.getByText('Click a road to close or open it for routing.'),
        ).toBeInTheDocument();
        expect(useRoadEditorStore.getState().routeInteractionMode).toBe(
            'close',
        );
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
