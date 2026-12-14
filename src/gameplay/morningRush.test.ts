import { describe, expect, it } from 'vitest';
import { MORNING_RUSH } from '#/gameplay/morningRush';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';

describe('Morning Rush scenario definition', () => {
    it('defines an immutable network with valid connected lanes', () => {
        const network = MORNING_RUSH.initialNetwork;
        const nodeIds = new Set(network.nodes.map((node) => node.id));
        const graph = buildLaneGraph(network);

        expect(Object.isFrozen(MORNING_RUSH)).toBe(true);
        expect(Object.isFrozen(network)).toBe(true);
        expect(Object.isFrozen(network.nodes)).toBe(true);
        expect(Object.isFrozen(network.segments)).toBe(true);
        expect(network.nodes.every((node) => Object.isFrozen(node.point))).toBe(
            true,
        );
        expect(
            network.segments.every(
                (segment) =>
                    nodeIds.has(segment.startNodeId) &&
                    nodeIds.has(segment.endNodeId) &&
                    Object.isFrozen(segment),
            ),
        ).toBe(true);
        expect(graph.lanes.length).toBeGreaterThan(0);
        expect(graph.connections.length).toBeGreaterThan(0);
    });
});
