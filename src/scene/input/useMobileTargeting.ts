import { useDepotToolStore } from '#/state/depotToolStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { useVehicleRoutingStore } from '#/state/vehicleRoutingStore';

/**
 * Reports whether the active mobile editor operation needs a persistent target.
 */
export function useMobileTargeting(): boolean {
    const isRoadToolActive: boolean = useRoadEditorStore(
        (state) => state.isRoadToolActive,
    );
    const isRoadRemovalToolActive: boolean = useRoadEditorStore(
        (state) => state.isRoadRemovalToolActive,
    );
    const trafficSignEditMode = useRoadEditorStore(
        (state) => state.trafficSignEditMode,
    );
    const crosswalkEditMode = useRoadEditorStore(
        (state) => state.crosswalkEditMode,
    );
    const trafficControlMarkingEditMode = useRoadEditorStore(
        (state) => state.trafficControlMarkingEditMode,
    );
    const isLongitudinalMarkingToolActive: boolean = useRoadEditorStore(
        (state) => state.isLongitudinalMarkingToolActive,
    );
    const isLaneMovementToolActive: boolean = useRoadEditorStore(
        (state) => state.isLaneMovementToolActive,
    );
    const isSpeedLimitToolActive: boolean = useRoadEditorStore(
        (state) => state.isSpeedLimitToolActive,
    );
    const pavementWordEditMode = useRoadEditorStore(
        (state) => state.pavementWordEditMode,
    );
    const routeSelectionMode = useVehicleRoutingStore(
        (state) => state.selectionMode,
    );

    const depotToolMode = useDepotToolStore((state) => state.mode);

    return (
        depotToolMode !== null ||
        isRoadToolActive ||
        isRoadRemovalToolActive ||
        trafficSignEditMode !== null ||
        crosswalkEditMode !== null ||
        trafficControlMarkingEditMode !== null ||
        isLongitudinalMarkingToolActive ||
        isLaneMovementToolActive ||
        isSpeedLimitToolActive ||
        pavementWordEditMode !== null ||
        routeSelectionMode !== 'none'
    );
}
