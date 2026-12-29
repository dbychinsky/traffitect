import { describe, expect, it } from 'vitest';
import {
    insertRoadSegment,
    removeRoadSection,
    type RoadNetwork,
} from '#/roads/network';
import {
    DEFAULT_SPEED_LIMITS,
    getRoadSpeedLimit,
    isSpeedLimit,
    setRoadSpeedLimit,
    SPEED_LIMITS,
} from '#/roads/speedLimits';
import { fromMilesPerHour } from '#/shared/speed';
import { createHighwayNetwork } from '#/test/fixtures/highwayNetwork';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';

const ROAD: RoadNetwork = {
    nodes: [
        { id: 'west', point: { x: -10, z: 0 } },
        { id: 'east', point: { x: 10, z: 0 } },
    ],
    segments: [
        {
            endNodeId: 'east',
            id: 'road',
            profile: 'two-lane',
            startNodeId: 'west',
        },
    ],
};

function getLimits({ segments }: RoadNetwork): readonly number[] {
    return segments.map(getRoadSpeedLimit);
}

/** Adds a side road, which divides the road at its middle. */
function divide(network: RoadNetwork): RoadNetwork {
    const result = insertRoadSegment(
        network,
        null,
        { x: 0, z: 0 },
        null,
        { x: 0, z: 2 },
        'two-lane',
    );
    if (!result.success) throw new Error(result.error);

    return result.network;
}

function removeSideRoad(network: RoadNetwork): RoadNetwork {
    const { id } = network.segments.at(-1)!;
    const result = removeRoadSection(network, id, { x: 0, z: 1 });
    if (!result.success) throw new Error(result.error);

    return result.network;
}

describe('speed limits', () => {
    it('offers multiples of five and a valid default for every profile', () => {
        expect(SPEED_LIMITS[0]).toBe(15);
        expect(SPEED_LIMITS.at(-1)).toBe(70);
        expect(SPEED_LIMITS.every((limit) => limit % 5 === 0)).toBe(true);
        expect(Object.values(DEFAULT_SPEED_LIMITS).every(isSpeedLimit)).toBe(
            true,
        );
        expect(DEFAULT_SPEED_LIMITS.highway).toBeGreaterThan(
            DEFAULT_SPEED_LIMITS['four-lane'],
        );
    });

    it('sets a limit and does not store the limit of the profile', () => {
        const slow: RoadNetwork = setRoadSpeedLimit(ROAD, 'road', 15);

        expect(slow.segments[0].speedLimit).toBe(15);
        expect(setRoadSpeedLimit(slow, 'road', 25)).toEqual(ROAD);
        expect(setRoadSpeedLimit(slow, 'road', null)).toEqual(ROAD);
    });

    it.each([
        ['road', 25],
        ['road', null],
        ['road', 27],
        ['unknown', 15],
    ])('keeps the network without a change (%s, %s)', (id, limit) => {
        expect(setRoadSpeedLimit(ROAD, id, limit)).toBe(ROAD);
    });

    it('gives every lane its limit in world units per second', () => {
        const network: RoadNetwork = setRoadSpeedLimit(
            createHighwayNetwork(),
            'street-1',
            30,
        );
        const limits = new Map(
            buildLaneGraph(network).lanes.map(({ segmentId, speedLimit }) => [
                segmentId,
                speedLimit,
            ]),
        );

        expect(limits.get('street-1')).toBe(fromMilesPerHour(30));
        expect(limits.get('street-2')).toBe(fromMilesPerHour(25));
        expect(limits.get('highway-1')).toBe(fromMilesPerHour(55));
    });

    it('keeps the limit when a road is divided and joined again', () => {
        const network: RoadNetwork = setRoadSpeedLimit(ROAD, 'road', 40);
        const divided: RoadNetwork = divide(network);

        expect(getLimits(divided)).toEqual([40, 40, 25]);
        expect(getLimits(removeSideRoad(divided))).toEqual([40]);
    });

    it('does not join two roads with different limits', () => {
        const divided: RoadNetwork = divide(ROAD);
        const changed: RoadNetwork = setRoadSpeedLimit(
            divided,
            divided.segments[1].id,
            40,
        );

        expect(getLimits(removeSideRoad(changed))).toEqual([25, 40]);
    });

    it('keeps the limit on the part that remains after a removal', () => {
        const network: RoadNetwork = setRoadSpeedLimit(ROAD, 'road', 40);
        const result = removeRoadSection(network, 'road', { x: 9, z: 0 });
        if (!result.success) throw new Error(result.error);

        expect(result.removedLength).toBeLessThan(20);
        expect(getLimits(result.network)).toEqual([40]);
    });
});
