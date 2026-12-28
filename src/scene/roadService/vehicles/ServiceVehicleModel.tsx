import type { ReactElement } from 'react';
import {
    getServiceVehicleGeometry,
    serviceVehicleMaterial,
    type ServiceVehicleKind,
} from '#/scene/roadService/vehicles/serviceVehicleGeometry';

interface ServiceVehicleModelProps {
    /** Direction of travel, measured from x to z. */
    readonly headingRadians?: number;
    readonly kind: ServiceVehicleKind;
    /** Point on the road surface below the centre of the vehicle. */
    readonly position?: readonly [number, number, number];
}

/**
 * Renders one static road service vehicle with shared resources.
 */
export function ServiceVehicleModel({
    headingRadians = 0,
    kind,
    position = [0, 0, 0],
}: ServiceVehicleModelProps): ReactElement {
    return (
        <mesh
            castShadow
            dispose={null}
            geometry={getServiceVehicleGeometry(kind)}
            material={serviceVehicleMaterial}
            name={kind}
            position={[...position]}
            receiveShadow
            rotation-y={-headingRadians}
        />
    );
}
