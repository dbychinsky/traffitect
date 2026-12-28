import { Matrix4, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MapPose } from '#/roadService/mapPose';
import type { ServiceVehicleKind } from '#/roadService/serviceVehicles';
import {
    getWorkZoneVehicleHeading,
    WORK_ZONE_CONES,
} from '#/roadService/workZone';
import type { LodObject } from '#/scene/lod/lodInstances';
import { createLodModel, type LodModel } from '#/scene/lod/lodModel';
import { getServiceVehicleModel } from '#/scene/roadService/vehicles/serviceVehicleGeometry';
import { createWorkZoneObjectGeometry } from '#/scene/roadService/workZone/workZoneObjectGeometry';

/** All cones of a zone form one static model, shared by every zone. */
export const workZoneConesModel: LodModel = createLodModel(
    'work-zone-cones',
    createConesGeometry,
);

/** Returns the cones of a work zone and the service vehicle between them. */
export function getWorkZoneLodObjects(
    zone: MapPose,
    vehicleKind: ServiceVehicleKind,
): readonly LodObject[] {
    const { x, z } = zone.position;

    return [
        {
            matrix: new Matrix4()
                .makeRotationY(zone.rotationRadians)
                .setPosition(x, 0, z),
            model: workZoneConesModel,
        },
        {
            matrix: new Matrix4()
                .makeRotationY(-getWorkZoneVehicleHeading(zone))
                .setPosition(x, 0, z),
            model: getServiceVehicleModel(vehicleKind),
        },
    ];
}

function createConesGeometry(): BufferGeometry {
    const cones: readonly BufferGeometry[] = WORK_ZONE_CONES.map(({ x, z }) =>
        createWorkZoneObjectGeometry('traffic-cone').translate(x, 0, z),
    );
    const geometry: BufferGeometry = mergeGeometries([...cones]);
    cones.forEach((cone) => cone.dispose());

    return geometry;
}
