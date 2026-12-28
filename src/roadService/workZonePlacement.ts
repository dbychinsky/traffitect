import type { RoadPoint } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import type { RoadServiceDepot } from '#/roadService/depot';
import { getDepotOccupiedShapes } from '#/roadService/depotPlacement';
import {
    getFootprintPolygon,
    isPointInFootprint,
    type MapPose,
} from '#/roadService/mapPose';
import {
    alignWithRoad,
    doConvexShapesOverlap,
    isInsideBuildArea,
    overlapsRoad,
} from '#/roadService/roadsidePlacement';
import {
    findWorkingVehicle,
    overlapsWorkZone,
    WORK_ZONE_FOOTPRINT,
} from '#/roadService/workZone';

/**
 * Explains why a work zone cannot be placed.
 */
export type WorkZonePlacementError =
    | 'no-road-nearby'
    | 'outside-build-area'
    | 'overlaps-depot'
    | 'overlaps-road'
    | 'overlaps-work-zone';

/**
 * Describes a proposed work zone and the first rule that it breaks.
 */
export interface WorkZonePlacement {
    readonly error: WorkZonePlacementError | null;
    readonly zone: MapPose;
}

/**
 * Proposes a work zone at a pointer position.
 *
 * The zone lies along the nearest road, directly behind its sidewalk, so it
 * never covers a lane.
 */
export function proposeWorkZone(
    network: RoadNetwork,
    depots: readonly RoadServiceDepot[],
    pointerPoint: RoadPoint,
    halfAreaSize: number,
): WorkZonePlacement {
    const pose: MapPose = { position: pointerPoint, rotationRadians: 0 };
    const zone: MapPose | null = alignWithRoad(
        network,
        pose,
        WORK_ZONE_FOOTPRINT,
        'roadside',
    );
    if (zone === null) return { error: 'no-road-nearby', zone: pose };

    return {
        error: findPlacementError(network, depots, zone, halfAreaSize),
        zone,
    };
}

/**
 * Finds the depot whose work zone contains a point.
 */
export function findWorkZoneDepotAtPoint(
    depots: readonly RoadServiceDepot[],
    point: RoadPoint,
): RoadServiceDepot | null {
    return (
        depots.find((depot) => {
            const zone: MapPose | undefined =
                findWorkingVehicle(depot)?.workZone;

            return (
                zone !== undefined &&
                isPointInFootprint(zone, WORK_ZONE_FOOTPRINT, point)
            );
        }) ?? null
    );
}

function findPlacementError(
    network: RoadNetwork,
    depots: readonly RoadServiceDepot[],
    zone: MapPose,
    halfAreaSize: number,
): WorkZonePlacementError | null {
    const shape: readonly RoadPoint[] = getFootprintPolygon(
        zone,
        WORK_ZONE_FOOTPRINT,
    );
    if (!isInsideBuildArea(shape, halfAreaSize)) return 'outside-build-area';
    if (overlapsRoad(network, zone, WORK_ZONE_FOOTPRINT)) {
        return 'overlaps-road';
    }
    if (
        depots.some((depot) =>
            getDepotOccupiedShapes(network, depot).some((other) =>
                doConvexShapesOverlap(shape, other),
            ),
        )
    ) {
        return 'overlaps-depot';
    }

    return overlapsWorkZone(depots, shape) ? 'overlaps-work-zone' : null;
}
