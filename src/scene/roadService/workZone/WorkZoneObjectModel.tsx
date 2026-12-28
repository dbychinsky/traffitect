import { useRef, type ReactElement } from 'react';
import { useFrame } from '@react-three/fiber';
import {
    CylinderGeometry,
    MeshBasicMaterial,
    type Material,
    type Mesh,
} from 'three';
import { serviceVehicleMaterial } from '#/scene/roadService/vehicles/serviceVehicleGeometry';
import {
    BEACON_LENS_HEIGHT,
    BEACON_LENS_RADIUS,
    BEACON_LENS_Y,
    getWorkZoneObjectGeometry,
    type WorkZoneObjectKind,
} from '#/scene/roadService/workZone/workZoneObjectGeometry';
import { sceneColors } from '#/shared/theme/colors';

const FLASH_PERIOD_SECONDS: number = 1;
const FLASH_LIT_SECONDS: number = 0.35;
const LENS_SEGMENTS: number = 10;

const litLensGeometry: CylinderGeometry = new CylinderGeometry(
    BEACON_LENS_RADIUS + 0.003,
    BEACON_LENS_RADIUS + 0.003,
    BEACON_LENS_HEIGHT,
    LENS_SEGMENTS,
);
const litLensMaterial: MeshBasicMaterial = new MeshBasicMaterial({
    color: sceneColors.vehicleTurnSignal,
});

/**
 * Places one work zone object on the map.
 */
export interface WorkZoneObjectModelProps {
    /** Direction of the front, measured from x to z. */
    readonly headingRadians?: number;
    /** Whether a warning beacon flashes. Other objects ignore it. */
    readonly isFlashing?: boolean;
    readonly kind: WorkZoneObjectKind;
    /** Replaces the colours, for example in a placement preview. */
    readonly material?: Material;
    /** Point on the ground below the centre of the object. */
    readonly position?: readonly [number, number, number];
}

/**
 * Renders a cone, a barricade, a sign, or a beacon with shared resources.
 */
export function WorkZoneObjectModel({
    headingRadians = 0,
    isFlashing = true,
    kind,
    material = serviceVehicleMaterial,
    position = [0, 0, 0],
}: WorkZoneObjectModelProps): ReactElement {
    return (
        <group
            name={kind}
            position={[...position]}
            rotation-y={-headingRadians}
        >
            <mesh
                castShadow
                dispose={null}
                geometry={getWorkZoneObjectGeometry(kind)}
                material={material}
                receiveShadow
            />
            {kind === 'warning-beacon' && isFlashing ? <FlashingLens /> : null}
        </group>
    );
}

function FlashingLens(): ReactElement {
    const lens = useRef<Mesh>(null);
    useFrame(({ clock }) => {
        if (lens.current !== null) {
            lens.current.visible =
                clock.elapsedTime % FLASH_PERIOD_SECONDS < FLASH_LIT_SECONDS;
        }
    });

    return (
        <mesh
            ref={lens}
            dispose={null}
            geometry={litLensGeometry}
            material={litLensMaterial}
            position={[0, BEACON_LENS_Y, 0]}
        />
    );
}
