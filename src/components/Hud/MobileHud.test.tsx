import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import { NORTH_VILLAGE } from '#/test/fixtures/northVillage';
import { createRoadNetwork } from '#/roads/network';
import { PERPENDICULAR_T_JUNCTION_NETWORK } from '#/roads/junctionRounding.fixture';
import {
    getTouchConstructionPoint,
    setTouchConstructionPoint,
} from '#/scene/input/fixedCrosshairPosition';
import { MobileHud } from '#/components/Hud/MobileHud';
import { useHudStore } from '#/state/hudStore';
import { useHudWindowStore } from '#/state/hudWindowStore';
import { useInterfaceLayoutStore } from '#/state/interfaceLayoutStore';
import { useLaneConnectorStore } from '#/state/laneConnectorStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { useApproachPriorityStore } from '#/state/approachPriorityStore';
import { useVehicleRoutingStore } from '#/state/vehicleRoutingStore';
import { useTouchPointerPresentationStore } from '#/state/touchPointerPresentationStore';

describe('MobileHud', () => {
    beforeEach(() => {
        useInterfaceLayoutStore.setState({ preference: 'mobile' });
        useHudWindowStore.setState({ layouts: {} });
        useHudStore.setState({
            activeCategory: null,
            hoveredObject: null,
            lastToolByCategory: {},
            selectedObject: null,
        });
        useLaneConnectorStore.getState().deactivate();
        useApproachPriorityStore.getState().deactivate();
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
        setTouchConstructionPoint(null);
        useTouchPointerPresentationStore.setState({ targetPoint: null });
    });

    it('shows categories and compact history controls while idle', () => {
        render(<MobileHud />);

        const categoryNavigation = screen.getByRole('navigation', {
            name: 'Editor tool categories',
        });
        expect(categoryNavigation).toHaveTextContent(
            'RoadsJunctionsSignsMarkingsRemoveServiceOptions',
        );
        expect(
            screen.getByRole('group', { name: 'History controls' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Toggle camera controls' }),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('region', { name: 'Camera' }),
        ).not.toBeInTheDocument();
    });

    it('shows approach controls in the bottom dock after selecting an approach', () => {
        useRoadEditorStore.setState({
            network: PERPENDICULAR_T_JUNCTION_NETWORK,
        });
        useHudStore.setState({
            activeCategory: 'junctions',
            lastToolByCategory: {
                junctions: 'approach-priority',
            },
        });
        useApproachPriorityStore.setState({
            isActive: true,
            nodeId: 'junction',
            segmentId: 'main-west',
        });

        render(<MobileHud />);

        expect(
            screen.getByRole('button', { name: 'Set Auto control' }),
        ).toBeInTheDocument();
        expect(screen.getByText(/Approach selected/)).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Set STOP control' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Set YIELD control' }),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: 'Expand tool settings' }),
        ).not.toBeInTheDocument();
        expect(
            screen.getByRole('button', {
                name: 'Hide automatic lane-use signs',
            }),
        ).toBeInTheDocument();
    });

    it('hides and restores lane-use signs from the mobile approach controls', () => {
        useRoadEditorStore.setState({
            network: PERPENDICULAR_T_JUNCTION_NETWORK,
        });
        useHudStore.setState({
            activeCategory: 'junctions',
            lastToolByCategory: {
                junctions: 'approach-priority',
            },
        });
        useApproachPriorityStore.setState({
            isActive: true,
            nodeId: 'junction',
            segmentId: 'main-west',
        });
        render(<MobileHud />);

        fireEvent.click(
            screen.getByRole('button', {
                name: 'Hide automatic lane-use signs',
            }),
        );
        expect(
            useRoadEditorStore.getState().network.markingConfiguration
                ?.laneUseControlSigns,
        ).toEqual([
            { mode: 'hidden', nodeId: 'junction', segmentId: 'main-west' },
        ]);
        fireEvent.click(
            screen.getByRole('button', {
                name: 'Restore automatic lane-use signs',
            }),
        );
        expect(
            useRoadEditorStore.getState().network.markingConfiguration
                ?.laneUseControlSigns,
        ).toBeUndefined();
    });

    it('collapses the category and catalogue after selecting a road profile', () => {
        render(<MobileHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));
        expect(screen.getByLabelText('Roads catalogue')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Two-lane road' }));

        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(true);
        expect(
            screen.queryByLabelText('Roads catalogue'),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('navigation', {
                name: 'Editor tool categories',
            }),
        ).not.toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Expand tool settings' }),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('group', { name: 'Road shape' }),
        ).not.toBeInTheDocument();
    });

    it('expands and collapses road settings without changing the draft or target', () => {
        render(<MobileHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));
        fireEvent.click(screen.getByRole('button', { name: 'Two-lane road' }));
        setTouchConstructionPoint({ x: 4, z: 6 });
        fireEvent.click(screen.getByRole('button', { name: 'Set start' }));
        const existingDraft = useRoadEditorStore.getState().draft;
        const existingTouchPoint = getTouchConstructionPoint();
        const existingTarget =
            useTouchPointerPresentationStore.getState().targetPoint;

        fireEvent.click(
            screen.getByRole('button', { name: 'Expand tool settings' }),
        );
        expect(
            screen.getByRole('group', { name: 'Road shape' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('group', { name: 'Road direction' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'One-way road' }),
        ).toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('button', { name: 'Collapse tool settings' }),
        );
        expect(useRoadEditorStore.getState().draft).toBe(existingDraft);
        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(true);
        expect(getTouchConstructionPoint()).toEqual(existingTouchPoint);
        expect(useTouchPointerPresentationStore.getState().targetPoint).toBe(
            existingTarget,
        );
        expect(
            screen.getByRole('button', { name: 'Build road' }),
        ).toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('button', { name: 'Return to tool selection' }),
        );
        expect(useRoadEditorStore.getState().draft).toBe(existingDraft);
        expect(screen.getByLabelText('Roads catalogue')).toBeInTheDocument();
        expect(
            screen.queryByRole('region', { name: 'Road construction actions' }),
        ).not.toBeInTheDocument();
    });

    it('cancels the road construction draft from its contextual action', () => {
        render(<MobileHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));
        fireEvent.click(screen.getByRole('button', { name: 'Two-lane road' }));
        setTouchConstructionPoint({ x: 4, z: 6 });
        fireEvent.click(screen.getByRole('button', { name: 'Set start' }));
        expect(useRoadEditorStore.getState().draft).not.toBeNull();

        fireEvent.click(
            screen.getByRole('button', { name: 'Cancel construction' }),
        );

        expect(useRoadEditorStore.getState().draft).toBeNull();
    });

    it('keeps one-way selection available in expanded settings', () => {
        render(<MobileHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));
        fireEvent.click(screen.getByRole('button', { name: 'Two-lane road' }));
        fireEvent.click(
            screen.getByRole('button', { name: 'Expand tool settings' }),
        );
        fireEvent.click(screen.getByRole('button', { name: 'One-way road' }));

        expect(useRoadEditorStore.getState().selectedRoadProfile).toBe(
            'one-way-two-lane',
        );
        expect(
            screen.getByRole('button', { name: 'One-way road' }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(useRoadEditorStore.getState().isRoadToolActive).toBe(true);
    });

    it('keeps lane connector active while its settings are expanded and collapsed', () => {
        useHudStore.setState({
            selectedObject: {
                category: 'junctions',
                id: 'junction-a',
                kind: 'junction',
            },
        });
        render(<MobileHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Junctions' }));
        fireEvent.click(screen.getByRole('button', { name: 'Lane Connector' }));
        fireEvent.click(
            screen.getByRole('button', { name: 'Expand tool settings' }),
        );

        expect(
            screen.getByRole('region', { name: 'Lane Connector settings' }),
        ).toBeInTheDocument();
        expect(useLaneConnectorStore.getState().isActive).toBe(true);

        fireEvent.click(
            screen.getByRole('button', { name: 'Collapse tool settings' }),
        );
        expect(useLaneConnectorStore.getState().isActive).toBe(true);
    });

    it('opens traffic light setup immediately after selecting the tool', () => {
        useHudStore.setState({
            selectedObject: {
                category: 'junctions',
                id: 'junction',
                kind: 'junction',
            },
        });
        render(<MobileHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Junctions' }));
        fireEvent.click(screen.getByRole('button', { name: 'Traffic Lights' }));

        expect(
            screen.getByRole('button', {
                name: 'Install traffic lights',
            }),
        ).toBeInTheDocument();
    });

    it('keeps marking actions and settings available as contextual controls', () => {
        render(<MobileHud />);

        fireEvent.click(screen.getByRole('button', { name: 'Markings' }));
        fireEvent.click(screen.getByRole('button', { name: 'Lane lines' }));
        expect(
            screen.getByRole('button', { name: 'Apply marking' }),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('region', { name: 'Lane lines settings' }),
        ).not.toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('button', { name: 'Expand tool settings' }),
        );
        expect(
            screen.getByRole('region', { name: 'Lane lines settings' }),
        ).toBeInTheDocument();
    });

    it.each([
        ['without a tool', () => undefined],
        [
            'while the road tool is active',
            () => {
                useHudStore.getState().selectTool('roads', 'road-two-lane');
                useRoadEditorStore.getState().activateRoadTool();
            },
        ],
    ])('confirms a manual route start %s', (_name, prepare) => {
        prepare();
        useRoadEditorStore.setState({
            network: PERPENDICULAR_T_JUNCTION_NETWORK,
        });
        useVehicleRoutingStore.getState().setSelectionMode('start');
        useTouchPointerPresentationStore.setState({
            targetPoint: PERPENDICULAR_T_JUNCTION_NETWORK.nodes[0].point,
        });
        render(<MobileHud />);

        fireEvent.click(
            screen.getByRole('button', { name: 'Confirm route start' }),
        );

        const { selectionMode, slots } = useVehicleRoutingStore.getState();
        expect(selectionMode).toBe('none');
        expect(slots.a.start).not.toBeNull();
        useVehicleRoutingStore.getState().clearRoute();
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

    it('shows traffic controls instead of history and camera controls', () => {
        render(<MobileHud />);

        fireEvent.click(
            screen.getByRole('button', { name: 'Open traffic controls' }),
        );

        expect(
            screen.getByRole('region', { name: 'Traffic' }),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('group', { name: 'History controls' }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: 'Toggle camera controls' }),
        ).not.toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('button', { name: 'Close traffic controls' }),
        );
        expect(
            screen.queryByRole('region', { name: 'Traffic' }),
        ).not.toBeInTheDocument();
        expect(
            screen.getByRole('group', { name: 'History controls' }),
        ).toBeInTheDocument();
    });

    it('shows one overlay at a time and always opens it expanded', () => {
        render(<MobileHud />);

        fireEvent.click(
            screen.getByRole('button', { name: 'Open traffic statistics' }),
        );
        fireEvent.click(
            screen.getByRole('button', { name: 'Collapse Traffic statistics' }),
        );
        expect(screen.queryByText('Average trip time')).not.toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('button', { name: 'Open traffic controls' }),
        );
        expect(
            screen.queryByRole('region', { name: 'Traffic statistics' }),
        ).not.toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('button', { name: 'Open traffic statistics' }),
        );
        expect(screen.getByText('Average trip time')).toBeInTheDocument();
    });

    it('offers traffic demand only in a scenario', () => {
        render(<MobileHud />);
        expect(
            screen.queryByRole('button', { name: 'Open traffic demand' }),
        ).not.toBeInTheDocument();

        act(() => useGameModeStore.getState().loadScenario(NORTH_VILLAGE));
        fireEvent.click(
            screen.getByRole('button', { name: 'Open traffic demand' }),
        );
        expect(
            screen.getByRole('region', { name: 'Traffic demand' }),
        ).toBeInTheDocument();
        act(() => useGameModeStore.getState().returnToSandbox());
    });
});
