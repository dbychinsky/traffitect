import { describe, expect, it } from 'vitest';
import {
    createTrafficSignId,
    getTrafficSignForApproach,
    pruneTrafficSigns,
    removeTrafficSign,
    setTrafficSign,
    type TrafficSign,
} from '#/roads/trafficSigns';
import type { RoadNetwork } from '#/roads/network';

describe('traffic sign lifecycle', () => {
    it('replaces a sign without creating a duplicate approach control', () => {
        const network: RoadNetwork = createApproachNetwork();
        const stopSign: TrafficSign = createSign('stop');
        const yieldSign: TrafficSign = createSign('yield');

        const withStop = setTrafficSign(network, stopSign);
        expect(withStop.success).toBe(true);
        if (!withStop.success) {
            return;
        }

        const withYield = setTrafficSign(withStop.network, yieldSign);

        expect(withYield.success).toBe(true);
        if (!withYield.success) {
            return;
        }

        expect(withYield.network.trafficSigns).toHaveLength(1);
        expect(getTrafficSignForApproach(withYield.network, stopSign)).toEqual(
            expect.objectContaining({ type: 'yield' }),
        );
        expect(withYield.network.trafficSigns?.[0]?.id).toBe(
            createTrafficSignId(stopSign),
        );
    });

    it('rejects a sign on a missing or non-incoming approach', () => {
        const network: RoadNetwork = createApproachNetwork();
        const invalidSign: TrafficSign = {
            ...createSign('stop'),
            nodeId: 'missing',
        };

        expect(setTrafficSign(network, invalidSign)).toEqual({
            error: 'invalid-approach',
            success: false,
        });
        expect(
            setTrafficSign(network, {
                ...createSign('yield'),
                segmentId: 'outgoing',
            }),
        ).toEqual({
            error: 'invalid-approach',
            success: false,
        });
    });

    it('removes signs and prunes orphaned or duplicate entries', () => {
        const network: RoadNetwork = {
            ...createApproachNetwork(),
            trafficSigns: [
                createSign('stop'),
                createSign('yield'),
                { ...createSign('stop'), segmentId: 'missing' },
            ],
        };

        const prunedNetwork: RoadNetwork = {
            ...network,
            trafficSigns: pruneTrafficSigns(network),
        };

        expect(prunedNetwork.trafficSigns).toHaveLength(1);
        expect(
            removeTrafficSign(prunedNetwork, {
                nodeId: 'junction',
                segmentId: 'approach',
            }).trafficSigns,
        ).toEqual([]);
    });
});

function createApproachNetwork(): RoadNetwork {
    return {
        nodes: [
            { id: 'outer', point: { x: -5, z: 0 } },
            { id: 'junction', point: { x: 0, z: 0 } },
            { id: 'other', point: { x: 0, z: 5 } },
        ],
        segments: [
            {
                endNodeId: 'junction',
                id: 'approach',
                profile: 'two-lane',
                startNodeId: 'outer',
            },
            {
                endNodeId: 'other',
                id: 'outgoing',
                profile: 'one-way-one-lane',
                startNodeId: 'junction',
            },
        ],
    };
}

function createSign(type: TrafficSign['type']): TrafficSign {
    return {
        headingRadians: 0,
        id: 'temporary',
        nodeId: 'junction',
        position: { x: -0.5, z: 0.8 },
        segmentId: 'approach',
        type,
    };
}
