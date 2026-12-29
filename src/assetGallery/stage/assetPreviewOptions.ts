import type { Asset } from '#/assetGallery/registry/assetTypes';
import type { DetailLevel } from '#/scene/lod/detailLevels';
import {
    VEHICLE_LAMPS_OFF,
    type VehicleLampState,
} from '#/scene/vehicles/models/vehicleSignalLamps';

/** Contains the choices of the user for one shown model. */
export interface AssetPreviewOptions {
    /** Lamps that are switched on. Turn signals and flashes blink. */
    readonly lamps: VehicleLampState;
    readonly level: DetailLevel;
    readonly paintIndex: number;
    readonly variant: number;
}

/** Returns the look of a model on its card. */
export function getDefaultPreviewOptions({
    defaultPaintIndex = 0,
}: Asset): AssetPreviewOptions {
    return {
        lamps: VEHICLE_LAMPS_OFF,
        level: 0,
        paintIndex: defaultPaintIndex,
        variant: 0,
    };
}
