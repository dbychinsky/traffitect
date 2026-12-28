import type { ReactElement } from 'react';
import type { BufferGeometry, Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MapPose } from '#/roadService/mapPose';
import type { ServiceVehicleKind } from '#/roadService/serviceVehicles';
import {
    getWorkZoneVehicleHeading,
    WORK_ZONE_CONES,
} from '#/roadService/workZone';
import { serviceVehicleMaterial } from '#/scene/roadService/vehicles/serviceVehicleGeometry';
import { ServiceVehicleModel } from '#/scene/roadService/vehicles/ServiceVehicleModel';
import { getWorkZoneObjectGeometry } from '#/scene/roadService/workZone/workZoneObjectGeometry';

/** All cones of a zone form one static mesh, shared by every zone. */
const conesGeometry: BufferGeometry = createConesGeometry();

interface WorkZoneModelProps {
    /** Replaces the colours, for example in a placement preview. */
    readonly material?: Material;
    readonly vehicleKind: ServiceVehicleKind;
    readonly zone: MapPose;
}

/**
 * Renders the cones of a work zone and the service vehicle between them.
 */
export function WorkZoneModel({
    material = serviceVehicleMaterial,
    vehicleKind,
    zone,
}: WorkZoneModelProps): ReactElement {
    const { x, z } = zone.position;

    return (
        <group name="work-zone">
            <mesh
                castShadow
                dispose={null}
                geometry={conesGeometry}
                material={material}
                position={[x, 0, z]}
                receiveShadow
                rotation-y={zone.rotationRadians}
            />
            <ServiceVehicleModel
                headingRadians={getWorkZoneVehicleHeading(zone)}
                kind={vehicleKind}
                material={material}
                position={[x, 0, z]}
            />
        </group>
    );
}

function createConesGeometry(): BufferGeometry {
    const cones: readonly BufferGeometry[] = WORK_ZONE_CONES.map(({ x, z }) =>
        getWorkZoneObjectGeometry('traffic-cone').clone().translate(x, 0, z),
    );
    const geometry: BufferGeometry = mergeGeometries([...cones]);
    cones.forEach((cone) => cone.dispose());

    return geometry;
}
