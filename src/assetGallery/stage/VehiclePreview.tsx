import { useLayoutEffect, type ReactElement } from 'react';
import { Color, Matrix4 } from 'three';
import type { AssetModel } from '#/assetGallery/registry/assetTypes';
import type { AssetPreviewOptions } from '#/assetGallery/stage/assetPreviewOptions';
import { VEHICLE_GROUND_Y } from '#/scene/vehicles/models/vehicleBodyGeometry';
import {
    createVehicleBodyInstances,
    type VehicleBodyInstances,
} from '#/scene/vehicles/models/vehicleBodyInstances';
import { VEHICLE_LAMP_IDS } from '#/scene/vehicles/models/vehicleSignalLamps';
import { vehiclePaintColors } from '#/shared/theme/colors';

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
    // The stage draws only one card at a time.
    const instances: VehicleBodyInstances = (sharedInstances ??=
        createVehicleBodyInstances(1));

    useLayoutEffect(() => {
        const style = instances.styles[typeId][styleIndex];
        for (const batch of instances.batches) batch.reset();
        style.bodies[level].add(
            PLACEMENT,
            new Color(vehiclePaintColors[paintIndex]),
        );
        style.shadows[level === 2 ? 'far' : 'near'].add(PLACEMENT);
        if (level < 2) instances.contactShadows[typeId].add(PLACEMENT);
        for (const id of VEHICLE_LAMP_IDS) {
            if (lamps[id]) style.lamps[id].add(PLACEMENT);
        }
        for (const batch of instances.batches) batch.commit();
    });

    return <primitive dispose={null} object={instances.group} />;
}
