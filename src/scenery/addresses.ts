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
    SCENERY_KINDS,
    type SceneryKind,
    type SceneryObject,
} from '#/scenery/scenery';

/** Describes a building that vehicles can be sent to. */
export interface Address {
    readonly buildingId: string;
    /** Places near the front at which vehicles turn off the road. */
    readonly entrances: readonly RoadPoint[];
    /** Middle of the front, which faces the street. */
    readonly front: RoadPoint;
    /** Place at the main entrance, or null when vehicles stop on the street. */
    readonly stop: ParkingPlace | null;
}

/** Entrances farther away do not matter for a stop beside the building. */
const NEARBY_DISTANCE: number = 12;

/** Nobody calls from a technical structure, and patients are already here. */
const KINDS_WITHOUT_ADDRESS: ReadonlySet<SceneryKind> = new Set([
    'medical-center',
    'storage-tanks',
    'water-tower',
]);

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
            const front: RoadPoint = toMapPoint(
                object,
                0,
                -SCENERY_KINDS[object.kind].footprint.depth / 2,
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
