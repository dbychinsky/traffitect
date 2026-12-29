import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorHud } from '#/components/Hud/EditorHud';
import {
    getHudTools,
    getRoadProfileForHudTool,
    getHudToolIcon,
    HUD_TOOLS,
} from '#/components/Hud/editorToolRegistry';
import { MobileHud } from '#/components/Hud/MobileHud';
import { RoadEditNotice } from '#/components/Hud/RoadEditNotice';
import { ToolSettings } from '#/components/Hud/ToolSettings';
import { MapFileControls } from '#/components/MapFileControls';
import {
    createStraightAsymmetricNetwork,
    createAsymmetricTJunctionNetwork,
} from '#/roads/asymmetricNetwork.fixture';
import { createRoadNetwork } from '#/roads/network';
import { useApproachPriorityStore } from '#/state/approachPriorityStore';
import { useHudStore } from '#/state/hudStore';
import { useLaneConnectorStore } from '#/state/laneConnectorStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';

function resetStores(): void {
    useLaneConnectorStore.getState().deactivate();
    useApproachPriorityStore.getState().deactivate();
    useHudStore.setState({
        activeCategory: null,
        hoveredObject: null,
        isGlobalPanelCollapsed: true,
        lastToolByCategory: {},
        selectedObject: null,
    });
    useRoadEditorStore.setState({
        draft: null,
        isRoadRemovalToolActive: false,
        isRoadToolActive: false,
        network: createRoadNetwork(),
        redoStack: [],
        roadEditNotice: null,
        selectedRoadProfile: 'two-lane',
        selectedRoadShape: 'straight',
        undoStack: [],
    });
}

describe('asymmetric road catalogue entries', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it('adds two asymmetric families to the Roads category without a new category', () => {
        const roadTools = getHudTools('roads');

        expect(roadTools.map((tool) => tool.label)).toEqual([
            'One-lane road',
            'Two-lane road',
            'Four-lane road',
            'Highway',
            'Three-lane road 1+2',
            'Five-lane road 2+3',
        ]);
        expect(new Set(HUD_TOOLS.map((tool) => tool.category))).toEqual(
            new Set([
                'junctions',
                'roads',
                'markings',
                'signs',
                'demolition',
                'service',
            ]),
        );
    });

    it('hides the asymmetric families outside development builds', () => {
        vi.stubEnv('DEV', false);

        expect(getHudTools('roads').map((tool) => tool.id)).toEqual([
            'road-one-lane',
            'road-two-lane',
            'road-four-lane',
            'road-highway',
        ]);
    });

    it.each([
        ['road-asymmetric-three-lane', 'asymmetric-1-forward-2-backward'],
        ['road-asymmetric-five-lane', 'asymmetric-2-forward-3-backward'],
    ] as const)(
        'resolves %s to its default orientation from a balanced profile',
        (tool, profile) => {
            expect(getRoadProfileForHudTool('two-lane', tool)).toBe(profile);
            expect(getRoadProfileForHudTool('one-way-two-lane', tool)).toBe(
                profile,
            );
        },
    );

    it('keeps the reversed orientation when switching between asymmetric families', () => {
        expect(
            getRoadProfileForHudTool(
                'asymmetric-2-forward-1-backward',
                'road-asymmetric-five-lane',
            ),
        ).toBe('asymmetric-3-forward-2-backward');
        expect(
            getRoadProfileForHudTool(
                'asymmetric-3-forward-2-backward',
                'road-asymmetric-three-lane',
            ),
        ).toBe('asymmetric-2-forward-1-backward');
    });

    it('does not change how the balanced road tools resolve', () => {
        expect(getRoadProfileForHudTool('two-lane', 'road-four-lane')).toBe(
            'four-lane',
        );
        expect(
            getRoadProfileForHudTool('one-way-two-lane', 'road-four-lane'),
        ).toBe('one-way-four-lane');
        expect(
            getRoadProfileForHudTool(
                'asymmetric-2-forward-1-backward',
                'road-two-lane',
            ),
        ).toBe('two-lane');
        expect(getRoadProfileForHudTool('four-lane', 'road-one-lane')).toBe(
            'one-way-one-lane',
        );
    });

    it('resolves the highway and does not keep its direction afterwards', () => {
        expect(getRoadProfileForHudTool('two-lane', 'road-highway')).toBe(
            'highway',
        );
        expect(getRoadProfileForHudTool('highway', 'road-four-lane')).toBe(
            'four-lane',
        );
    });

    it('shows the directional lane counts in the card icon', () => {
        const three = HUD_TOOLS.find(
            (tool) => tool.id === 'road-asymmetric-three-lane',
        )!;
        const five = HUD_TOOLS.find(
            (tool) => tool.id === 'road-asymmetric-five-lane',
        )!;

        expect(getHudToolIcon(three, 'two-lane')).toBe('asymmetric-1-2');
        expect(getHudToolIcon(five, 'two-lane')).toBe('asymmetric-2-3');
        expect(getHudToolIcon(three, 'asymmetric-2-forward-1-backward')).toBe(
            'asymmetric-2-1',
        );
        expect(getHudToolIcon(five, 'asymmetric-3-forward-2-backward')).toBe(
            'asymmetric-3-2',
        );
    });
});

