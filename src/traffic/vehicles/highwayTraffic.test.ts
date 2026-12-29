import { describe, expect, it } from 'vitest';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import type { RoadNetwork } from '#/roads/network';
import type { RoadProfile } from '#/roads/model';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import {
    HEAVY_VEHICLE_SHARE,
    isHighwayRoute,
    selectHeavyVehicleTypeId,
} from '#/traffic/vehicles/highwayTraffic';

function isHighway(profiles: readonly RoadProfile[]): boolean {
    const network: RoadNetwork = {
        nodes: [...profiles, null].map((_, index) => ({
            id: `node-${index}`,
            point: { x: index * 20, z: 0 },
        })),
        segments: profiles.map((profile, index) => ({
            endNodeId: `node-${index + 1}`,
            id: `segment-${index}`,
            profile,
            startNodeId: `node-${index}`,
        })),
    };
    const graph = buildLaneGraph(network);
    const last: number = profiles.length - 1;
    const result = findShortestRoute(
        graph,
        { distance: 0, laneId: 'segment-0:forward:0' },
        { distance: 10, laneId: `segment-${last}:forward:0` },
    );
    if (!result.success) throw new Error('Expected a route.');

    return isHighwayRoute(network, graph, result.route);
}

describe('highway traffic', () => {
    it('recognises only routes that never leave the highway', () => {
        expect(isHighway(['highway', 'highway'])).toBe(true);
        expect(isHighway(['two-lane'])).toBe(false);
        expect(isHighway(['one-way-two-lane'])).toBe(false);
        expect(isHighway(['highway', 'one-way-two-lane'])).toBe(false);
    });

    it('sends a stable share of buses and trucks', () => {
        const types: readonly (string | undefined)[] = Array.from(
            { length: 600 },
            (_, index) => selectHeavyVehicleTypeId(`trip-${index}`),
        );
        const heavy = types.filter((type) => type !== undefined);

        expect(heavy.length / types.length).toBeCloseTo(HEAVY_VEHICLE_SHARE, 1);
        expect(new Set(heavy)).toEqual(new Set(['bus', 'truck']));
        expect(selectHeavyVehicleTypeId('trip-1')).toBe(
            selectHeavyVehicleTypeId('trip-1'),
        );
    });
});
