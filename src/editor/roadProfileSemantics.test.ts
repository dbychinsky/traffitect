import { describe, expect, it } from 'vitest';
import { resolveRoadProfileSemantics } from './roadProfileSemantics';

describe('road profile semantics', () => {
    it('maps current editor profiles with an explicit 2 m and 4 m lane policy', () => {
        expect(resolveRoadProfileSemantics('local')).toEqual({
            semanticId: 'local',
            label: 'Local road',
            directionalLaneCount: 1,
            totalLaneCount: 2,
            laneWidth: 1,
            width: 2,
            materialRole: 'road',
            markingPolicy: 'two-lane',
        });
        expect(resolveRoadProfileSemantics('wide')).toMatchObject({
            directionalLaneCount: 2,
            totalLaneCount: 4,
            laneWidth: 1,
            width: 4,
            materialRole: 'road',
            markingPolicy: 'four-lane',
        });
    });

    it('maps namespaced legacy profiles without changing their widths', () => {
        expect(
            resolveRoadProfileSemantics('region-01:legacy:local'),
        ).toMatchObject({
            semanticId: 'local',
            laneWidth: 0.6,
            width: 1.2,
            materialRole: 'road',
        });
        expect(
            resolveRoadProfileSemantics('region-01:legacy:wide'),
        ).toMatchObject({
            semanticId: 'wide',
            directionalLaneCount: 2,
            totalLaneCount: 4,
            laneWidth: 0.6,
            width: 2.4,
        });
        expect(
            resolveRoadProfileSemantics('region-01:legacy:highway'),
        ).toMatchObject({
            semanticId: 'highway',
            laneWidth: 0.6,
            width: 1.2,
            materialRole: 'highway',
        });
    });

    it('does not silently invent semantics for an unknown profile', () => {
        expect(resolveRoadProfileSemantics('express')).toBeUndefined();
        expect(
            resolveRoadProfileSemantics('region-01:legacy:express'),
        ).toBeUndefined();
    });
});
