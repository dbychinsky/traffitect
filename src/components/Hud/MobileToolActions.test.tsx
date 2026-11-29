import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { MobileToolActions } from '#/components/Hud/MobileToolActions';
import { createRoadNetwork } from '#/roads/network';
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

    it('requires confirmation and blocks junction selection during camera gestures', () => {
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
        useTouchGestureStore.getState().setOwner('multi-camera');
        render(<MobileToolActions />);
        const select = screen.getByRole('button', { name: 'Select junction' });
        expect(select).toBeDisabled();
        fireEvent.click(select);
        expect(useLaneConnectorStore.getState().nodeId).toBeNull();
        act(() => useTouchGestureStore.getState().setOwner('idle'));
        expect(select).toBeEnabled();
        fireEvent.click(select);
        expect(useLaneConnectorStore.getState().nodeId).toBe('center');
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
