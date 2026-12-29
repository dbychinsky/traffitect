import { describe, expect, it } from 'vitest';
import { insertRoadSegment, type RoadNetwork } from '#/roads/network';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import {
    buildSpeedLimitSigns,
    type SpeedLimitSign,
} from '#/roads/speedLimitSigns';
import { setRoadSpeedLimit } from '#/roads/speedLimits';
import type { RoadPoint } from '#/roads/model';
import { createHighwayNetwork } from '#/test/fixtures/highwayNetwork';

const NETWORK: RoadNetwork = createHighwayNetwork();

function buildSigns(
    network: RoadNetwork,
    obstacles: readonly RoadPoint[] = [],
): ReadonlyMap<string, SpeedLimitSign> {
    return new Map(
        buildSpeedLimitSigns(
            network,
            createRoadRenderLayout(network),
            'US',
            obstacles,
        ).map((sign) => [sign.id.replace('speed-limit:', ''), sign]),
    );
}

describe('buildSpeedLimitSigns', () => {
    it('places a sign at each start of a road and after a change', () => {
        const signs = buildSigns(NETWORK);

        expect([...signs.keys()].sort()).toEqual([
            'highway-1:forward',
            'highway-2:forward',
            'street-1:backward',
            'street-1:forward',
            'street-2:backward',
            'street-2:forward',
        ]);
        expect(signs.get('highway-2:forward')).toMatchObject({
            size: 'freeway',
            speedLimit: 55,
        });
        expect(signs.get('street-2:forward')).toMatchObject({
            size: 'single-lane',
            speedLimit: 25,
        });
    });

    it('stands on the right side of the traffic, beside the pavement', () => {
        const signs = buildSigns(NETWORK);
        const highway = signs.get('highway-1:forward')!;
        const eastbound = signs.get('street-1:forward')!;
        const westbound = signs.get('street-2:backward')!;

        // Traffic along positive z has its right side at negative x.
        expect(highway.headingRadians).toBeCloseTo(Math.PI / 2, 6);
        expect(highway.position.x).toBeLessThan(-0.9375);
        expect(eastbound.position.z).toBeGreaterThan(0.625);
        expect(westbound.position.z).toBeLessThan(-0.625);
    });

    it('needs no sign at a junction of roads with one limit', () => {
        const street: RoadNetwork = {
            ...NETWORK,
            segments: NETWORK.segments.map((segment) => ({
                ...segment,
                profile: 'two-lane',
            })),
        };

        expect([...buildSigns(street).keys()].sort()).toEqual([
            'highway-1:forward',
            'highway-2:backward',
            'street-1:forward',
            'street-2:backward',
        ]);
    });

    it('marks a change of the limit in the middle of a road', () => {
        const result = insertRoadSegment(
            { nodes: [], segments: [] },
            null,
            { x: -15, z: 0 },
            null,
            { x: 0, z: 0 },
            'two-lane',
        );
        if (!result.success) throw new Error(result.error);
        const longer = insertRoadSegment(
            result.network,
            result.network.nodes[1].id,
            { x: 0, z: 0 },
            null,
            { x: 15, z: 0 },
            'two-lane',
        );
        if (!longer.success) throw new Error(longer.error);
        const [first, second] = longer.network.segments;
        const countSigns = (network: RoadNetwork): number =>
            buildSigns(network).size;

        expect(countSigns(longer.network)).toBe(2);
        const signs = buildSigns(
            setRoadSpeedLimit(longer.network, second.id, 40),
        );
        expect(signs.get(`${second.id}:forward`)?.speedLimit).toBe(40);
        expect(signs.get(`${first.id}:backward`)?.speedLimit).toBe(25);
    });

    it('moves along the road past an obstacle and skips a short road', () => {
        const id: string = 'street-2:forward';
        const { position } = buildSigns(NETWORK).get(id)!;
        const moved = buildSigns(NETWORK, [position]).get(id)!;

        expect(moved.position.x).toBeGreaterThan(position.x + 0.5);
        expect(moved.position.z).toBeCloseTo(position.z, 6);

        const short: RoadNetwork = {
            ...NETWORK,
            nodes: NETWORK.nodes.map((node) =>
                node.id === 'east' ? { ...node, point: { x: 3, z: 0 } } : node,
            ),
        };
        expect(buildSigns(short).has(id)).toBe(false);
    });
});
