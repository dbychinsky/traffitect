import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorHud } from '#/components/Hud/EditorHud';
import { HudPanel } from '#/components/Hud/HudPanel';
import { createRoadNetwork } from '#/roads/network';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { useHudStore } from '#/state/hudStore';
import { DEFAULT_LONGITUDINAL_MARKING_TOOL_SETTINGS } from '#/state/longitudinalMarkingEditing';
import { useLaneConnectorStore } from '#/state/laneConnectorStore';
import { useApproachPriorityStore } from '#/state/approachPriorityStore';
import { useVehicleDemoStore } from '#/state/vehicleDemoStore';

describe('EditorHud', () => {
    beforeEach(() => {
        useLaneConnectorStore.getState().deactivate();
        useHudStore.setState({
            activeCategory: null,
            hoveredObject: null,
            isGlobalPanelCollapsed: true,
            lastToolByCategory: {},
            selectedObject: null,
        });
        useApproachPriorityStore.getState().deactivate();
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
            trafficControlMarkingEditMode: null,
            hoveredTrafficControlMarking: null,
            selectedTrafficControlMarkingApproach: null,
            isLongitudinalMarkingToolActive: false,
            longitudinalMarkingSettings:
                DEFAULT_LONGITUDINAL_MARKING_TOOL_SETTINGS,
            hoveredLongitudinalMarking: null,
            longitudinalMarkingAnchor: null,
            undoStack: [],
        });
    });

    it('opens the Lane Connector from Junctions', () => {
        render(<EditorHud />);
        fireEvent.click(screen.getByRole('button', { name: 'Junctions' }));
        expect(
            screen.getByText(
                'Tap or click an intersection on the map to select it.',
            ),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Lane Connector' }),
        ).toBeDisabled();
        act(() =>
            useHudStore.setState({
                selectedObject: {
                    category: 'junctions',
                    id: 'junction-a',
                    kind: 'junction',
                },
            }),
        );
        fireEvent.click(screen.getByRole('button', { name: 'Lane Connector' }));
        expect(useLaneConnectorStore.getState().isActive).toBe(true);
        expect(useLaneConnectorStore.getState().nodeId).toBe('junction-a');
        expect(useRoadEditorStore.getState().isLaneMovementToolActive).toBe(
            true,
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'Approach Priority' }),
        );
        expect(useLaneConnectorStore.getState().isActive).toBe(false);
        expect(useApproachPriorityStore.getState().nodeId).toBe('junction-a');

        fireEvent.click(screen.getByRole('button', { name: 'Traffic Lights' }));
        expect(useHudStore.getState().selectedObject).toMatchObject({
            id: 'junction-a',
            kind: 'junction',
        });
        expect(useHudStore.getState().lastToolByCategory.junctions).toBe(
            'traffic-lights',
        );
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

    it('upgrades existing roads until a road shape is selected', () => {
        render(<EditorHud />);
        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));
        fireEvent.click(
            screen.getByRole('button', { name: 'Upgrade existing road' }),
        );
        fireEvent.click(screen.getByRole('button', { name: /^Four-lane/ }));

        expect(useRoadEditorStore.getState()).toMatchObject({
            isRoadToolActive: true,
            isRoadUpgradeMode: true,
            selectedRoadProfile: 'four-lane',
        });
        fireEvent.click(
            screen.getByRole('button', { name: 'Straight construction' }),
        );
        expect(useRoadEditorStore.getState().isRoadUpgradeMode).toBe(false);
    });

    it('selects a turn lane tool in the upgrade mode only', () => {
        render(<EditorHud />);
        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));
        fireEvent.click(
            screen.getByRole('button', { name: 'Straight construction' }),
        );
        expect(
            screen.queryByRole('button', { name: 'Add left-turn lane' }),
        ).toBeNull();

        fireEvent.click(
            screen.getByRole('button', { name: 'Upgrade existing road' }),
        );
        fireEvent.click(
            screen.getByRole('button', { name: 'Add left-turn lane' }),
        );
        expect(useRoadEditorStore.getState().turnLaneEdit).toBe('left');

        fireEvent.click(screen.getByRole('button', { name: /^Four-lane/ }));
        expect(useRoadEditorStore.getState()).toMatchObject({
            isRoadUpgradeMode: true,
            turnLaneEdit: null,
        });
    });

    it('shows no selected road after Escape stops the road tool', () => {
        render(<EditorHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));
        const card = screen.getByRole('button', { name: 'Four-lane road' });
        fireEvent.click(card);
        expect(card).toHaveAttribute('aria-pressed', 'true');

        fireEvent.keyDown(window, { key: 'Escape' });
        expect(card).toHaveAttribute('aria-pressed', 'false');

        fireEvent.click(card);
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

    it.each([
        [
            'a pavement word',
            () =>
                useRoadEditorStore.getState().selectPavementWordEditMode({
                    action: 'place',
                    templateId: 'SLOW',
                }),
            () => useRoadEditorStore.getState().pavementWordEditMode === null,
        ],
        [
            'lane-use arrows',
            () => useRoadEditorStore.getState().selectLaneMovementTool(true),
            () => !useRoadEditorStore.getState().isLaneMovementToolActive,
        ],
    ])('uses Escape to stop editing %s', (_name, activate, isInactive) => {
        render(<EditorHud />);
        act(() => {
            useHudStore.getState().selectCategory('markings');
            activate();
        });
        expect(isInactive()).toBe(false);

        fireEvent.keyDown(window, { key: 'Escape' });

        expect(isInactive()).toBe(true);
        expect(useHudStore.getState().activeCategory).toBe('markings');
    });

    it('runs letter shortcuts in a Russian keyboard layout', () => {
        const undo = vi.fn();
        const redo = vi.fn();
        const original = useRoadEditorStore.getState();
        useRoadEditorStore.setState({ redo, undo });
        render(<EditorHud />);

        fireEvent.keyDown(window, { code: 'KeyZ', ctrlKey: true, key: 'я' });
        expect(undo).toHaveBeenCalledOnce();
        fireEvent.keyDown(window, { code: 'KeyY', ctrlKey: true, key: 'н' });
        fireEvent.keyDown(window, {
            code: 'KeyZ',
            ctrlKey: true,
            key: 'Я',
            shiftKey: true,
        });
        expect(redo).toHaveBeenCalledTimes(2);
        expect(undo).toHaveBeenCalledOnce();
        fireEvent.keyDown(window, { code: 'KeyR', key: 'к' });
        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(true);

        act(() =>
            useRoadEditorStore.setState({
                redo: original.redo,
                undo: original.undo,
            }),
        );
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

    it('offers STOP and YIELD markings in the markings catalogue with direct actions', () => {
        render(<EditorHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Markings' }));
        expect(
            screen.getByRole('button', { name: 'Crosswalk' }),
        ).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'STOP line' }));

        expect(
            useRoadEditorStore.getState().trafficControlMarkingEditMode,
        ).toEqual({ action: 'place', type: 'stop-line' });
        expect(
            screen.getByRole('heading', { name: 'STOP line' }),
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Move STOP line' }));
        expect(
            useRoadEditorStore.getState().trafficControlMarkingEditMode,
        ).toEqual({ action: 'move', type: 'stop-line' });
        expect(
            screen.getByText('Select a STOP line to move.'),
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'YIELD line' }));
        expect(
            screen.getByRole('button', {
                name: 'Restore automatic YIELD line',
            }),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('heading', { name: 'STOP line' }),
        ).not.toBeInTheDocument();
    });

    it('uses Escape to drop a picked-up marking before leaving the tool', () => {
        render(<EditorHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Markings' }));
        fireEvent.click(screen.getByRole('button', { name: 'YIELD line' }));
        act(() =>
            useRoadEditorStore.setState({
                selectedTrafficControlMarkingApproach: {
                    nodeId: 'junction',
                    segmentId: 'side',
                },
                trafficControlMarkingEditMode: {
                    action: 'move',
                    type: 'yield-line',
                },
            }),
        );

        fireEvent.keyDown(window, { key: 'Escape' });
        expect(
            useRoadEditorStore.getState().selectedTrafficControlMarkingApproach,
        ).toBeNull();
        expect(
            useRoadEditorStore.getState().trafficControlMarkingEditMode,
        ).not.toBeNull();

        fireEvent.keyDown(window, { key: 'Escape' });
        expect(
            useRoadEditorStore.getState().trafficControlMarkingEditMode,
        ).toBeNull();
        expect(useHudStore.getState().activeCategory).toBe('markings');
    });

    it('offers lane lines with pattern, scope, and orientation controls', () => {
        render(<EditorHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Markings' }));
        fireEvent.click(screen.getByRole('button', { name: 'Lane lines' }));

        expect(
            useRoadEditorStore.getState().isLongitudinalMarkingToolActive,
        ).toBe(true);
        expect(
            screen.queryByRole('button', { name: 'Solid stripe on the left' }),
        ).not.toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('button', { name: 'Solid and dashed line' }),
        );
        fireEvent.click(
            screen.getByRole('button', { name: 'Solid stripe on the left' }),
        );
        fireEvent.click(
            screen.getByRole('button', { name: 'Edit a section of the line' }),
        );

        expect(
            useRoadEditorStore.getState().longitudinalMarkingSettings,
        ).toEqual({
            choice: 'solid-dashed',
            scope: 'section',
            solidSide: 'right',
        });
        expect(
            screen.getByRole('button', { name: 'Automatic lines' }),
        ).toBeInTheDocument();
    });

    it('uses Escape to drop a section start before leaving the line tool', () => {
        render(<EditorHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Markings' }));
        fireEvent.click(screen.getByRole('button', { name: 'Lane lines' }));
        act(() =>
            useRoadEditorStore.setState({
                longitudinalMarkingAnchor: {
                    boundary: 'center',
                    distanceAlongSegment: 2,
                    offset: 0,
                    position: { x: 2, z: 0 },
                    role: 'opposing-direction-divider',
                    segmentId: 'road',
                    segmentLength: 10,
                },
            }),
        );

        fireEvent.keyDown(window, { key: 'Escape' });
        expect(
            useRoadEditorStore.getState().longitudinalMarkingAnchor,
        ).toBeNull();
        expect(
            useRoadEditorStore.getState().isLongitudinalMarkingToolActive,
        ).toBe(true);

        fireEvent.keyDown(window, { key: 'Escape' });
        expect(
            useRoadEditorStore.getState().isLongitudinalMarkingToolActive,
        ).toBe(false);
    });

    it('selects categories with number keys and controls the simulation with P', () => {
        useVehicleDemoStore.setState({
            status: 'running',
            trafficMode: 'automatic',
        });
        render(<EditorHud />);

        fireEvent.keyDown(window, { key: '4' });
        expect(useHudStore.getState().activeCategory).toBe('markings');
        fireEvent.keyDown(window, { key: '1', ctrlKey: true });
        expect(useHudStore.getState().activeCategory).toBe('markings');
        fireEvent.keyDown(window, { key: '4' });
        expect(useHudStore.getState().activeCategory).toBeNull();

        fireEvent.keyDown(window, { key: 'p' });
        expect(useVehicleDemoStore.getState().command.type).toBe('pause');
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
