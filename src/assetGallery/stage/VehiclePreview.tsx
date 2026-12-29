import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, type ReactElement } from 'react';
import { Color, Matrix4 } from 'three';
import type { AssetModel } from '#/assetGallery/registry/assetTypes';
import type { AssetPreviewOptions } from '#/assetGallery/stage/assetPreviewOptions';
import { VEHICLE_GROUND_Y } from '#/scene/vehicles/models/vehicleBodyGeometry';
import {
    createVehicleBodyInstances,
    type VehicleBodyInstances,
} from '#/scene/vehicles/models/vehicleBodyInstances';
import {
    getVehicleLampState,
    VEHICLE_LAMP_IDS,
    type VehicleLampState,
} from '#/scene/vehicles/models/vehicleSignalLamps';
import { vehiclePaintColors } from '#/shared/theme/colors';

/** Time between two pairs of headlight flashes. */
const FLASH_REPEAT_SECONDS: number = 1.6;

const PLACEMENT: Matrix4 = new Matrix4().makeTranslation(
    0,
    -VEHICLE_GROUND_Y,
    0,
);

let sharedInstances: VehicleBodyInstances | null = null;

interface VehiclePreviewProps {
    readonly model: Extract<AssetModel, { kind: 'vehicle' }>;
    readonly options: AssetPreviewOptions;
}

/** Renders one vehicle with the same instances that draw the traffic. */
export function VehiclePreview({
    model: { styleIndex, typeId },
    options: { lamps, level, paintIndex },
}: VehiclePreviewProps): ReactElement {
    // Only one vehicle is visible at a time, on a card or in the viewer.
    const instances: VehicleBodyInstances = (sharedInstances ??=
        createVehicleBodyInstances(1));

    const draw = (lit: VehicleLampState | null): void => {
        const style = instances.styles[typeId][styleIndex];
        for (const batch of instances.batches) batch.reset();
        style.bodies[level].add(
            PLACEMENT,
            new Color(vehiclePaintColors[paintIndex]),
        );
        style.shadows[level === 2 ? 'far' : 'near'].add(PLACEMENT);
        if (level < 2) instances.contactShadows[typeId].add(PLACEMENT);
        for (const id of VEHICLE_LAMP_IDS) {
            if (lit?.[id]) style.lamps[id].add(PLACEMENT);
        }
        for (const batch of instances.batches) batch.commit();
    };
    useLayoutEffect(() => draw(null));
    useFrame(({ clock }) => {
        if (Object.values(lamps).some(Boolean)) {
            draw(getLitLamps(lamps, clock.elapsedTime));
        }
    });

    return <primitive dispose={null} object={instances.group} />;
}

/** Lets the switched lamps blink as they do in traffic. */
function getLitLamps(
    { brake, headlightFlash, left, right }: VehicleLampState,
    timeSeconds: number,
): VehicleLampState {
    return getVehicleLampState(
        {
            brakeLights: brake,
            hazardLights: left && right,
            headlightFlash,
            headlightFlashElapsedSeconds: timeSeconds % FLASH_REPEAT_SECONDS,
            headlights: false,
            tailLights: false,
            turnSignal: left === right ? null : left ? 'left' : 'right',
        },
        timeSeconds,
    );
}
