import type { RoadNetwork } from '#/roads/network';
import type { RoadServiceDepot } from '#/roadService/depot';
import type { SceneryObject } from '#/scenery/scenery';
import { useApproachPriorityStore } from '#/state/approachPriorityStore';
import { useDepotToolStore } from '#/state/depotToolStore';
import { useHudStore } from '#/state/hudStore';
import { useLaneConnectorStore } from '#/state/laneConnectorStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';

/** Turns off every editor tool, so the next one starts from a clean state. */
export function deactivateEditorTools(): void {
    useLaneConnectorStore.getState().deactivate();
    useApproachPriorityStore.getState().deactivate();
    useDepotToolStore.getState().deactivate();
    useRoadEditorStore.getState().deactivateRoadTool();
}

/**
 * Replaces the complete map.
 *
 * Tools and selections are closed first. They refer to roads of the previous
 * map, and another map can use the same IDs for different roads.
 */
export function replaceEditorMap(
    network: RoadNetwork,
    depots: readonly RoadServiceDepot[],
    scenery: readonly SceneryObject[],
): void {
    deactivateEditorTools();
    useHudStore.getState().closeCatalogue();
    useHudStore.getState().selectTrafficElement(null);
    useRoadEditorStore.getState().replaceNetwork(network, depots, scenery);
}
