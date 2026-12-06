import { describe, expect, it } from 'vitest';
import { createRoadNetwork } from '#/roads/network';
import {
    createLaneUseControlSignContext,
    resolveNetworkLaneUseControlSigns,
} from '#/scene/roads/laneUseControlSignResolution';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';

describe('lane-use control sign resolution', () => {
    it('treats pedestrian crossing signs as placement obstacles', () => {
        const network = createRoadNetwork();
        const context = createLaneUseControlSignContext(network, [
            { x: 3, z: 4 },
        ]);

        expect(context.obstaclePositions).toContainEqual({ x: 3, z: 4 });
    });

    it('resolves an empty network without signs or diagnostics', () => {
        const network = createRoadNetwork();
        const resolution = resolveNetworkLaneUseControlSigns(
            network,
            buildLaneGraph(network),
            'US',
        );

        expect(resolution.signs).toEqual([]);
        expect(resolution.diagnostics).toEqual([]);
    });
});
