import type { RoadMarkingStandardId } from '#/roads/markings/roadMarkingStandards';
import type { TrafficSignStandardId } from '#/config/regions/trafficSignPresentation';
import type { TrafficSignalRightOnRedPolicy } from '#/traffic/signals/trafficSignalProgram';

/**
 * Identifies a geographic road-system region.
 *
 * A region describes map-wide presentation and traffic-rule defaults.
 * It does not describe a road profile or a connection context.
 */
export type RegionId = 'US' | 'EU';

/**
 * Identifies the side of the road on which vehicles travel.
 *
 * Driving side is a map setting rather than a property inferred from region.
 */
export type DrivingSide = 'left' | 'right';

/**
 * Contains persistent settings that apply to one map.
 */
export interface MapSettings {
    readonly drivingSide: DrivingSide;
    readonly regionId: RegionId;
}

/**
 * Contains the region presets implemented by the application.
 */
export type ImplementedRegionId = 'US';

/**
 * Selects regional road presentation and traffic policies.
 *
 * Future traffic-sign rendering resolves its presentation from this preset,
 * while semantic sign meaning remains a domain concern.
 */
export interface RegionPreset {
    readonly id: ImplementedRegionId;
    readonly roadMarkingStandardId: RoadMarkingStandardId;
    readonly trafficSignStandardId: TrafficSignStandardId;
    readonly rightOnRedPolicy: TrafficSignalRightOnRedPolicy;
}

/**
 * Reports a request for a region that has no runtime preset.
 */
export class UnavailableRegionError extends Error {
    constructor(regionId: string) {
        super(`Region "${regionId}" is not implemented.`);
        this.name = 'UnavailableRegionError';
    }
}

/**
 * Provides the settings assigned to new maps.
 */
export const DEFAULT_MAP_SETTINGS: MapSettings = Object.freeze({
    drivingSide: 'right',
    regionId: 'US',
});

/**
 * Registers the presets that are currently safe to select at runtime.
 *
 * Europe remains a reserved RegionId until its road-marking standard and
 * regional presentation rules are implemented.
 */
export const REGION_PRESETS: Readonly<
    Record<ImplementedRegionId, RegionPreset>
> = Object.freeze({
    US: Object.freeze({
        id: 'US',
        rightOnRedPolicy: 'allowed',
        roadMarkingStandardId: 'US',
        trafficSignStandardId: 'US',
    }),
});

/**
 * Resolves the runtime preset for the selected map region.
 *
 * The function deliberately rejects unavailable regions instead of falling
 * back to the US preset.
 */
export function resolveRegionPreset(regionId: RegionId): RegionPreset {
    const preset: RegionPreset | undefined =
        regionId === 'US' ? REGION_PRESETS.US : undefined;

    if (preset === undefined) {
        throw new UnavailableRegionError(regionId);
    }

    return preset;
}
