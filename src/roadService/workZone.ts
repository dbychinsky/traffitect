import type { RoadPoint } from '#/roads/model';
import type { RoadServiceDepot } from '#/roadService/depot';
import {
    getFootprintPolygon,
    toMapPoint,
    type MapFootprint,
    type MapPose,
} from '#/roadService/mapPose';
import { doConvexShapesOverlap } from '#/roadService/roadsidePlacement';
import type {
    ServiceVehicle,
    WorkingServiceVehicle,
} from '#/roadService/serviceVehicles';

/** Area of a work zone. One scene unit is about 5.85 m. */
export const WORK_ZONE_FOOTPRINT: MapFootprint = Object.freeze({
    depth: 0.9,
    width: 2.2,
});

/** Distance between the cones and the edge of the zone. */
const CONE_INSET: number = 0.08;
const CONES_PER_SIDE: number = 5;

/** Cone centres in zone coordinates: two rows along the road. */
export const WORK_ZONE_CONES: readonly RoadPoint[] = Object.freeze(
    [-1, 1].flatMap((side) =>
        Array.from({ length: CONES_PER_SIDE }, (_, index) => ({
            x:
                (index / (CONES_PER_SIDE - 1) - 0.5) *
                (WORK_ZONE_FOOTPRINT.width - CONE_INSET * 2),
            z: side * (WORK_ZONE_FOOTPRINT.depth / 2 - CONE_INSET),
        })),
    ),
);

/**
 * Returns the direction of a vehicle that stands along the road in the middle
 * of a zone, measured from x to z.
 */
export function getWorkZoneVehicleHeading(zone: MapPose): number {
    const ahead: RoadPoint = toMapPoint(zone, 1, 0);

    return Math.atan2(ahead.z - zone.position.z, ahead.x - zone.position.x);
}

/**
 * Returns the vehicle of a depot that is busy in a work zone.
 */
export function findWorkingVehicle({
    vehicles,
}: RoadServiceDepot): WorkingServiceVehicle | null {
    return vehicles.find((vehicle) => vehicle.state === 'working') ?? null;
}

/**
 * Returns the parked service car of a depot, or null while it is busy.
 */
export function findAvailableServiceCar({
    vehicles,
}: RoadServiceDepot): ServiceVehicle | null {
    return (
        vehicles.find(
            ({ kind, state }) => kind === 'service-car' && state === 'parked',
        ) ?? null
    );
}

/**
 * Moves the service car of a depot from its parking space to a work zone.
 *
 * A depot without an available car stays unchanged.
 */
export function startWork(
    depot: RoadServiceDepot,
    workZone: MapPose,
): RoadServiceDepot {
    const car: ServiceVehicle | null = findAvailableServiceCar(depot);

    return car === null
        ? depot
        : replaceVehicle(depot, { ...car, state: 'working', workZone });
}

/**
 * Removes the work zone of a depot and parks its vehicle again.
 */
export function finishWork(depot: RoadServiceDepot): RoadServiceDepot {
    const vehicle: WorkingServiceVehicle | null = findWorkingVehicle(depot);
    if (vehicle === null) return depot;
    const { depotId, id, kind, parkingSpaceId } = vehicle;

    return replaceVehicle(depot, {
        depotId,
        id,
        kind,
        parkingSpaceId,
        state: 'parked',
    });
}

/**
 * Returns whether a convex shape covers a part of an active work zone.
 */
export function overlapsWorkZone(
    depots: readonly RoadServiceDepot[],
    shape: readonly RoadPoint[],
): boolean {
    return depots.some((depot) => {
        const zone: MapPose | undefined = findWorkingVehicle(depot)?.workZone;

        return (
            zone !== undefined &&
            doConvexShapesOverlap(
                shape,
                getFootprintPolygon(zone, WORK_ZONE_FOOTPRINT),
            )
        );
    });
}

function replaceVehicle(
    depot: RoadServiceDepot,
    vehicle: ServiceVehicle,
): RoadServiceDepot {
    return {
        ...depot,
        vehicles: depot.vehicles.map((item) =>
            item.id === vehicle.id ? vehicle : item,
        ),
    };
}
