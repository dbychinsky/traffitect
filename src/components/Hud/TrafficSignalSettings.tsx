import {
    useMemo,
    useState,
    useSyncExternalStore,
    type ReactElement,
} from 'react';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import type { RoadNodeId } from '#/roads/model';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import {
    addTrafficSignalPhase,
    generateAndEnableTrafficSignals,
    removeTrafficSignalController,
    removeTrafficSignalPhase,
    restoreAutomaticTrafficSignalProgram,
    setTrafficSignalControllerEnabled,
    setTrafficSignalPhaseDuration,
    setTrafficSignalTransitionDurations,
    toggleTrafficSignalPhaseMovement,
} from '#/state/trafficSignalEditing';
import {
    validateTrafficSignalController,
    MIN_SIGNAL_ALL_RED_SECONDS,
    MIN_SIGNAL_YELLOW_SECONDS,
    type JunctionTrafficSignalController,
} from '#/traffic/signals/trafficSignalProgram';
import styles from './EditorHud.module.css';
import {
    getTrafficSignalPresentationSnapshot,
    subscribeToTrafficSignalPresentation,
} from '#/traffic/signals/trafficSignalPresentation';

interface TrafficSignalSettingsProps {
    readonly layout: 'desktop' | 'mobile';
    readonly nodeId: RoadNodeId | null;
}

