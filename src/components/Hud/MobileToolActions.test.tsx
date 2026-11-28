import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { MobileToolActions } from '#/components/Hud/MobileToolActions';
import { createRoadNetwork } from '#/roads/network';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { useTouchPointerPresentationStore } from '#/state/touchPointerPresentationStore';
import { useVehicleRoutingStore } from '#/state/vehicleRoutingStore';

describe('MobileToolActions', () => {
    beforeEach(() => {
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
