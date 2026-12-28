import type { ReactElement } from 'react';
import type { Material } from 'three';
import type { MapPose } from '#/roadService/mapPose';
import type { ServiceVehicleKind } from '#/roadService/serviceVehicles';
import { getWorkZoneVehicleHeading } from '#/roadService/workZone';
import { ServiceVehicleModel } from '#/scene/roadService/vehicles/ServiceVehicleModel';
import { workZoneConesModel } from '#/scene/roadService/workZone/workZoneLodObjects';

interface WorkZoneModelProps {
    /** Shows the state of the editor instead of the real colours. */
    readonly material: Material;
    readonly vehicleKind: ServiceVehicleKind;
    readonly zone: MapPose;
}

/**
 * Renders a work zone in one colour, for a preview or a removal target.
 */
export function WorkZoneModel({
    material,
    vehicleKind,
    zone,
}: WorkZoneModelProps): ReactElement {
    const { x, z } = zone.position;

    return (
        <group name="work-zone">
            <mesh
                castShadow
                dispose={null}
                geometry={workZoneConesModel.levels[0]}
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
