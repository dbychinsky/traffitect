import {
    useMemo,
    useState,
    useSyncExternalStore,
    type ReactElement,
} from 'react';
import type { RoadNodeId } from '#/roads/model';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import {
    generateAndEnableTrafficSignals,
    removeTrafficSignalController,
    restoreAutomaticTrafficSignalProgram,
    setTrafficSignalControllerEnabled,
    type TrafficSignalEditResult,
} from '#/state/trafficSignalEditing';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { validateTrafficSignalController } from '#/traffic/signals/trafficSignalProgram';
import {
    getTrafficSignalPresentationSnapshot,
    subscribeToTrafficSignalPresentation,
} from '#/traffic/signals/trafficSignalPresentation';
import styles from './EditorHud.module.css';

/** Displays the player-facing automatic traffic signal controls. */
export function AutomaticTrafficSignalSettings({
    layout,
    nodeId,
}: {
    readonly layout: 'desktop' | 'mobile';
    readonly nodeId: RoadNodeId | null;
}): ReactElement {
    const network = useRoadEditorStore((state) => state.network);
    const graph = useMemo(() => buildLaneGraph(network), [network]);
    const controller = network.trafficSignalControllers?.find(
        (candidate) => candidate.nodeId === nodeId,
    );
    const snapshot = useSyncExternalStore(
        subscribeToTrafficSignalPresentation,
        () =>
            nodeId === null
                ? null
                : getTrafficSignalPresentationSnapshot(nodeId),
        () => null,
    );
    const [error, setError] = useState<string | null>(null);
    const invalid =
        controller !== undefined &&
        validateTrafficSignalController(graph, controller) !== null;

    function showResult(result: TrafficSignalEditResult): void {
        setError(result.success ? null : result.error);
    }

    return (
        <section
            aria-label={
                layout === 'mobile'
                    ? 'Traffic light settings'
                    : 'Traffic Lights'
            }
            className={
                layout === 'mobile'
                    ? `${styles.mobileContextualSettings} ${styles.trafficSignalSettings}`
                    : `${styles.settings} ${styles.trafficSignalSettings}`
            }
        >
            <p aria-live="polite" className={styles.crosswalkInstruction}>
                {nodeId === null
                    ? 'Select a junction to configure traffic lights.'
                    : controller === undefined
                      ? 'Traffic signal control is off. Approach priority remains in effect.'
                      : !controller.enabled
                        ? 'Signal control disabled. Approach priority remains in effect.'
                        : invalid
                          ? 'Signal program invalid; the junction falls back to approach priority.'
                          : snapshot === null
                            ? 'Signal control enabled. Start traffic to run the program.'
                            : `Signal control enabled. ${snapshot.interval}; ${Math.ceil(snapshot.remainingSeconds)} s remaining.`}
            </p>
            {nodeId === null ? null : controller === undefined ? (
                <button
                    className={styles.segment}
                    type="button"
                    onClick={() =>
                        showResult(generateAndEnableTrafficSignals(nodeId))
                    }
                >
                    Install traffic lights
                </button>
            ) : (
                <div className={styles.segmented}>
                    <button
                        className={styles.segment}
                        type="button"
                        aria-pressed={controller.enabled}
                        onClick={() =>
                            showResult(
                                setTrafficSignalControllerEnabled(
                                    nodeId,
                                    !controller.enabled,
                                ),
                            )
                        }
                    >
                        {controller.enabled
                            ? 'Disable signals'
                            : 'Enable signals'}
                    </button>
                    <button
                        className={styles.segment}
                        type="button"
                        onClick={() =>
                            showResult(
                                restoreAutomaticTrafficSignalProgram(nodeId),
                            )
                        }
                    >
                        Restore automatic
                    </button>
                    <button
                        className={styles.segment}
                        type="button"
                        onClick={() => {
                            removeTrafficSignalController(nodeId);
                            setError(null);
                        }}
                    >
                        Remove controller
                    </button>
                </div>
            )}
            {error === null ? null : (
                <p role="alert" className={styles.crosswalkInstruction}>
                    {error}
                </p>
            )}
        </section>
    );
}
