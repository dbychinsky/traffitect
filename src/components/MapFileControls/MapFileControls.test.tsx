import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MapFileControls } from '#/components/MapFileControls';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import { NORTH_VILLAGE } from '#/test/fixtures/northVillage';
import type { ScenarioDefinition } from '#/gameplay/scenarioDefinition';
import {
    parseMapFile,
    serializeRoadNetworkFile,
    serializeScenarioFile,
} from '#/persistence/mapFile';
import { createRoadNetwork } from '#/roads/network';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { useLoadingStore } from '#/state/loadingStore';

const CUSTOM_SCENARIO: ScenarioDefinition = {
    ...NORTH_VILLAGE,
    id: 'custom scenario',
    name: 'Custom scenario',
};

describe('MapFileControls', () => {
    beforeEach(() => {
        useRoadEditorStore.setState({
            network: createRoadNetwork(),
            redoStack: [],
            undoStack: [],
        });
        useGameModeStore.setState({
            mode: 'sandbox',
            sandbox: null,
            scenario: NORTH_VILLAGE,
        });
    });

    afterEach(async () => {
        await waitFor(() =>
            expect(useLoadingStore.getState().message).toBeNull(),
        );
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('imports a road network that can be undone', async () => {
        importJson(serializeRoadNetworkFile(NORTH_VILLAGE.initialNetwork));

        await waitFor(() =>
            expect(useRoadEditorStore.getState().network).toEqual(
                NORTH_VILLAGE.initialNetwork,
            ),
        );
        expect(useRoadEditorStore.getState().undoStack).toHaveLength(1);
        expect(useGameModeStore.getState().mode).toBe('sandbox');
    });

    it('loads a scenario after confirmation', async () => {
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        importJson(serializeScenarioFile(CUSTOM_SCENARIO));

        await waitFor(() =>
            expect(useGameModeStore.getState().mode).toBe('scenario'),
        );
        expect(useGameModeStore.getState().scenario).toEqual(CUSTOM_SCENARIO);
    });

    it('keeps the map when a scenario is not confirmed', async () => {
        const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
        importJson(serializeScenarioFile(CUSTOM_SCENARIO));

        await waitFor(() => expect(confirm).toHaveBeenCalledOnce());
        expect(useGameModeStore.getState().mode).toBe('sandbox');
        expect(useGameModeStore.getState().scenario).toBe(NORTH_VILLAGE);
    });

    it('reports an invalid file without changing the map', async () => {
        importJson('{not-json');

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'not valid JSON',
        );
        expect(useRoadEditorStore.getState().network.segments).toEqual([]);
    });

    it('exports a scenario with the current roads and demand', async () => {
        useGameModeStore.getState().loadScenario(CUSTOM_SCENARIO);
        useRoadEditorStore.getState().replaceNetwork(createRoadNetwork());
        useGameModeStore
            .getState()
            .setTrafficDemandWeight('west-to-employment', 73);
        const blobs: Blob[] = [];
        vi.stubGlobal(
            'URL',
            Object.assign(URL, {
                createObjectURL: (blob: Blob) => {
                    blobs.push(blob);
                    return 'blob:map';
                },
                revokeObjectURL: () => undefined,
            }),
        );
        const downloads: string[] = [];
        vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(
            function (this: HTMLAnchorElement) {
                downloads.push(this.download);
            },
        );
        render(<MapFileControls />);
        fireEvent.click(
            screen.getByRole('button', { name: 'Export scenario' }),
        );

        expect(downloads).toEqual(['custom-scenario.json']);
        const file = parseMapFile((await blobs[0]?.text()) ?? '');
        if (file.kind !== 'scenario') throw new Error('Expected a scenario.');
        expect(file.scenario.name).toBe('Custom scenario');
        expect(file.scenario.initialNetwork.segments).toEqual([]);
        expect(
            file.scenario.trafficRelationships.find(
                (relationship) => relationship.id === 'west-to-employment',
            )?.weight,
        ).toBe(73);
    });
});

function importJson(json: string): void {
    render(<MapFileControls />);
    fireEvent.change(screen.getByLabelText('Map file'), {
        target: { files: [new File([json], 'map.json')] },
    });
}
