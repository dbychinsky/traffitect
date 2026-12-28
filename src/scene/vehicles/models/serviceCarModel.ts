import { Group, Mesh } from 'three';
import {
    getServiceVehicleGeometry,
    serviceVehicleMaterial,
} from '#/scene/roadService/vehicles/serviceVehicleGeometry';
import {
    addVehicleSignalLamps,
    createVehicleSignalLampGeometries,
    createVehicleSignalLampMaterials,
    type VehicleSignalLamps,
} from '#/scene/vehicles/models/vehicleSignalLamps';
import {
    getVehicleTypeDefinition,
    type VehicleTypeDefinition,
} from '#/traffic/vehicles/vehicleTypes';

/** Height of the lights above the road surface. */
const LAMP_HEIGHT: number = 0.12;

/**
 * Contains the moving service car. Its origin is on the road surface.
 */
export interface ServiceCarModel {
    readonly group: Group;
    readonly lamps: VehicleSignalLamps;
}

/**
 * Creates the service car model with switchable signal lamps.
 */
export function createServiceCarModel(): ServiceCarModel {
    const definition: VehicleTypeDefinition =
        getVehicleTypeDefinition('service-car');
    const group: Group = new Group();
    const lampGroup: Group = new Group();
    const body: Mesh = new Mesh(
        getServiceVehicleGeometry('service-car'),
        serviceVehicleMaterial,
    );

    body.castShadow = true;
    body.receiveShadow = true;
    // Vehicles must not block pointer input.
    body.raycast = (): void => undefined;
    lampGroup.position.y = LAMP_HEIGHT;
    group.name = 'service-car-model';
    group.visible = false;
    group.add(body, lampGroup);

    return {
        group,
        lamps: addVehicleSignalLamps(
            lampGroup,
            definition,
            createVehicleSignalLampMaterials(),
            createVehicleSignalLampGeometries(definition),
        ),
    };
}
