import { describe, expect, it } from 'vitest';
import {
    DEFAULT_MAP_SETTINGS,
    REGION_PRESETS,
    UnavailableRegionError,
    resolveRegionPreset,
    type RegionId,
} from '#/config/regions/regionConfig';

describe('region configuration', () => {
    it('uses US right-hand traffic for new maps', () => {
        expect(DEFAULT_MAP_SETTINGS).toEqual({
            drivingSide: 'right',
            regionId: 'US',
        });
        expect(Object.isFrozen(DEFAULT_MAP_SETTINGS)).toBe(true);
    });

    it('registers only the implemented US runtime preset', () => {
        expect(Object.keys(REGION_PRESETS)).toEqual(['US']);
        expect(resolveRegionPreset('US')).toEqual({
            id: 'US',
            roadMarkingStandardId: 'US',
            rightOnRedPolicy: 'allowed',
            trafficSignStandardId: 'US',
        });
    });

    it('rejects reserved and unknown regions without falling back to US', () => {
        expect(() => resolveRegionPreset('EU')).toThrow(UnavailableRegionError);
        expect(() => resolveRegionPreset('unknown-region' as RegionId)).toThrow(
            'Region "unknown-region" is not implemented.',
        );
    });

    it('resolves deterministically without road-network input', () => {
        expect(resolveRegionPreset(DEFAULT_MAP_SETTINGS.regionId)).toBe(
            resolveRegionPreset(DEFAULT_MAP_SETTINGS.regionId),
        );
    });
});
