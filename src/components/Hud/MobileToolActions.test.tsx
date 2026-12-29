import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { MobileToolActions } from '#/components/Hud/MobileToolActions';
import { createRoadNetwork, findNearestRoadSegment } from '#/roads/network';
import { createHighwayNetwork } from '#/test/fixtures/highwayNetwork';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { useTouchPointerPresentationStore } from '#/state/touchPointerPresentationStore';
import { useVehicleRoutingStore } from '#/state/vehicleRoutingStore';
import { useLaneConnectorStore } from '#/state/laneConnectorStore';
import { useTouchGestureStore } from '#/state/touchGestureStore';

describe('MobileToolActions', () => {
    beforeEach(() => {
        useLaneConnectorStore.getState().deactivate();
        useTouchGestureStore.getState().setOwner('idle');
        useRoadEditorStore.setState({
            crosswalkEditMode: null,
            isLaneMovementToolActive: false,
            isLongitudinalMarkingToolActive: false,
            isRoadRemovalToolActive: false,
            network: createRoadNetwork(),
            trafficControlMarkingEditMode: null,
            trafficSignEditMode: null,
        });
        useTouchPointerPresentationStore.setState({ targetPoint: null });
        useVehicleRoutingStore.setState({ selectionMode: 'none' });
    });

    it('does not require a HUD confirmation for lane connector selection', () => {
        useRoadEditorStore.setState({
            network: {
                nodes: [
                    { id: 'west', point: { x: -10, z: 0 } },
                    { id: 'center', point: { x: 0, z: 0 } },
                    { id: 'east', point: { x: 10, z: 0 } },
                    { id: 'north', point: { x: 0, z: 10 } },
                ],
                segments: [
                    {
                        id: 'west-road',
                        startNodeId: 'west',
                        endNodeId: 'center',
                        profile: 'four-lane',
                    },
                    {
                        id: 'east-road',
                        startNodeId: 'center',
                        endNodeId: 'east',
                        profile: 'four-lane',
                    },
                    {
                        id: 'north-road',
                        startNodeId: 'center',
                        endNodeId: 'north',
                        profile: 'four-lane',
                    },
                ],
            },
            pavementWordEditMode: null,
            selectedLaneMovementOwner: null,
        });
        useRoadEditorStore.getState().selectLaneMovementTool(true);
        useLaneConnectorStore.getState().activate();
        useTouchPointerPresentationStore
            .getState()
            .setTargetPoint({ x: 0, z: 0 });
        render(<MobileToolActions />);
        expect(
            screen.queryByRole('button', { name: 'Select junction' }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: 'Select lane' }),
        ).not.toBeInTheDocument();
        expect(useLaneConnectorStore.getState().nodeId).toBeNull();
        useLaneConnectorStore.getState().deactivate();
    });

    it('requires an explicit placement confirmation for traffic signs', () => {
        useRoadEditorStore.getState().selectTrafficSignMode('stop');
        render(<MobileToolActions />);

        expect(
            screen.getByRole('button', { name: 'Place STOP sign' }),
        ).toBeDisabled();
        expect(
            screen.getByText('Position a valid road approach'),
        ).toBeInTheDocument();
    });

    it('keeps road removal inactive until a road section is targeted', () => {
        useRoadEditorStore.getState().selectRoadRemovalTool();
        render(<MobileToolActions />);

        expect(
            screen.getByRole('button', { name: 'Remove road' }),
        ).toBeDisabled();
    });

    it('sets the speed limit of the targeted road, which Undo restores', () => {
        const network = createHighwayNetwork();
        useRoadEditorStore.setState({ network, redoStack: [], undoStack: [] });
        useRoadEditorStore.getState().selectSpeedLimitTool(40);
        render(<MobileToolActions />);
        const button = screen.getByRole('button', { name: 'Set speed limit' });
        expect(button).toBeDisabled();

        const point = { x: 0, z: -10 };
        act(() => {
            useTouchPointerPresentationStore.getState().setTargetPoint(point);
            useRoadEditorStore
                .getState()
                .setHoveredRoadSegment(findNearestRoadSegment(network, point));
        });
        fireEvent.click(button);
        const readLimit = () =>
            useRoadEditorStore.getState().network.segments[0].speedLimit;

        expect(readLimit()).toBe(40);
        // The same limit again is no edit.
        fireEvent.click(button);
        expect(useRoadEditorStore.getState().undoStack).toHaveLength(1);
        useRoadEditorStore.getState().undo();
        expect(readLimit()).toBeUndefined();
    });

    it('keeps an unfinished longitudinal section action explicit', () => {
        useRoadEditorStore.getState().selectLongitudinalMarkingTool(true);
        useRoadEditorStore.getState().updateLongitudinalMarkingSettings({
            scope: 'section',
        });
        render(<MobileToolActions />);

        const applyButton: HTMLButtonElement = screen.getByRole('button', {
            name: 'Set section start',
        });
        expect(applyButton).toBeDisabled();
        fireEvent.click(applyButton);

        expect(
            useRoadEditorStore.getState().isLongitudinalMarkingToolActive,
        ).toBe(true);
    });
});
