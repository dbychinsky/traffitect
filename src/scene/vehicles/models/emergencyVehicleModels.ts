import type { BufferGeometry } from 'three';
import type { DetailLevel } from '#/scene/lod/detailLevels';
import {
    createAmbulanceBeaconGeometries,
    createAmbulanceBodyGeometry,
} from '#/scene/vehicles/models/ambulanceModel';
import {
    createFireTruckBeaconGeometries,
    createFireTruckBodyGeometry,
} from '#/scene/vehicles/models/fireTruckModel';
import type { BeaconGeometries } from '#/scene/vehicles/models/emergencyLivery';
import {
    createPoliceBeaconGeometries,
    createPoliceBodyGeometry,
} from '#/scene/vehicles/models/policeCarModel';
import type { VehicleBodyStyleId } from '#/scene/vehicles/models/vehicleBodyStyles';

/** Creates the parts of a vehicle with a fixed livery and beacons. */
export interface EmergencyVehicleModel {
    readonly createBeacons: () => BeaconGeometries;
    readonly createBody: (level: DetailLevel) => BufferGeometry;
}

/** Contains the emergency vehicles. Other styles have no entry. */
export const EMERGENCY_VEHICLE_MODELS: Readonly<
    Partial<Record<VehicleBodyStyleId, EmergencyVehicleModel>>
> = {
    ambulance: {
        createBeacons: createAmbulanceBeaconGeometries,
        createBody: createAmbulanceBodyGeometry,
    },
    'fire-engine': {
        createBeacons: () => createFireTruckBeaconGeometries('fire-engine'),
        createBody: (level) =>
            createFireTruckBodyGeometry('fire-engine', level),
    },
    'ladder-truck': {
        createBeacons: () => createFireTruckBeaconGeometries('ladder-truck'),
        createBody: (level) =>
            createFireTruckBodyGeometry('ladder-truck', level),
    },
    'police-sedan': {
        createBeacons: () => createPoliceBeaconGeometries('police-sedan'),
        createBody: (level) => createPoliceBodyGeometry('police-sedan', level),
    },
    'police-suv': {
        createBeacons: () => createPoliceBeaconGeometries('police-suv'),
        createBody: (level) => createPoliceBodyGeometry('police-suv', level),
    },
};
