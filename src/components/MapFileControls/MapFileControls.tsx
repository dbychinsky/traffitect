import {
    useRef,
    useState,
    type ChangeEvent,
    type ReactElement,
    type RefObject,
} from 'react';
import { isAsymmetricRoadToolsEnabled } from '#/config/asymmetricRoadFeature';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import {
    parseMapFile,
    serializeRoadNetworkFile,
    serializeScenarioFile,
    type MapFile,
} from '#/persistence/mapFile';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import styles from './MapFileControls.module.css';

/**
 * Saves the current map to a file and loads maps from files.
 *
 * Sandbox saves its roads, depots, and scenery. A scenario is saved completely,
 * with the current map and traffic demand.
 */
export function MapFileControls(): ReactElement {
    const mode = useGameModeStore((state) => state.mode);
    const inputRef: RefObject<HTMLInputElement | null> =
        useRef<HTMLInputElement>(null);
    const [error, setError] = useState<string | null>(null);

    async function importFile(
        event: ChangeEvent<HTMLInputElement>,
    ): Promise<void> {
        const input: HTMLInputElement = event.currentTarget;
        const file: File | undefined = input.files?.[0];
        if (file === undefined) return;

        try {
            const json: string = await file.text();
            applyMapFile(
                parseMapFile(json, {
                    allowAsymmetricProfiles: isAsymmetricRoadToolsEnabled(),
                }),
            );
            setError(null);
        } catch (reason) {
            setError(
                reason instanceof Error
                    ? reason.message
                    : 'The file could not be imported.',
            );
        } finally {
            // Lets the player choose the same file again.
            input.value = '';
        }
    }

    return (
        <section className={styles.root}>
            <button type="button" onClick={() => inputRef.current?.click()}>
                Import from file
            </button>
            <button type="button" onClick={exportCurrentMap}>
                {mode === 'scenario' ? 'Export scenario' : 'Export roads'}
            </button>
            <input
                ref={inputRef}
                aria-label="Map file"
                accept="application/json,.json"
                hidden
                type="file"
                onChange={(event) => void importFile(event)}
            />
            {error === null ? null : (
                <p className={styles.error} role="alert">
                    {error}
                </p>
            )}
        </section>
    );
}

function applyMapFile(file: MapFile): void {
    if (file.kind === 'road-network') {
        useRoadEditorStore
            .getState()
            .replaceNetwork(file.network, file.depots, file.scenery);
        return;
    }

    const isConfirmed: boolean = window.confirm(
        useGameModeStore.getState().mode === 'sandbox'
            ? `Load ${file.scenario.name}? Current traffic will be reset. Your Sandbox roads will be preserved.`
            : `Load ${file.scenario.name}? Scenario edits and traffic will be lost.`,
    );
    if (isConfirmed) {
        useGameModeStore.getState().loadScenario(file.scenario);
    }
}

function exportCurrentMap(): void {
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
