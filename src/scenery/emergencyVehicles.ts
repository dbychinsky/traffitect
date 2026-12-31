import {
    FIRE_ENGINE_SPACES,
    LADDER_TRUCK_SPACE,
} from '#/scenery/fireStationLayout';
import {
    AMBULANCE_LANE_WAYPOINTS,
    AMBULANCE_UNLOADING_POINT,
    MEDICAL_CENTER_SPACES,
} from '#/scenery/medicalCenterLayout';
import {
    createParkingPose,
    resolveEmergencySite,
    type EmergencySite,
    type ParkingPose,
} from '#/scenery/parking';
import { POLICE_STATION_SPACES } from '#/scenery/policeStationLayout';
import type { SceneryObject } from '#/scenery/scenery';
import type { VehicleTypeId } from '#/traffic/vehicles/vehicleTypes';

/** Names the services with vehicles of their own. */
export type EmergencyServiceId = 'fire' | 'medical' | 'police';

/**
 * Describes an emergency vehicle and the reserved space that it belongs to.
 *
 * It is a vehicle of its own and not a part of the building model.
 */
export interface EmergencyVehicle {
    /** Building to which the vehicle returns. */
    readonly baseId: string;
    readonly id: string;
    /** Way to a second exit of the site; empty when it leaves by the aisle. */
    readonly laneWaypoints: readonly ParkingPose[];
    readonly parkingPose: ParkingPose;
    readonly service: EmergencyServiceId;
    /** Null without a paved way to the street; the vehicle then stays. */
    readonly site: EmergencySite | null;
    /** Position of the space in `site.place`. */
    readonly spaceIndex: number;
    /** Place at which patients leave an ambulance; null for other vehicles. */
    readonly unloadingPose: ParkingPose | null;
    readonly vehicleTypeId: VehicleTypeId;
}

/** The two patrol cars stand beside each other in turn. */
const PATROL_CAR_TYPES: readonly VehicleTypeId[] = [
    'police-suv',
    'police-sedan',
];

/** Returns one vehicle for every reserved space of the emergency services. */
export function resolveEmergencyVehicles(
    scenery: readonly SceneryObject[],
): readonly EmergencyVehicle[] {
    return scenery.flatMap((base) => {
        switch (base.kind) {
            case 'fire-station-complex':
                return createFireTrucks(base);
            case 'medical-center':
                return createAmbulances(base, scenery);
            case 'police-station':
                return createPatrolCars(base, scenery);
            default:
                return [];
        }
    });
}

/**
 * Returns two fire engines in the bays and a ladder truck on the yard.
 *
 * They look to the street. Without a way to it, they never leave their spaces.
 */
function createFireTrucks(base: SceneryObject): readonly EmergencyVehicle[] {
    const trucks: readonly (readonly [
        VehicleTypeId,
        readonly [x: number, z: number],
    ])[] = [
        ...FIRE_ENGINE_SPACES.map((space) => ['fire-engine', space] as const),
        ['ladder-truck', [LADDER_TRUCK_SPACE.x, LADDER_TRUCK_SPACE.z]],
    ];

    return trucks.map(([vehicleTypeId, space], index) => ({
        baseId: base.id,
        id: `${base.id}-fire-truck-${index + 1}`,
        laneWaypoints: [],
        parkingPose: createParkingPose(base, space, [0, -1]),
        service: 'fire',
        site: null,
        spaceIndex: index,
        unloadingPose: null,
        vehicleTypeId,
    }));
}

function createAmbulances(
    base: SceneryObject,
    scenery: readonly SceneryObject[],
): readonly EmergencyVehicle[] {
    const site: EmergencySite | null = resolveEmergencySite(base, scenery);

    return MEDICAL_CENTER_SPACES.filter(({ isReserved }) => isReserved).map(
        ({ side, x, z }, index) => ({
            baseId: base.id,
            id: `${base.id}-ambulance-${index + 1}`,
            laneWaypoints: AMBULANCE_LANE_WAYPOINTS.map((point) =>
                createParkingPose(base, point, [-1, 0]),
            ),
            parkingPose: createParkingPose(base, [x, z], [side, 0]),
            service: 'medical',
            site,
            spaceIndex: index,
            unloadingPose: createParkingPose(
                base,
                AMBULANCE_UNLOADING_POINT,
                [-1, 0],
            ),
            vehicleTypeId: 'ambulance',
        }),
    );
}

function createPatrolCars(
    base: SceneryObject,
    scenery: readonly SceneryObject[],
): readonly EmergencyVehicle[] {
    const site: EmergencySite | null = resolveEmergencySite(base, scenery);

    return POLICE_STATION_SPACES.filter(({ use }) => use === 'patrol').map(
        ({ side, x, z }, index) => ({
            baseId: base.id,
            id: `${base.id}-patrol-car-${index + 1}`,
            laneWaypoints: [],
            parkingPose: createParkingPose(base, [x, z], [side, 0]),
            service: 'police',
            site,
            spaceIndex: index,
            unloadingPose: null,
            vehicleTypeId: PATROL_CAR_TYPES[index % PATROL_CAR_TYPES.length],
        }),
    );
}
