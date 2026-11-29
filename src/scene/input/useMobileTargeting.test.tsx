import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useMobileTargeting } from '#/scene/input/useMobileTargeting';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { useVehicleRoutingStore } from '#/state/vehicleRoutingStore';

describe('useMobileTargeting', () => {
    const initialEditorState = useRoadEditorStore.getState();
    const initialRoutingState = useVehicleRoutingStore.getState();

    afterEach(() => {
        useRoadEditorStore.setState(initialEditorState, true);
        useVehicleRoutingStore.setState(initialRoutingState, true);
    });

    it.each(['place', 'move', 'remove'] as const)(
        'keeps the persistent target active when pavement words are in %s mode',
        (action) => {
            useRoadEditorStore.setState({
                isRoadToolActive: false,
                isRoadRemovalToolActive: false,
                trafficSignEditMode: null,
                crosswalkEditMode: null,
                trafficControlMarkingEditMode: null,
                isLongitudinalMarkingToolActive: false,
                isLaneMovementToolActive: false,
                pavementWordEditMode: null,
            });
            useVehicleRoutingStore.setState({ selectionMode: 'none' });
            const { result } = renderHook(() => useMobileTargeting());

            expect(result.current).toBe(false);
            act(() => {
                useRoadEditorStore.setState({
                    pavementWordEditMode: { action, templateId: 'SLOW' },
                });
            });
            expect(result.current).toBe(true);
            act(() => {
                useRoadEditorStore.setState({ pavementWordEditMode: null });
            });
            expect(result.current).toBe(false);
        },
    );
});
