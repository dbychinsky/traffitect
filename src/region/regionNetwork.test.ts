import { describe, expect, it } from 'vitest';
import { REGION_01 } from './regionDefinition';
import { createRegionNetwork } from './regionNetwork';

describe('createRegionNetwork', () => {
    it('preserves the authored Region 01 source identities', () => {
        const result = createRegionNetwork(REGION_01);

        expect(result.ok).toBe(true);
        if (!result.ok) {
            return;
        }

        expect(result.network.identity?.networkId).toBe('region-01');
        expect(Object.keys(result.network.nodes)).toEqual([
            'node-1',
            'node-2',
            'node-3',
            'node-4',
            'node-5',
            'node-6',
            'node-7',
        ]);
        expect(Object.keys(result.network.segments)).toEqual([
            'segment-1',
            'segment-2',
            'segment-3',
            'segment-4',
            'segment-5',
            'segment-6',
        ]);
        expect(result.network.segments['segment-1']?.profileId).toBe(
            'region-01:legacy:highway',
        );
        expect(result.profileBindings).toHaveLength(3);
    });
});
