import { useGameModeStore } from '#/gameplay/gameModeStore';
import {
    serializeRoadNetworkFile,
    serializeScenarioFile,
} from '#/persistence/mapFile';
import { useRoadEditorStore } from '#/state/roadEditorStore';

/** Downloads the map of the active game mode as a file. */
export function exportCurrentMap(): void {
    const { mode, scenario, trafficDemandWeights } =
        useGameModeStore.getState();
    const { depots, network, scenery } = useRoadEditorStore.getState();

    if (mode === 'sandbox') {
        downloadJson(
            'traffitect-roads.json',
            serializeRoadNetworkFile(network, depots, scenery),
        );
        return;
    }

    downloadJson(
        `${scenario.id.replaceAll(/[^a-zA-Z0-9-]+/g, '-')}.json`,
        serializeScenarioFile({
            ...scenario,
            initialDepots: depots,
            initialNetwork: network,
            initialScenery: scenery,
            trafficRelationships: scenario.trafficRelationships.map(
                (relationship) => ({
                    ...relationship,
                    weight:
                        trafficDemandWeights[relationship.id] ??
                        relationship.weight,
                }),
            ),
        }),
    );
}

function downloadJson(fileName: string, json: string): void {
    const url: string = URL.createObjectURL(
        new Blob([json], { type: 'application/json' }),
    );
    const link: HTMLAnchorElement = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
}
