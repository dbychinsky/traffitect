import { useMemo } from 'react';
import type { RoadPoint } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import { createDepotId, type RoadServiceDepot } from '#/roadService/depot';
import {
    findDepotAtPoint,
    proposeDepotPlacement,
    type DepotPlacement,
    type DepotPlacementError,
} from '#/roadService/depotPlacement';
import { SCENE_SURFACE_SIZE } from '#/scene/sceneConstants';
import {
    DEPOT_ROTATION_STEP_RADIANS,
    useDepotToolStore,
} from '#/state/depotToolStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import {
    useServiceDispatchStore,
    type ServiceDispatchState,
} from '#/state/serviceDispatchStore';
import type { RoadsideTripStatus } from '#/traffic/vehicles/roadsideAccess';

/**
 * Uses the active depot tool at a point: places a depot, removes a depot, or
 * sends the service car there.
 *
 * An invalid placement changes nothing.
 */
export function applyDepotTool(point: RoadPoint): void {
    const { mode, rotationSteps, setTargetPoint } =
        useDepotToolStore.getState();
    const { depots, network, placeDepot, removeDepot } =
        useRoadEditorStore.getState();

    if (mode === 'place') {
        const { depot, error } = propose(network, depots, point, rotationSteps);
        if (error !== null) {
            setTargetPoint(point);
            return;
        }
        placeDepot(depot);
        // A preview at the same point would overlap the new depot.
        setTargetPoint(null);
    } else if (mode === 'remove') {
        const depot: RoadServiceDepot | null = findDepotAtPoint(depots, point);
        if (depot !== null) removeDepot(depot.id);
    } else if (mode === 'dispatch') {
        useServiceDispatchStore.getState().requestSend(point);
    }
}

/**
 * Returns the current placement preview, or null without one.
 *
 * It is derived from the map, so an edit or Undo cannot leave it outdated.
 */
export function useDepotPlacementPreview(): DepotPlacement | null {
    const depots = useRoadEditorStore((state) => state.depots);
    const network = useRoadEditorStore((state) => state.network);
    const point = useDepotToolStore((state) =>
        state.mode === 'place' ? state.targetPoint : null,
    );
    const rotationSteps = useDepotToolStore((state) => state.rotationSteps);

    return useMemo(
        () =>
            point === null
                ? null
                : propose(network, depots, point, rotationSteps),
        [depots, network, point, rotationSteps],
    );
}

/**
 * Returns the depot that the removal tool points at.
 */
export function useDepotRemovalTarget(): RoadServiceDepot | null {
    const depots = useRoadEditorStore((state) => state.depots);

    return useDepotToolStore((state) =>
        state.mode === 'remove' && state.targetPoint !== null
            ? findDepotAtPoint(depots, state.targetPoint)
            : null,
    );
}

/**
 * Returns a concise player-facing reason why a depot cannot be placed.
 */
export function describeDepotPlacementError(
    error: DepotPlacementError,
): string {
    switch (error) {
        case 'no-road-access':
            return 'Place the depot beside a road so that both driveways reach it.';
        case 'outside-build-area':
            return 'The depot must stay inside the build area.';
        case 'overlaps-depot':
            return 'The depot overlaps another depot.';
        case 'overlaps-road':
            return 'The depot overlaps a road.';
        case 'too-close-to-junction':
            return 'The driveways are too close to an intersection.';
    }
}

/**
 * Returns the player-facing state of the service car.
 */
export function describeServiceTrip(
    status: RoadsideTripStatus | null,
    rejection: ServiceDispatchState['rejection'],
): string {
    if (rejection === 'no-road') return 'Select a point on a road.';
    if (rejection === 'no-route') return 'No route for the service car.';

    switch (status) {
        case null:
        case 'parked':
            return 'Parked at the depot.';
        case 'arrived':
            return 'Waiting at the selected point.';
        case 'driving':
            return 'Driving to the selected point.';
        case 'leaving':
            return 'Leaving the depot.';
        case 'parking':
            return 'Parking at the depot.';
        case 'returning':
            return 'Returning to the depot.';
        case 'waiting-for-gap':
            return 'Giving way at the depot exit.';
        case 'waiting-for-route':
            return 'Waiting: no route is available.';
    }
}

function propose(
    network: RoadNetwork,
    depots: readonly RoadServiceDepot[],
    point: RoadPoint,
    rotationSteps: number,
): DepotPlacement {
    return proposeDepotPlacement(
        network,
        depots,
        point,
        rotationSteps * DEPOT_ROTATION_STEP_RADIANS,
        SCENE_SURFACE_SIZE / 2,
        createDepotId(depots),
    );
}
