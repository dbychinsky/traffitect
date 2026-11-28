import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { createRoadNetwork } from '#/roads/network';
import { setTouchConstructionPoint } from '#/scene/input/fixedCrosshairPosition';
import { useCameraCommandStore } from '#/scene/camera/cameraCommandStore';
import { useConstructionInputStore } from '#/state/constructionInputStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { FixedConstructionCrosshair } from '#/components/Hud/FixedConstructionCrosshair';
import { MobileEditorControls } from '#/components/Hud/MobileEditorControls';
import { OffsetConstructionPointer } from '#/components/Hud/OffsetConstructionPointer';
import { useTouchPointerPresentationStore } from '#/state/touchPointerPresentationStore';
import { useTouchGestureStore } from '#/state/touchGestureStore';

describe('MobileEditorControls', () => {
    beforeEach(() => {
        useRoadEditorStore.setState({
            network: createRoadNetwork(),
            undoStack: [],
            redoStack: [],
            draft: null,
            isRoadToolActive: true,
            isRoadRemovalToolActive: false,
            selectedRoadProfile: 'two-lane',
            selectedRoadShape: 'straight',
        });
        useConstructionInputStore.setState({
            mode: 'offset-pointer',
            offsetDistance: 72,
        });
        useCameraCommandStore.setState({ command: null });
        useTouchPointerPresentationStore.setState({ screenPoint: null });
        useTouchGestureStore.setState({ isActive: false });
        setTouchConstructionPoint(null);
    });

    it('confirms the current effective touch point through the shared controller', () => {
        setTouchConstructionPoint({ x: 3, z: 4 });
        render(<MobileEditorControls />);

        fireEvent.click(screen.getByRole('button', { name: 'Confirm point' }));

        expect(useRoadEditorStore.getState().draft?.points).toEqual([
            { x: 3, z: 4 },
        ]);
    });

    it('requests camera operations without mutating editor state', () => {
        render(<MobileEditorControls />);

        fireEvent.click(
            screen.getByRole('button', { name: 'Toggle camera controls' }),
        );
        fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));

        expect(useCameraCommandStore.getState().command?.type).toBe('zoom-in');
        expect(useRoadEditorStore.getState().draft).toBeNull();
    });

    it('shows the fixed construction crosshair only for its experimental mode', () => {
        const rendered = render(<FixedConstructionCrosshair />);

        expect(
            screen.queryByTestId('fixed-construction-crosshair'),
        ).not.toBeInTheDocument();

        act(() => {
            useConstructionInputStore.getState().selectMode('fixed-crosshair');
        });

        expect(
            rendered.getByTestId('fixed-construction-crosshair'),
        ).toBeInTheDocument();
    });

    it('prevents touch mode changes while a gesture owns the pointer', () => {
        useTouchGestureStore.setState({ isActive: true });
        render(<MobileEditorControls />);

        expect(
            screen.queryByRole('button', { name: 'Offset pointer' }),
        ).not.toBeInTheDocument();
        fireEvent.click(
            screen.getByRole('button', {
                name: 'Toggle touch construction settings',
            }),
        );
        expect(
            screen.getByRole('button', { name: 'Offset pointer' }),
        ).toBeDisabled();
        expect(
            screen.getByRole('button', { name: 'Fixed crosshair' }),
        ).toBeDisabled();
    });

    it('shows the offset construction marker above an active touch pointer', () => {
        useTouchPointerPresentationStore.getState().setScreenPoint({
            x: 120,
            y: 180,
        });
        render(<OffsetConstructionPointer />);

        expect(
            screen.getByTestId('offset-construction-pointer'),
        ).toBeInTheDocument();
    });
});
