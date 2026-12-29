import type { DetailLevel } from '#/scene/lod/detailLevels';
import type { VehicleLampState } from '#/scene/vehicles/models/vehicleSignalLamps';

/** Contains the look of one drawn model. */
export interface AssetPreviewOptions {
    /** Lamps that are lit. */
    readonly lamps: VehicleLampState;
    readonly level: DetailLevel;
    readonly paintIndex: number;
    readonly variant: number;
}
