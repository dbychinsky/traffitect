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
import {
    findAvailableServiceCar,
    findWorkingVehicle,
    finishWork,
    startWork,
} from '#/roadService/workZone';
import {
    findWorkZoneDepotAtPoint,
    proposeWorkZone,
    type WorkZonePlacement,
    type WorkZonePlacementError,
} from '#/roadService/workZonePlacement';
import { SCENE_SURFACE_SIZE } from '#/scene/sceneConstants';
import {
    DEPOT_ROTATION_STEP_RADIANS,
    useDepotToolStore,
} from '#/state/depotToolStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';

/**
 * Applies the active depot tool at a point.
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
    } else if (mode === 'work-zone') {
        applyWorkZoneTool(point);
    }
}

/** Selects a depot, or sends the car of the selected depot to a work zone. */
function applyWorkZoneTool(point: RoadPoint): void {
    const { selectDepot, selectedDepotId, setTargetPoint } =
        useDepotToolStore.getState();
    const { depots, network, updateDepot } = useRoadEditorStore.getState();
    const pointed: RoadServiceDepot | null = findPointedDepot(depots, point);
    if (pointed !== null) {
        selectDepot(pointed.id);
        return;
    }

    const depot: RoadServiceDepot | null = selectWorkDepot(
        depots,
        selectedDepotId,
    );
    if (depot === null || findAvailableServiceCar(depot) === null) return;
    const { error, zone } = proposeWorkZone(
        network,
        depots,
        point,
        SCENE_SURFACE_SIZE / 2,
    );
    if (error !== null) {
        setTargetPoint(point);
        return;
    }
    updateDepot(startWork(depot, zone));
    // The panel keeps showing the depot whose car is busy now.
    selectDepot(depot.id);
    setTargetPoint(null);
}

/**
 * Removes the work zone of a depot and returns its car to the parking space.
 */
export function finishDepotWork(depotId: string): void {
    const { depots, updateDepot } = useRoadEditorStore.getState();
    const depot: RoadServiceDepot | undefined = depots.find(
        ({ id }) => id === depotId,
    );
    if (depot !== undefined && findWorkingVehicle(depot) !== null) {
        updateDepot(finishWork(depot));
    }
}

/**
 * Returns the depot that sends the next service car.
 *
 * Without a choice of the player it is the first depot with an available car.
 */
export function useWorkDepot(): RoadServiceDepot | null {
    const depots = useRoadEditorStore((state) => state.depots);
    const isActive = useDepotToolStore((state) => state.mode === 'work-zone');
    const selectedDepotId = useDepotToolStore((state) => state.selectedDepotId);

    return isActive ? selectWorkDepot(depots, selectedDepotId) : null;
}

/**
 * Returns the preview of a work zone, or null without an available car or a
 * place to preview.
 */
export function useWorkZonePreview(): WorkZonePlacement | null {
    const depot = useWorkDepot();
    const depots = useRoadEditorStore((state) => state.depots);
    const network = useRoadEditorStore((state) => state.network);
    const point = useDepotToolStore((state) => state.targetPoint);
    const isAvailable: boolean =
        depot !== null && findAvailableServiceCar(depot) !== null;

    return useMemo(
        () =>
            !isAvailable ||
            point === null ||
            findPointedDepot(depots, point) !== null
                ? null
                : proposeWorkZone(
                      network,
                      depots,
                      point,
                      SCENE_SURFACE_SIZE / 2,
                  ),
        [depots, isAvailable, network, point],
    );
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
        case 'overlaps-work-zone':
            return 'The depot overlaps a work zone.';
    }
}

/**
 * Returns a concise player-facing reason why a work zone cannot be placed.
 */
export function describeWorkZonePlacementError(
    error: WorkZonePlacementError,
): string {
    switch (error) {
        case 'no-road-nearby':
            return 'Place the work zone beside a road.';
        case 'outside-build-area':
            return 'The work zone must stay inside the build area.';
        case 'overlaps-depot':
            return 'The work zone overlaps a depot.';
        case 'overlaps-road':
            return 'The work zone overlaps another road.';
        case 'overlaps-work-zone':
            return 'The work zone overlaps another work zone.';
    }
}

/** Returns the depot whose lot or work zone contains a point. */
function findPointedDepot(
    depots: readonly RoadServiceDepot[],
    point: RoadPoint,
): RoadServiceDepot | null {
    return (
        findDepotAtPoint(depots, point) ??
        findWorkZoneDepotAtPoint(depots, point)
    );
}

function selectWorkDepot(
    depots: readonly RoadServiceDepot[],
    selectedDepotId: string | null,
): RoadServiceDepot | null {
    return (
        depots.find(({ id }) => id === selectedDepotId) ??
        depots.find((depot) => findAvailableServiceCar(depot) !== null) ??
        depots[0] ??
        null
    );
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
