import { beforeEach, describe, expect, it } from 'vitest';
import { NEW_TOWN } from '#/gameplay/newTown';
import { parseMapFile, serializeRoadNetworkFile } from '#/persistence/mapFile';
import type { SidewalkType } from '#/roads/sidewalkTypes';
import { createRoadNetwork } from '#/roads/network';
import { useRoadEditorStore } from '#/state/roadEditorStore';

const editor = () => useRoadEditorStore.getState();
const getType = (id: string): SidewalkType | undefined =>
    editor().network.segments.find((segment) => segment.id === id)
        ?.sidewalkType;

describe('sidewalks in the road editor', () => {
    beforeEach(() => {
        editor().cancelRoad();
        editor().replaceNetwork(
            NEW_TOWN.initialNetwork,
            [],
            NEW_TOWN.initialScenery,
        );
        useRoadEditorStore.setState({
            isRoadUpgradeMode: false,
            selectedRoadProfile: 'two-lane',
            selectedSidewalkType: 'urban',
            sidewalkEdit: null,
            turnLaneEdit: null,
        });
    });

    it.each([
        ['urban', undefined],
        ['residential', 'residential'],
        ['none', 'none'],
    ] as const)('builds a road with type %s', (type, stored) => {
        editor().replaceNetwork(createRoadNetwork());
        editor().selectSidewalkType(type);
        editor().placeRoadPoint({ x: 0, z: 0 });
        editor().placeRoadPoint({ x: 12, z: 0 });

        expect(editor().network.segments).toHaveLength(1);
        expect(editor().network.segments[0].sidewalkType).toBe(stored);
    });

    it('changes the complete road and supports undo and redo', () => {
        const { network } = editor();
        editor().selectRoadUpgradeMode();
        editor().selectSidewalkType('residential');
        editor().upgradeRoadAtPoint({ x: 20, z: 0 });

        expect(getType('main-3')).toBe('residential');
        expect(editor().network.segments).toHaveLength(network.segments.length);
        expect(editor().selectedSidewalkType).toBe('urban');
        editor().undo();
        expect(editor().network).toEqual(network);
        editor().redo();
        expect(getType('main-3')).toBe('residential');
    });

    it('keeps the sidewalk when the road type changes', () => {
        editor().selectRoadUpgradeMode();
        editor().selectSidewalkType('none');
        editor().upgradeRoadAtPoint({ x: 0, z: 40 });
        editor().selectRoadUpgradeMode();
        useRoadEditorStore.setState({ selectedRoadProfile: 'four-lane' });
        editor().upgradeRoadAtPoint({ x: 0, z: 40 });

        const { segments } = editor().network;
        expect(segments.some(({ profile }) => profile === 'four-lane')).toBe(
            true,
        );
        expect(
            segments
                .filter(({ id }) => id.startsWith('central-2'))
                .every(({ sidewalkType }) => sidewalkType === 'none'),
        ).toBe(true);
    });

    it('explains why a highway cannot have a sidewalk', () => {
        const { network } = editor();
        editor().selectRoadUpgradeMode();
        editor().selectSidewalkType('urban');
        editor().upgradeRoadAtPoint({ x: -84, z: 50 });

        expect(editor().network).toBe(network);
        expect(editor().roadEditNotice).toMatch(/highway/i);
    });

    it('rejects a wider roadside on the yard of a building', () => {
        const { network } = editor();
        const [building] = NEW_TOWN.initialScenery.filter(
            ({ kind }) => kind === 'hardware-store',
        );
        editor().selectRoadUpgradeMode();
        editor().selectSidewalkType('residential');
        const results: string[] = [];
        // The building comes closer until only the present sidewalk fits.
        for (let z = 9; z > 2; z -= 0.1) {
            useRoadEditorStore.setState({
                network,
                roadEditNotice: null,
                scenery: [{ ...building, position: { x: 20, z } }],
            });
            editor().upgradeRoadAtPoint({ x: 20, z: 0 });
            results.push(editor().roadEditNotice ?? 'changed');
            if (results.at(-1) !== 'changed') break;
        }

        expect(results[0]).toBe('changed');
        expect(results.at(-1)).toMatch(/no room for this sidewalk/i);
        expect(editor().network).toBe(network);
    });

    it('survives export and import', () => {
        editor().selectRoadUpgradeMode();
        editor().selectSidewalkType('residential');
        editor().upgradeRoadAtPoint({ x: 20, z: 0 });
        const file = parseMapFile(
            serializeRoadNetworkFile(
                editor().network,
                [],
                NEW_TOWN.initialScenery,
            ),
        );

        if (file.kind !== 'road-network') throw new Error('Expected roads.');
        expect(
            file.network.segments.find(({ id }) => id === 'main-3')
                ?.sidewalkType,
        ).toBe('residential');
    });
});
