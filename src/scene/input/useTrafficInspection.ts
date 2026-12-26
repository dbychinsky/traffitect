import { useMobileTargeting } from '#/scene/input/useMobileTargeting';
import { useApproachPriorityStore } from '#/state/approachPriorityStore';
import { useHudStore } from '#/state/hudStore';
import { useLaneConnectorStore } from '#/state/laneConnectorStore';

/**
 * Reports whether a click on the map selects a road or intersection for its
 * traffic statistics.
 *
 * It needs the traffic flow overlay and gives way to every editor tool.
 */
export function useTrafficInspection(): boolean {
    const isOverlayIdle: boolean = useHudStore(
        (state) => state.isTrafficFlowVisible && state.activeCategory === null,
    );
    const isToolTargeting: boolean = useMobileTargeting();
    const isLaneConnectorActive: boolean = useLaneConnectorStore(
        (state) => state.isActive,
    );
    const isApproachPriorityActive: boolean = useApproachPriorityStore(
        (state) => state.isActive,
    );

    return (
        isOverlayIdle &&
        !isToolTargeting &&
        !isLaneConnectorActive &&
        !isApproachPriorityActive
    );
}
