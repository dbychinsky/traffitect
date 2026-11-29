import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoadNetwork } from '#/roads/network';
import { setTouchConstructionPoint } from '#/scene/input/fixedCrosshairPosition';
import { useCameraCommandStore } from '#/scene/camera/cameraCommandStore';
import { useConstructionInputStore } from '#/state/constructionInputStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { FixedConstructionCrosshair } from '#/components/Hud/FixedConstructionCrosshair';
import { MobileConstructionActions } from '#/components/Hud/MobileConstructionActions';
import { MobileEditorControls } from '#/components/Hud/MobileEditorControls';
import { MobileOptionsPanel } from '#/components/Hud/MobileOptionsPanel';
import { useTouchPointerPresentationStore } from '#/state/touchPointerPresentationStore';
import { useTouchGestureStore } from '#/state/touchGestureStore';
import { useHudWindowStore } from '#/state/hudWindowStore';
import { useLaneConnectorStore } from '#/state/laneConnectorStore';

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
        useLaneConnectorStore.getState().deactivate();
        useConstructionInputStore.setState({
            mode: 'fixed-crosshair',
            offsetDistance: 72,
        });
        useCameraCommandStore.setState({ command: null });
        useTouchPointerPresentationStore.setState({ screenPoint: null });
        useTouchGestureStore.setState({ isActive: false });
        useHudWindowStore.setState({ layouts: {} });
        setTouchConstructionPoint(null);
    });

    it('confirms the current effective touch point through the shared controller', () => {
        setTouchConstructionPoint({ x: 3, z: 4 });
        render(<MobileConstructionActions />);

        fireEvent.click(screen.getByRole('button', { name: 'Set start' }));

        expect(useRoadEditorStore.getState().draft?.points).toEqual([
            { x: 3, z: 4 },
        ]);
        expect(
            screen.queryByRole('button', { name: 'Finish construction' }),
        ).not.toBeInTheDocument();
    });

    it('starts at the map center when a touch target is not ready', () => {
        render(<MobileConstructionActions />);

        const startButton: HTMLButtonElement = screen.getByRole('button', {
            name: 'Set start',
        });
        expect(startButton).toBeEnabled();
        fireEvent.click(startButton);

        expect(useRoadEditorStore.getState().draft?.points).toEqual([
            { x: 0, z: 0 },
        ]);
    });

    it('uses Set start and Build road stages for a straight road', () => {
        setTouchConstructionPoint({ x: 0, z: 0 });
        const rendered = render(<MobileConstructionActions />);

        expect(screen.getByRole('button', { name: 'Set start' })).toBeEnabled();
        fireEvent.click(screen.getByRole('button', { name: 'Set start' }));
        act(() => {
            setTouchConstructionPoint({ x: 5, z: 0 });
            useRoadEditorStore.getState().updateRoadPreview({ x: 5, z: 0 });
        });

        expect(
            rendered.getByRole('button', { name: 'Build road' }),
        ).toBeEnabled();
    });

    it('enables Set direction for a non-zero curved preview', () => {
        useRoadEditorStore.setState({ selectedRoadShape: 'curved' });
        const roadEditor = useRoadEditorStore.getState();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.updateRoadPreview({ x: 5, z: 0 });
        render(<MobileConstructionActions />);

        expect(
            screen.getByRole('button', { name: 'Set direction' }),
        ).toBeEnabled();
    });

    it('returns to the preceding curved construction stage', () => {
        useRoadEditorStore.setState({ selectedRoadShape: 'curved' });
        const roadEditor = useRoadEditorStore.getState();
        roadEditor.placeRoadPoint({ x: 0, z: 0 });
        roadEditor.placeRoadPoint({ x: 4, z: 2 });
        render(<MobileConstructionActions />);

        fireEvent.click(
            screen.getByRole('button', {
                name: 'Previous construction step',
            }),
        );

        expect(useRoadEditorStore.getState().draft?.points).toEqual([
            { x: 0, z: 0 },
        ]);
        expect(
            screen.getByRole('button', { name: 'Set direction' }),
        ).toBeInTheDocument();
    });

    it('requests camera operations without mutating editor state', () => {
        render(<MobileEditorControls />);

        fireEvent.click(screen.getByRole('button', { name: 'Restore Camera' }));
        fireEvent.click(
            screen.getByRole('button', { name: 'Toggle camera controls' }),
        );
        fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));

        expect(useCameraCommandStore.getState().command?.type).toBe('zoom-in');
        expect(useRoadEditorStore.getState().draft).toBeNull();
    });

    it('requests downward camera movement', () => {
        render(<MobileEditorControls />);

        fireEvent.click(screen.getByRole('button', { name: 'Restore Camera' }));
        fireEvent.click(
            screen.getByRole('button', { name: 'Toggle camera controls' }),
        );
        fireEvent.click(screen.getByRole('button', { name: 'Pan map down' }));

        expect(useCameraCommandStore.getState().command?.type).toBe('pan-down');
    });

    it.each([
        ['Pan map up', 'pan-up'],
        ['Pan map down', 'pan-down'],
        ['Pan map left', 'pan-left'],
        ['Pan map right', 'pan-right'],
        ['Zoom in', 'zoom-in'],
        ['Zoom out', 'zoom-out'],
        ['Rotate map left', 'rotate-left'],
        ['Rotate map right', 'rotate-right'],
    ] as const)(
        'requests %s through the camera command store',
        (label, type) => {
            render(<MobileEditorControls />);

            fireEvent.click(
                screen.getByRole('button', { name: 'Restore Camera' }),
            );
            fireEvent.click(
                screen.getByRole('button', { name: 'Toggle camera controls' }),
            );
            fireEvent.click(screen.getByRole('button', { name: label }));

            expect(useCameraCommandStore.getState().command?.type).toBe(type);
        },
    );

    it('shows the fixed construction crosshair without a mode selection', () => {
        const rendered = render(<FixedConstructionCrosshair />);

        expect(
            rendered.getByTestId('fixed-construction-crosshair'),
        ).toBeInTheDocument();
    });

    it('hides the crosshair while the lane connector presents junction rings', () => {
        useLaneConnectorStore.getState().activate();
        const rendered = render(<FixedConstructionCrosshair />);

        expect(
            rendered.queryByTestId('fixed-construction-crosshair'),
        ).not.toBeInTheDocument();
    });

    it('does not offer a touch input mode selector', () => {
        render(<MobileOptionsPanel />);

        expect(
            screen.queryByRole('button', { name: 'Offset pointer' }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: 'Fixed crosshair' }),
        ).not.toBeInTheDocument();
        expect(useConstructionInputStore.getState().mode).toBe(
            'fixed-crosshair',
        );
    });

    it('asks before clearing saved settings and leaves data when cancelled', () => {
        window.localStorage.setItem('traffitect.interface-layout.v1', 'saved');
        vi.spyOn(window, 'confirm').mockReturnValue(false);
        render(<MobileOptionsPanel />);

        fireEvent.click(
            screen.getByRole('button', { name: 'Clear saved settings' }),
        );

        expect(window.confirm).toHaveBeenCalledOnce();
        expect(
            window.localStorage.getItem('traffitect.interface-layout.v1'),
        ).toBe('saved');
        vi.restoreAllMocks();
    });
});
