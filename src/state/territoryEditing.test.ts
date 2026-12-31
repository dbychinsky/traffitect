import { beforeEach, describe, expect, it } from 'vitest';
import { NEW_TOWN } from '#/gameplay/newTown';
import { parseMapFile, serializeRoadNetworkFile } from '#/persistence/mapFile';
import { resolveLandscape } from '#/scenery/landscape';
import { describeRoadPreviewRejection } from '#/state/roadEditMessages';
import { useRoadEditorStore } from '#/state/roadEditorStore';

const getLandscape = () => {
    const { network, scenery } = useRoadEditorStore.getState();

    return resolveLandscape(scenery, network);
};

/** Builds a road north of the shopping center and west of Central Street. */
function build(x: number, startZ: number, endZ: number): void {
    const editor = useRoadEditorStore.getState();
    editor.placeRoadPoint({ x, z: startZ });
    editor.placeRoadPoint({ x, z: endZ });
}

describe('roads beside buildings in the editor', () => {
    beforeEach(() => {
        const { cancelRoad, replaceNetwork } = useRoadEditorStore.getState();
        cancelRoad();
        replaceNetwork(NEW_TOWN.initialNetwork, [], NEW_TOWN.initialScenery);
        useRoadEditorStore.setState({ selectedRoadProfile: 'two-lane' });
    });

    it('rejects a road through a building with a clear reason', () => {
        const { network } = useRoadEditorStore.getState();
        build(-6.5, -14, -4);
        const { draft, network: after } = useRoadEditorStore.getState();

        expect(after).toBe(network);
        expect(draft?.previewValidation).toEqual({
            isValid: false,
            reason: 'blocked-by-building',
        });
        expect(describeRoadPreviewRejection('blocked-by-building')).toMatch(
            /building/i,
        );
    });

    it('restores the landscaping with undo and redo', () => {
        const before = getLandscape();
        // The street takes the greenery on the closed side of the center.
        build(-11.45, -14, -3);
        const changed = getLandscape();

        expect(changed).not.toEqual(before);
        expect(useRoadEditorStore.getState().scenery).toBe(
            NEW_TOWN.initialScenery,
        );
        useRoadEditorStore.getState().undo();
        expect(getLandscape()).toEqual(before);
        useRoadEditorStore.getState().redo();
        expect(getLandscape()).toEqual(changed);
    });

    it('gives a loaded map the same landscaping', () => {
        const { network, scenery } = useRoadEditorStore.getState();
        const file = serializeRoadNetworkFile(network, [], scenery);
        const map = parseMapFile(file);

        expect(file).not.toContain('department-store-1:front');
        if (map.kind !== 'road-network') throw new Error('Expected roads.');
        expect(resolveLandscape(map.scenery, map.network)).toEqual(
            getLandscape(),
        );
    });
});
