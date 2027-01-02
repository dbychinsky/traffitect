import type { RoadPoint } from '#/roads/model';
import { calculateDistance } from '#/roads/roadNetworkPrimitives';
import { toMapPoint } from '#/roadService/mapPose';
import { resolveEmergencyVehicles } from '#/scenery/emergencyVehicles';
import {
    resolveEmergencyStop,
    resolveParkingPlaces,
    type ParkingPlace,
} from '#/scenery/parking';
import {
    isBuilding,
    getSceneryFootprint,
    type SceneryKind,
    type SceneryObject,
} from '#/scenery/scenery';
import { LOCAL_BUSINESS_KINDS } from '#/scenery/localBusinessLayout';
import { SHOPPING_CENTER_DEPTH } from '#/scenery/shoppingCenterLayout';

/** Describes a building that vehicles can be sent to. */
export interface Address {
    readonly buildingId: string;
    /** Places near the front at which vehicles turn off the road. */
    readonly entrances: readonly RoadPoint[];
    /** Middle of the side at which vehicles stop on the street. */
    readonly front: RoadPoint;
    /** Place at the main entrance, or null when vehicles stop on the street. */
    readonly stop: ParkingPlace | null;
}

/** Entrances farther away do not matter for a stop beside the building. */
const NEARBY_DISTANCE: number = 12;

/** Patients are already at the medical center. */
const KINDS_WITHOUT_ADDRESS: ReadonlySet<SceneryKind> = new Set([
    'medical-center',
    // A house stands on a dead end, where emergency vehicles cannot turn yet.
    'detached-house',
    // Emergency vehicles that turn around before a row of shops would block
    // their street, so these sites get no calls yet.
    ...LOCAL_BUSINESS_KINDS,
]);

/**
 * Local point at which vehicles stop on the street, for a building at a corner.
 * A stop before the middle of the shops would block the crossing.
 */
const STOP_FRONTS: Partial<
    Record<SceneryKind, readonly [x: number, z: number]>
> = {
    'department-store': [3.6, -SHOPPING_CENTER_DEPTH / 2],
};

/** Returns the addresses of a map. */
export function resolveAddresses(
    scenery: readonly SceneryObject[],
): readonly Address[] {
    const entrances: readonly RoadPoint[] = [
        ...resolveParkingPlaces(scenery).values(),
        ...resolveEmergencyVehicles(scenery).flatMap(({ site }) =>
            site === null
                ? []
                : [site.place, ...(site.exit === null ? [] : [site.exit])],
        ),
    ].map(({ entrance }) => entrance.position);

    return scenery
        .filter(
            (object) =>
                isBuilding(object) && !KINDS_WITHOUT_ADDRESS.has(object.kind),
        )
        .map((object) => {
            const { centerZ = 0, depth } = getSceneryFootprint(object);
            const front: RoadPoint = toMapPoint(
                object,
                ...(STOP_FRONTS[object.kind] ?? [0, centerZ - depth / 2]),
            );

            return {
                buildingId: object.id,
                entrances: entrances.filter(
                    (entrance) =>
                        calculateDistance(entrance, front) < NEARBY_DISTANCE,
                ),
                front,
                stop: resolveEmergencyStop(object, scenery),
            };
        });
}
