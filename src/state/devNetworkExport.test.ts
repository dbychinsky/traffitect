import { afterEach, describe, expect, it } from 'vitest';
import { insertRoadSegment, type RoadNetwork } from '#/roads/network';
import {
    exportRoadNetworkJson,
    registerDevNetworkExport,
} from '#/state/devNetworkExport';
import { useRoadEditorStore } from '#/state/roadEditorStore';

describe('devNetworkExport', () => {
    afterEach(() => {
        delete window.traffitect;
    });

    it('serializes the current network so it can be restored exactly', () => {
        const result = insertRoadSegment(
            useRoadEditorStore.getState().network,
            null,
            { x: 0, z: 0 },
            null,
            { x: 10, z: 0 },
            'four-lane',
        );

        if (!result.success) {
            throw new Error(result.error);
        }

        useRoadEditorStore.setState({ network: result.network });

        const restored: RoadNetwork = JSON.parse(exportRoadNetworkJson());

        expect(restored).toEqual(result.network);
    });

    it('exposes the export function on window in development', () => {
        registerDevNetworkExport();

        expect(window.traffitect?.exportNetwork()).toBe(
            exportRoadNetworkJson(),
        );
    });
});
