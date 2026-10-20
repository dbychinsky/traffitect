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
        expect(screen.getByRole('button', { name: 'Routes' })).toHaveAttribute(
            'aria-pressed',
            'false',
        );
        expect(screen.getByRole('button', { name: 'Traffic' })).toHaveAttribute(
            'aria-pressed',
            'false',
        );
        expect(
            screen.getByRole('button', { name: 'Edit roads' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Upgrade roads' }),
        ).toBeInTheDocument();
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
            screen.queryByRole('checkbox', { name: 'Smooth continuation' }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('checkbox', { name: 'Lane debug overlay' }),
        ).not.toBeVisible();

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

        fireEvent.click(screen.getByText('Diagnostics'));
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

        expect(screen.getByText('Selected road')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Build' })).toHaveAttribute(
            'aria-pressed',
            'true',
        );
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
            fireEvent.click(
                screen.getByRole('button', { name: 'Upgrade roads' }),
            );
        });

        expect(
            screen.getByRole('combobox', { name: 'Upgrade target profile' }),
        ).toHaveValue('wide');
    });

    it('inspects deterministic M7 demand and signal phases', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        editor.beginConstruction({ x: 10, z: 0 });
        editor.commitConstruction({ x: 20, z: 0 });
        editor.selectTool('traffic');

        render(<RoadToolPanel />);

        fireEvent.click(screen.getByRole('button', { name: 'Add sample OD' }));
        expect(
            screen.getByRole('spinbutton', { name: 'Traffic demand rate' }),
        ).toHaveValue(600);
        expect(screen.getByText(/Assigned 600 veh\/h/)).toBeInTheDocument();
        fireEvent.click(
            screen.getByRole('checkbox', { name: 'Requested flow overlay' }),
        );
        fireEvent.click(
            screen.getByRole('checkbox', { name: 'Signal overlay' }),
        );
        expect(useRoadEditorStore.getState().trafficFlowVisible).toBe(true);
        expect(useRoadEditorStore.getState().trafficSignalsVisible).toBe(true);
        fireEvent.change(
            screen.getByRole('combobox', { name: 'Traffic junction' }),
            {
                target: { value: 'node-2' },
            },
        );
        fireEvent.change(
            screen.getByRole('spinbutton', { name: 'Inspection time seconds' }),
            {
                target: { value: '10' },
            },
        );
        expect(useRoadEditorStore.getState().selectedTrafficJunctionId).toBe(
            'node-2',
        );
        expect(useRoadEditorStore.getState().trafficInspectionTimeSeconds).toBe(
            10,
        );
    });

    it('resets the editor to its initial state', () => {
        const editor = useRoadEditorStore.getState();
        editor.selectTool('road');
        editor.selectSourceProfile('wide');
        editor.selectSourceGeometry('straight');
        editor.setSnapToRoadEndpoints(false);
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        editor.selectTool('route');

        render(<RoadToolPanel />);

        act(() => {
            fireEvent.click(
                screen.getByRole('button', { name: 'Reset editor' }),
            );
        });

        expect(
            screen.getByRole('button', { name: 'Confirm reset' }),
        ).toBeInTheDocument();
        expect(useRoadEditorStore.getState().network.segments).not.toEqual({});

        act(() => {
            fireEvent.click(
                screen.getByRole('button', { name: 'Confirm reset' }),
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
            screen.queryByRole('checkbox', { name: 'Smooth continuation' }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('checkbox', { name: 'Lane debug overlay' }),
        ).not.toBeVisible();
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
        expect(
            screen.getByText('These roads are not connected.'),
        ).toBeInTheDocument();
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

    it('explains that a visual crossing is not an explicit connection', () => {
        const editor = useRoadEditorStore.getState();
        editor.setSnapToRoadEndpoints(false);
        editor.beginConstruction({ x: -10, z: -10 });
        editor.commitConstruction({ x: 10, z: 10 });
        editor.beginConstruction({ x: -10, z: 10 });
        editor.commitConstruction({ x: 10, z: -10 });
        editor.selectTool('route');

        render(<RoadToolPanel />);
        act(() => {
            editor.selectRouteNode('node-1');
            editor.selectRouteNode('node-3');
        });

        expect(
            screen.getByText(
                'The visual crossing is not a connection. Roads join only at explicit snapped endpoints.',
            ),
        ).toBeInTheDocument();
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

    it('exposes persistent history controls in the panel', () => {
        render(<RoadToolPanel />);

        expect(
            screen.getByRole('button', { name: 'Undo last road edit' }),
        ).toBeDisabled();
        expect(
            screen.getByRole('button', { name: 'Redo last road edit' }),
        ).toBeDisabled();
    });

    it('maps internal editing tools to the Build task', () => {
        render(<RoadToolPanel />);

        fireEvent.click(screen.getByRole('button', { name: 'Edit roads' }));
        expect(useRoadEditorStore.getState().activeTool).toBe('select');
        expect(screen.getByRole('button', { name: 'Build' })).toHaveAttribute(
            'aria-pressed',
            'true',
        );

        fireEvent.click(screen.getByRole('button', { name: 'Upgrade roads' }));
        expect(useRoadEditorStore.getState().activeTool).toBe('upgrade');
        expect(screen.getByRole('button', { name: 'Build' })).toHaveAttribute(
            'aria-pressed',
            'true',
        );
    });

    it('switches primary tasks through the existing editor tools', () => {
        render(<RoadToolPanel />);

        fireEvent.click(screen.getByRole('button', { name: 'Routes' }));
        expect(useRoadEditorStore.getState().activeTool).toBe('route');
        expect(screen.getByRole('button', { name: 'Routes' })).toHaveAttribute(
            'aria-pressed',
            'true',
        );

        fireEvent.click(screen.getByRole('button', { name: 'Traffic' }));
        expect(useRoadEditorStore.getState().activeTool).toBe('traffic');
        expect(screen.getByRole('button', { name: 'Traffic' })).toHaveAttribute(
            'aria-pressed',
            'true',
        );

        fireEvent.click(screen.getByRole('button', { name: 'Build' }));
        expect(useRoadEditorStore.getState().activeTool).toBe('road');
        expect(screen.getByRole('button', { name: 'Build' })).toHaveAttribute(
            'aria-pressed',
            'true',
        );
    });
});
