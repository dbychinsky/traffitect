import type { BufferGeometry } from 'three';
import { assembleModel } from '#/scene/models/modelParts';
import {
    addBodyDetails,
    addDistantDetails,
} from '#/scene/vehicles/models/vehicleBodyDetails';
import {
    addCargoBox,
    createBodyShell,
    createMinimalShellGeometry,
    createShellGeometry,
    type VehicleBodyShell,
    type VehicleDetailLevel,
} from '#/scene/vehicles/models/vehicleBodyShell';
import type { VehicleBodyStyle } from '#/scene/vehicles/models/vehicleBodyStyles';
import {
    ROUND_CREASE_ANGLE,
    createSurfaceBuilder,
    type SurfaceBuilder,
} from '#/scene/vehicles/models/vehicleBodySurface';
import { addWheels } from '#/scene/vehicles/models/vehicleWheelGeometry';
import type { VehicleTypeDefinition } from '#/traffic/vehicles/vehicleTypes';

/** Height of the road below the origin of a pooled vehicle model. */
export const VEHICLE_GROUND_Y: number = -0.12;

/** Share of the registered width that the body uses between the mirrors. */
const BODY_WIDTH: number = 0.94;

/** Contains the outer size of a vehicle in world units. */
export type VehicleBodySize = Pick<VehicleTypeDefinition, 'length' | 'width'>;

/** Creates the surface of a body style for a registered vehicle type. */
export function createVehicleBodyShell(
    style: VehicleBodyStyle,
    { length, width }: VehicleBodySize,
): VehicleBodyShell {
    return createBodyShell(style, length, (width * BODY_WIDTH) / 2);
}

/**
 * Creates one complete vehicle as a single geometry.
 *
 * The body paint is white, because each instance multiplies it by its own
 * colour. All vehicles of a style therefore share one geometry.
 */
export function createVehicleBodyGeometry(
    style: VehicleBodyStyle,
    definition: VehicleBodySize,
    level: VehicleDetailLevel,
): BufferGeometry {
    const shell: VehicleBodyShell = createVehicleBodyShell(style, definition);
    if (level === 'minimal') {
        return assembleModel([createMinimalShellGeometry(shell)]).translate(
            0,
            VEHICLE_GROUND_Y,
            0,
        );
    }

    // The box of a truck keeps its sharp edges, unlike the small details.
    const angularParts: SurfaceBuilder = createSurfaceBuilder();
    const details: SurfaceBuilder = createSurfaceBuilder(ROUND_CREASE_ANGLE);
    addWheels(angularParts, shell, level);
    addCargoBox(angularParts, shell, level);
    if (level === 'near') {
        addBodyDetails(details, shell);
    } else {
        addDistantDetails(details, shell);
    }

    return assembleModel([
        ...createShellGeometry(shell, level),
        angularParts.build(),
        details.build(),
    ]).translate(0, VEHICLE_GROUND_Y, 0);
}
