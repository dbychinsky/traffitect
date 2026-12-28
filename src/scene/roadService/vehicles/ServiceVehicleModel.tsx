import type { ReactElement } from 'react';
import type { Material } from 'three';
import type { ServiceVehicleKind } from '#/roadService/serviceVehicles';
import { miniatureMaterial } from '#/scene/models/modelParts';
import { getServiceVehicleGeometry } from '#/scene/roadService/vehicles/serviceVehicleGeometry';

interface ServiceVehicleModelProps {
    /** Direction of travel, measured from x to z. */
    readonly headingRadians?: number;
    readonly kind: ServiceVehicleKind;
    /** Replaces the vehicle colours, for example in a placement preview. */
    readonly material?: Material;
    /** Point on the road surface below the centre of the vehicle. */
    readonly position?: readonly [number, number, number];
}

/**
 * Renders one static road service vehicle with shared resources.
 */
export function ServiceVehicleModel({
    headingRadians = 0,
    kind,
    material = miniatureMaterial,
    position = [0, 0, 0],
}: ServiceVehicleModelProps): ReactElement {
    return (
        <mesh
            castShadow
            dispose={null}
            geometry={getServiceVehicleGeometry(kind)}
            material={material}
            name={kind}
            position={[...position]}
            receiveShadow
            rotation-y={-headingRadians}
        />
    );
}