describe('asymmetric road controls on the desktop HUD', () => {
    beforeEach(resetStores);

    it('selects the road family from the existing Roads catalogue', () => {
        render(<EditorHud />);
        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));
        fireEvent.click(
            screen.getByRole('button', { name: 'Five-lane road 2+3' }),
        );

        const editor = useRoadEditorStore.getState();

        expect(editor.selectedRoadProfile).toBe(
            'asymmetric-2-forward-3-backward',
        );
        expect(editor.isRoadToolActive).toBe(true);
        expect(
            screen.getByRole('button', { name: 'Five-lane road 2+3' }),
        ).toHaveAttribute('aria-pressed', 'true');
    });

    it('shows the reverse control only for an asymmetric profile', () => {
        render(<ToolSettings category="roads" selectedTool="road-two-lane" />);

        expect(
            screen.queryByRole('button', { name: 'Reverse asymmetry' }),
        ).not.toBeInTheDocument();
    });

    it('reverses the orientation, updates the counts and keeps committed roads unchanged', () => {
        const committed = createStraightAsymmetricNetwork(
            'asymmetric-1-forward-2-backward',
        );

        useRoadEditorStore.setState({
            network: committed,
            selectedRoadProfile: 'asymmetric-1-forward-2-backward',
        });
        render(
            <ToolSettings
                category="roads"
                selectedTool="road-asymmetric-three-lane"
            />,
        );

        expect(screen.getByText('Forward 1 · Backward 2')).toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('button', { name: 'Reverse asymmetry' }),
        );

        expect(screen.getByText('Forward 2 · Backward 1')).toBeInTheDocument();
        expect(useRoadEditorStore.getState().selectedRoadProfile).toBe(
            'asymmetric-2-forward-1-backward',
        );
        expect(useRoadEditorStore.getState().network).toBe(committed);

        fireEvent.click(
            screen.getByRole('button', { name: 'Reverse asymmetry' }),
        );

        expect(useRoadEditorStore.getState().selectedRoadProfile).toBe(
            'asymmetric-1-forward-2-backward',
        );
    });

    it('disables the one-way control for an asymmetric profile', () => {
        useRoadEditorStore.setState({
            selectedRoadProfile: 'asymmetric-2-forward-3-backward',
        });
        render(
            <ToolSettings
                category="roads"
                selectedTool="road-asymmetric-five-lane"
            />,
        );

        const oneWay = screen.getByRole('button', { name: 'One-way road' });

        expect(oneWay).toBeDisabled();
        fireEvent.click(oneWay);
        expect(useRoadEditorStore.getState().selectedRoadProfile).toBe(
            'asymmetric-2-forward-3-backward',
        );
    });

    it('keeps the orientation when the construction shape changes', () => {
        useRoadEditorStore.setState({
            selectedRoadProfile: 'asymmetric-3-forward-2-backward',
        });
        render(
            <ToolSettings
                category="roads"
                selectedTool="road-asymmetric-five-lane"
            />,
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'Curved construction' }),
        );

        expect(useRoadEditorStore.getState().selectedRoadShape).toBe('curved');
        expect(useRoadEditorStore.getState().selectedRoadProfile).toBe(
            'asymmetric-3-forward-2-backward',
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'Straight construction' }),
        );

        expect(useRoadEditorStore.getState().selectedRoadProfile).toBe(
            'asymmetric-3-forward-2-backward',
        );
    });
});

