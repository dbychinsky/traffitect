import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { ToolSettings } from '#/components/Hud/ToolSettings';
import { PERPENDICULAR_T_JUNCTION_NETWORK } from '#/roads/junctionRounding.fixture';
import { useApproachPriorityStore } from '#/state/approachPriorityStore';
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
                category="traffic-management"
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
