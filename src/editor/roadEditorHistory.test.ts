import { describe, expect, it } from 'vitest';
import { cloneRoadNetwork } from './roadEditorHistory';
import { createEmptyRoadNetwork } from '#/state/roadEditorStore';

describe('road editor history snapshots', () => {
    it('clones every source graph collection by value', () => {
        const network = createEmptyRoadNetwork();
        const clone = cloneRoadNetwork(network);

        expect(clone).not.toBe(network);
        expect(clone.nodes).not.toBe(network.nodes);
        expect(clone.segments).not.toBe(network.segments);
        expect(clone.profiles).not.toBe(network.profiles);
        expect(clone.identity).not.toBe(network.identity);
        expect(clone).toEqual(network);
    });
});