export function TrafficSignalSettings({
    layout,
    nodeId,
}: TrafficSignalSettingsProps): ReactElement {
    const network = useRoadEditorStore((state) => state.network);
    const activeSnapshot = useSyncExternalStore(
        subscribeToTrafficSignalPresentation,
        () =>
            nodeId === null
                ? null
                : getTrafficSignalPresentationSnapshot(nodeId),
        () => null,
    );
    const graph = useMemo(() => buildLaneGraph(network), [network]);
    const controller: JunctionTrafficSignalController | undefined =
        network.trafficSignalControllers?.find(
            (candidate) => candidate.nodeId === nodeId,
        );
    const phases = useMemo(
        () => controller?.phases ?? [],
        [controller?.phases],
    );
    const validationError =
        controller === undefined
            ? null
            : validateTrafficSignalController(graph, controller);
    const [selectedPhaseId, setSelectedPhaseId] = useState<string | null>(null);
    const [editError, setEditError] = useState<string | null>(null);
    const selectedPhase =
        phases.find((phase) => phase.id === selectedPhaseId) ?? phases[0];
    const nodeMovements = useMemo(
        () =>
            nodeId === null
                ? []
                : graph.connections.filter(
                      (connection) => connection.nodeId === nodeId,
                  ),
        [graph.connections, nodeId],
    );

    function showEditResult(result: {
        readonly success: boolean;
        readonly error?: string;
    }): void {
        setEditError(
            result.success ? null : (result.error ?? 'Edit rejected.'),
        );
    }

    const sectionLabel: string =
        layout === 'mobile' ? 'Traffic light settings' : 'Traffic Lights';

    return (
        <section
            aria-label={sectionLabel}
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
                      : controller.enabled
                        ? validationError !== null
                            ? 'Signal program invalid; the junction falls back to approach priority.'
                            : activeSnapshot === null
                              ? `Signal control enabled at ${nodeId}. Start traffic to run the program.`
                              : `Phase ${activeSnapshot.phaseIndex + 1} ${activeSnapshot.interval}; ${Math.ceil(activeSnapshot.remainingSeconds)} s remaining.`
                        : `Signal control disabled at ${nodeId}. Approach priority remains in effect.`}
            </p>
            {nodeId === null ? null : controller === undefined ? (
                <button
                    className={styles.segment}
                    type="button"
                    onClick={() =>
                        showEditResult(generateAndEnableTrafficSignals(nodeId))
                    }
                >
                    Generate and enable automatic program
                </button>
            ) : (
                <>
                    <div className={styles.segmented}>
                        <button
                            aria-pressed={controller.enabled}
                            className={styles.segment}
                            type="button"
                            onClick={() =>
                                showEditResult(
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
                                showEditResult(
                                    restoreAutomaticTrafficSignalProgram(
                                        nodeId,
                                    ),
                                )
                            }
                        >
                            Restore automatic
                        </button>
                        <button
                            className={styles.segment}
                            type="button"
                            onClick={() =>
                                removeTrafficSignalController(nodeId)
                            }
                        >
                            Remove controller
                        </button>
                    </div>
                    <div
                        aria-label="Signal phases"
                        className={styles.segmented}
                    >
                        {phases.map((phase, index) => (
                            <button
                                key={phase.id}
                                aria-pressed={selectedPhase?.id === phase.id}
                                className={styles.segment}
                                type="button"
                                onClick={() => setSelectedPhaseId(phase.id)}
                            >
                                Phase {index + 1}
                            </button>
                        ))}
                        <button
                            className={styles.segment}
                            type="button"
                            onClick={() =>
                                showEditResult(addTrafficSignalPhase(nodeId))
                            }
                        >
                            Add phase
                        </button>
                    </div>
                    <label className={styles.crosswalkInstruction}>
                        Yellow transition (seconds)
                        <input
                            aria-label="Yellow duration in seconds"
                            max={10}
                            min={MIN_SIGNAL_YELLOW_SECONDS}
                            step={0.1}
                            type="number"
                            value={controller.yellowSeconds}
                            onChange={(event) =>
                                showEditResult(
                                    setTrafficSignalTransitionDurations(
                                        nodeId,
                                        Number(event.currentTarget.value),
                                        controller.allRedSeconds,
                                    ),
                                )
                            }
                        />
                    </label>
                    <label className={styles.crosswalkInstruction}>
                        All-red clearance (seconds)
                        <input
                            aria-label="All-red duration in seconds"
                            max={10}
                            min={MIN_SIGNAL_ALL_RED_SECONDS}
                            step={0.1}
                            type="number"
                            value={controller.allRedSeconds}
                            onChange={(event) =>
                                showEditResult(
                                    setTrafficSignalTransitionDurations(
                                        nodeId,
                                        controller.yellowSeconds,
                                        Number(event.currentTarget.value),
                                    ),
                                )
                            }
                        />
                    </label>
                    {selectedPhase === undefined ? null : (
                        <>
                            <label className={styles.crosswalkInstruction}>
                                Green duration (seconds)
                                <input
                                    aria-label="Green duration in seconds"
                                    max={120}
                                    min={1}
                                    type="number"
                                    value={selectedPhase.greenSeconds}
                                    onChange={(event) =>
                                        showEditResult(
                                            setTrafficSignalPhaseDuration(
                                                nodeId,
                                                selectedPhase.id,
                                                Number(
                                                    event.currentTarget.value,
                                                ),
                                            ),
                                        )
                                    }
                                />
                            </label>
                            <div aria-label="Permitted lane movements">
                                {nodeMovements.map((connection) => {
                                    const sourceLane = graph.lanes.find(
                                        (lane) =>
                                            lane.id === connection.sourceLaneId,
                                    );
                                    const movementLabel = `${sourceLane?.segmentId ?? 'Lane'} ${sourceLane === undefined ? '' : sourceLane.index + 1} ${connection.movement}`;
                                    return (
                                        <label key={connection.id}>
                                            <input
                                                aria-label={movementLabel}
                                                checked={selectedPhase.movementConnectionIds.includes(
                                                    connection.id,
                                                )}
                                                type="checkbox"
                                                onChange={() =>
                                                    showEditResult(
                                                        toggleTrafficSignalPhaseMovement(
                                                            nodeId,
                                                            selectedPhase.id,
                                                            connection.id,
                                                        ),
                                                    )
                                                }
                                            />
                                            {movementLabel}
                                        </label>
                                    );
                                })}
                            </div>
                            <button
                                className={styles.segment}
                                disabled={phases.length <= 1}
                                type="button"
                                onClick={() =>
                                    showEditResult(
                                        removeTrafficSignalPhase(
                                            nodeId,
                                            selectedPhase.id,
                                        ),
                                    )
                                }
                            >
                                Remove selected phase
                            </button>
                        </>
                    )}
                </>
            )}
            {editError === null ? null : (
                <p
                    aria-live="assertive"
                    className={styles.crosswalkInstruction}
                >
                    {editError}
                </p>
            )}
        </section>
    );
}
