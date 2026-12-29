import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { ToolSettings } from '#/components/Hud/ToolSettings';
import { PERPENDICULAR_T_JUNCTION_NETWORK } from '#/roads/junctionRounding.fixture';
import { useApproachPriorityStore } from '#/state/approachPriorityStore';
import { createHighwayNetwork } from '#/test/fixtures/highwayNetwork';
import { useRoadEditorStore } from '#/state/roadEditorStore';

describe('lane-use sign presentation controls', () => {
    beforeEach(() => {
        useRoadEditorStore.setState({
            network: PERPENDICULAR_T_JUNCTION_NETWORK,
            redoStack: [],
            undoStack: [],
        });
        useApproachPriorityStore.setState({
            isActive: true,
            nodeId: 'junction',
            segmentId: 'main-west',
        });
    });

    it('exposes Auto and Hidden controls in the desktop signs workflow', () => {
        render(
            <ToolSettings
                category="junctions"
                selectedTool="approach-priority"
            />,
        );

        fireEvent.click(
            screen.getByRole('button', {
                name: 'Hide automatic lane-use signs',
            }),
        );
        expect(
            useRoadEditorStore.getState().network.markingConfiguration
                ?.laneUseControlSigns,
        ).toHaveLength(1);
        expect(useRoadEditorStore.getState().undoStack).toHaveLength(1);
        useRoadEditorStore.getState().undo();
        expect(
            useRoadEditorStore.getState().network.markingConfiguration
                ?.laneUseControlSigns,
        ).toBeUndefined();
        useRoadEditorStore.getState().redo();
        expect(
            useRoadEditorStore.getState().network.markingConfiguration
                ?.laneUseControlSigns,
        ).toHaveLength(1);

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
});

describe('speed limit tool', () => {
    beforeEach(() => {
        useRoadEditorStore.setState({
            hoveredRoadSegment: null,
            network: createHighwayNetwork(),
            redoStack: [],
            undoStack: [],
        });
        useRoadEditorStore.getState().selectSpeedLimitTool(null);
    });

    it('chooses a limit in steps of five and shows the limit of a road', () => {
        render(
            <ToolSettings category="signs" selectedTool="sign-speed-limit" />,
        );
        const output = screen.getByRole('status', {
            name: 'Selected speed limit',
        });

        expect(output).toHaveTextContent('Road type');
        fireEvent.click(
            screen.getByRole('button', { name: 'Raise speed limit' }),
        );
        expect(output).toHaveTextContent('30 mph');
        fireEvent.click(
            screen.getByRole('button', { name: 'Lower speed limit' }),
        );
        expect(output).toHaveTextContent('25 mph');

        act(() =>
            useRoadEditorStore.getState().setHoveredRoadSegment({
                distance: 0,
                point: { x: 0, z: -10 },
                progress: 0.5,
                segmentId: 'highway-1',
            }),
        );
        expect(screen.getByText('This road: 55 mph.')).toBeInTheDocument();
    });

    it('stops at the lowest and the highest limit', () => {
        useRoadEditorStore.getState().selectSpeedLimitTool(15);
        const { rerender } = render(
            <ToolSettings category="signs" selectedTool="sign-speed-limit" />,
        );
        expect(
            screen.getByRole('button', { name: 'Lower speed limit' }),
        ).toBeDisabled();

        act(() => useRoadEditorStore.getState().selectSpeedLimitTool(70));
        rerender(
            <ToolSettings category="signs" selectedTool="sign-speed-limit" />,
        );
        expect(
            screen.getByRole('button', { name: 'Raise speed limit' }),
        ).toBeDisabled();
    });
});

describe('highway settings', () => {
    it('keeps the only direction mode of a highway', () => {
        useRoadEditorStore.getState().selectRoadTool('highway', 'straight');
        render(<ToolSettings category="roads" selectedTool="road-highway" />);

        expect(
            screen.getByRole('button', { name: 'Two-way road' }),
        ).toBeDisabled();
        expect(
            screen.getByRole('button', { name: 'One-way road' }),
        ).toBeDisabled();
        useRoadEditorStore.getState().toggleOneWayRoad();
        expect(useRoadEditorStore.getState().selectedRoadProfile).toBe(
            'highway',
        );
    });
});