describe('asymmetric road controls on the mobile HUD', () => {
    beforeEach(resetStores);

    it('offers the same families and the reverse control in the mobile layout', () => {
        render(<MobileHud />);
        fireEvent.click(screen.getByRole('button', { name: 'Roads' }));
        fireEvent.click(
            screen.getByRole('button', { name: 'Three-lane road 1+2' }),
        );

        expect(useRoadEditorStore.getState().selectedRoadProfile).toBe(
            'asymmetric-1-forward-2-backward',
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'Expand tool settings' }),
        );
        fireEvent.click(
            screen.getByRole('button', { name: 'Reverse asymmetry' }),
        );

        expect(useRoadEditorStore.getState().selectedRoadProfile).toBe(
            'asymmetric-2-forward-1-backward',
        );
        expect(screen.getByText('Forward 2 · Backward 1')).toBeInTheDocument();
    });
});

describe('road edit notice', () => {
    beforeEach(() => {
        resetStores();
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('explains a rejected road preview in both layouts', () => {
        useRoadEditorStore.setState({
            draft: {
                points: [{ x: 0, z: 0 }],
                previewPoint: { x: 5, z: 0 },
                previewValidation: {
                    isValid: false,
                    reason: 'unsupported-profile-geometry',
                },
                profile: 'two-lane',
                startNodeId: null,
            },
        });

        const { unmount } = render(<RoadEditNotice layout="desktop" />);

        expect(screen.getByRole('status')).toHaveTextContent(
            'Unsupported geometry',
        );
        unmount();
        render(<RoadEditNotice layout="mobile" />);
        expect(screen.getByRole('status')).toHaveTextContent(
            'Unsupported geometry',
        );
    });

    it('shows a removal notice and dismisses it after a delay', () => {
        render(<RoadEditNotice layout="desktop" />);
        expect(screen.queryByRole('status')).not.toBeInTheDocument();

        act(() => {
            useRoadEditorStore.setState({ roadEditNotice: 'Cannot remove.' });
        });
        expect(screen.getByRole('status')).toHaveTextContent('Cannot remove.');

        act(() => {
            vi.advanceTimersByTime(7000);
        });
        expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });
});

describe('asymmetric network import in the development workflow', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    beforeEach(() => {
        useRoadEditorStore.setState({
            network: createRoadNetwork(),
            redoStack: [],
            undoStack: [],
        });
    });

    function importJson(json: string): void {
        render(<MapFileControls />);
        fireEvent.change(screen.getByLabelText('Map file'), {
            target: { files: [new File([json], 'roads.json')] },
        });
    }

    it('loads an asymmetric network when the development tools are enabled', async () => {
        const network = createAsymmetricTJunctionNetwork();

        importJson(JSON.stringify(network));

        await waitFor(() =>
            expect(useRoadEditorStore.getState().network).toEqual(network),
        );
    });

    it('keeps rejecting asymmetric profiles in a production build', async () => {
        vi.stubEnv('DEV', false);
        importJson(
            JSON.stringify(
                createStraightAsymmetricNetwork(
                    'asymmetric-2-forward-3-backward',
                ),
            ),
        );

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'cannot be imported yet',
        );
        expect(useRoadEditorStore.getState().network.segments).toEqual([]);
    });
});
