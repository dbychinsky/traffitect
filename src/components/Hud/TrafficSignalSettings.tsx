import {
    useEffect,
    useMemo,
    useState,
    useSyncExternalStore,
    type ReactElement,
} from 'react';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import type { RoadNodeId } from '#/roads/model';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import {
    generateAndEnableTrafficSignals,
    removeTrafficSignalController,
    restoreAutomaticTrafficSignalProgram,
    saveTrafficSignalControllerDraft,
    setTrafficSignalControllerEnabled,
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
import type { LaneConnection, Lane } from '#/traffic/lanes/laneGraph';
import { useTrafficSignalPreviewStore } from '#/state/trafficSignalPreviewStore';

interface TrafficSignalSettingsProps {
    readonly layout: 'desktop' | 'mobile';
    readonly nodeId: RoadNodeId | null;
}

interface SignalMovementGroup {
    readonly approach: string;
    readonly connections: readonly LaneConnection[];
    readonly laneIndex: number;
}

interface SignalProgramDraft {
    readonly baseController: JunctionTrafficSignalController;
    readonly controller: JunctionTrafficSignalController;
    readonly nodeId: RoadNodeId;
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
    const validationError =
        controller === undefined
            ? null
            : validateTrafficSignalController(graph, controller);
    const [selectedPhaseId, setSelectedPhaseId] = useState<string | null>(null);
    const [editError, setEditError] = useState<string | null>(null);
    const [programDraft, setProgramDraft] = useState<SignalProgramDraft | null>(
        null,
    );
    const currentDraft =
        programDraft?.nodeId === nodeId &&
        programDraft.baseController === controller
            ? programDraft.controller
            : null;
    const editableController = currentDraft ?? controller;
    const phases = editableController?.phases ?? [];
    const selectedPhase =
        phases.find((phase) => phase.id === selectedPhaseId) ?? phases[0];
    useEffect(() => {
        const setPreview = useTrafficSignalPreviewStore.getState().setPreview;
        if (
            currentDraft === null ||
            nodeId === null ||
            selectedPhase === undefined
        ) {
            setPreview(null);
            return;
        }
        setPreview({ nodeId, phase: selectedPhase });
        return () => setPreview(null);
    }, [currentDraft, nodeId, selectedPhase]);
    const nodeMovements = useMemo(
        () =>
            nodeId === null
                ? []
                : graph.connections.filter(
                      (connection) => connection.nodeId === nodeId,
                  ),
        [graph.connections, nodeId],
    );
    const movementGroups = useMemo(
        () => groupMovementsByIncomingLane(nodeMovements, graph.lanes),
        [graph.lanes, nodeMovements],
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
                            : currentDraft !== null
                              ? 'Unsaved phase changes. Save to apply them safely.'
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
                            disabled={currentDraft !== null}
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
                            disabled={currentDraft !== null}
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
                            disabled={currentDraft !== null}
                            type="button"
                            onClick={() =>
                                removeTrafficSignalController(nodeId)
                            }
                        >
                            Remove controller
                        </button>
                    </div>
                    {currentDraft === null ? (
                        <button
                            className={styles.segment}
                            disabled={currentDraft !== null}
                            type="button"
                            onClick={() => {
                                setProgramDraft({
                                    baseController: controller,
                                    controller,
                                    nodeId,
                                });
                                setEditError(null);
                            }}
                        >
                            Edit phases and green movements
                        </button>
                    ) : (
                        <>
                            <div
                                aria-label="Signal phases"
                                className={styles.segmented}
                            >
                                {editableController?.phases.map(
                                    (phase, index) => (
                                        <button
                                            key={phase.id}
                                            aria-pressed={
                                                selectedPhase?.id === phase.id
                                            }
                                            className={styles.segment}
                                            type="button"
                                            onClick={() =>
                                                setSelectedPhaseId(phase.id)
                                            }
                                        >
                                            Phase {index + 1}
                                        </button>
                                    ),
                                )}
                                <button
                                    className={styles.segment}
                                    type="button"
                                    onClick={() =>
                                        updateDraft((draft) => ({
                                            ...draft,
                                            phases: [
                                                ...draft.phases,
                                                {
                                                    id: createDraftPhaseId(
                                                        nodeId,
                                                        draft.phases,
                                                    ),
                                                    greenSeconds: 18,
                                                    movementConnectionIds: [],
                                                },
                                            ],
                                        }))
                                    }
                                >
                                    Add phase
                                </button>
                            </div>
                            <p className={styles.crosswalkInstruction}>
                                Preview: the map shows this draft phase. Signal
                                heads and traffic continue to show the live
                                program.
                            </p>
                            <p className={styles.crosswalkInstruction}>
                                Choose the movements that get a green light in
                                this phase.
                            </p>
                            <label className={styles.settingGroup}>
                                Green time
                                <input
                                    aria-label="Green duration in seconds"
                                    max={120}
                                    min={1}
                                    type="number"
                                    value={selectedPhase?.greenSeconds ?? 18}
                                    onChange={(event) =>
                                        selectedPhase &&
                                        updateDraft((draft) => ({
                                            ...draft,
                                            phases: draft.phases.map((phase) =>
                                                phase.id === selectedPhase.id
                                                    ? {
                                                          ...phase,
                                                          greenSeconds: Number(
                                                              event
                                                                  .currentTarget
                                                                  .value,
                                                          ),
                                                      }
                                                    : phase,
                                            ),
                                        }))
                                    }
                                />
                                seconds
                            </label>
                            <label className={styles.settingGroup}>
                                Yellow time
                                <input
                                    aria-label="Yellow duration in seconds"
                                    max={10}
                                    min={MIN_SIGNAL_YELLOW_SECONDS}
                                    step={0.1}
                                    type="number"
                                    value={
                                        editableController?.yellowSeconds ??
                                        controller.yellowSeconds
                                    }
                                    onChange={(event) =>
                                        updateDraft((draft) => ({
                                            ...draft,
                                            yellowSeconds: Number(
                                                event.currentTarget.value,
                                            ),
                                        }))
                                    }
                                />
                                seconds
                            </label>
                            <label className={styles.settingGroup}>
                                All-red time
                                <input
                                    aria-label="All-red duration in seconds"
                                    max={10}
                                    min={MIN_SIGNAL_ALL_RED_SECONDS}
                                    step={0.1}
                                    type="number"
                                    value={
                                        editableController?.allRedSeconds ??
                                        controller.allRedSeconds
                                    }
                                    onChange={(event) =>
                                        updateDraft((draft) => ({
                                            ...draft,
                                            allRedSeconds: Number(
                                                event.currentTarget.value,
                                            ),
                                        }))
                                    }
                                />
                                seconds
                            </label>
                            <div
                                aria-label="Permitted lane movements"
                                className={styles.signalMovementGroups}
                            >
                                {movementGroups.map((group) => (
                                    <fieldset
                                        key={`${group.approach}-${group.laneIndex}`}
                                        className={styles.signalMovementGroup}
                                    >
                                        <legend>
                                            {group.approach} approach · Lane{' '}
                                            {group.laneIndex}
                                        </legend>
                                        {group.connections.map((connection) => (
                                            <label
                                                key={connection.id}
                                                className={
                                                    styles.signalMovementOption
                                                }
                                            >
                                                <input
                                                    aria-label={`${group.approach} lane ${group.laneIndex} ${connection.movement}`}
                                                    checked={
                                                        selectedPhase?.movementConnectionIds.includes(
                                                            connection.id,
                                                        ) ?? false
                                                    }
                                                    type="checkbox"
                                                    onChange={() =>
                                                        selectedPhase &&
                                                        updateDraft(
                                                            (draft) => ({
                                                                ...draft,
                                                                phases: draft.phases.map(
                                                                    (phase) =>
                                                                        phase.id !==
                                                                        selectedPhase.id
                                                                            ? phase
                                                                            : {
                                                                                  ...phase,
                                                                                  movementConnectionIds:
                                                                                      phase.movementConnectionIds.includes(
                                                                                          connection.id,
                                                                                      )
                                                                                          ? phase.movementConnectionIds.filter(
                                                                                                (
                                                                                                    id,
                                                                                                ) =>
                                                                                                    id !==
                                                                                                    connection.id,
                                                                                            )
                                                                                          : [
                                                                                                ...phase.movementConnectionIds,
                                                                                                connection.id,
                                                                                            ],
                                                                              },
                                                                ),
                                                            }),
                                                        )
                                                    }
                                                />
                                                {connection.movement ===
                                                'straight'
                                                    ? 'Straight'
                                                    : `${connection.movement === 'left' ? 'Left' : 'Right'} turn`}
                                            </label>
                                        ))}
                                    </fieldset>
                                ))}
                            </div>
                            <div className={styles.segmented}>
                                <button
                                    className={styles.segment}
                                    type="button"
                                    onClick={() => {
                                        if (currentDraft !== null) {
                                            const result =
                                                saveTrafficSignalControllerDraft(
                                                    currentDraft,
                                                );
                                            showEditResult(result);
                                            if (result.success)
                                                setProgramDraft(null);
                                        }
                                    }}
                                >
                                    Save changes
                                </button>
                                <button
                                    className={styles.segment}
                                    type="button"
                                    onClick={() => {
                                        setProgramDraft(null);
                                        setEditError(null);
                                    }}
                                >
                                    Cancel
                                </button>
                            </div>
                            <button
                                className={styles.segment}
                                disabled={
                                    (editableController?.phases.length ?? 0) <=
                                        1 || selectedPhase === undefined
                                }
                                type="button"
                                onClick={() =>
                                    selectedPhase &&
                                    updateDraft((draft) => ({
                                        ...draft,
                                        phases: draft.phases.filter(
                                            (phase) =>
                                                phase.id !== selectedPhase.id,
                                        ),
                                    }))
                                }
                            >
                                Remove this phase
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

    function updateDraft(
        update: (
            controller: JunctionTrafficSignalController,
        ) => JunctionTrafficSignalController,
    ): void {
        if (
            currentDraft === null ||
            nodeId === null ||
            controller === undefined
        )
            return;
        setProgramDraft({
            baseController: controller,
            controller: update(currentDraft),
            nodeId,
        });
        setEditError(null);
    }
}

function groupMovementsByIncomingLane(
    connections: readonly LaneConnection[],
    lanes: readonly Lane[],
): readonly SignalMovementGroup[] {
    const groups = new Map<string, SignalMovementGroup>();
    for (const connection of connections) {
        const lane = lanes.find(
            (candidate) => candidate.id === connection.sourceLaneId,
        );
        if (lane === undefined) continue;
        const approach = getApproachDirection(lane);
        const key = `${approach}|${lane.id}`;
        const previous = groups.get(key);
        groups.set(key, {
            approach,
            laneIndex: lane.index + 1,
            connections: [...(previous?.connections ?? []), connection],
        });
    }
    return [...groups.values()];
}

function getApproachDirection(lane: Lane): string {
    const end = lane.centerline.at(-1);
    const previous = lane.centerline.at(-2);
    if (end === undefined || previous === undefined) return 'Road';
    const dx = previous.x - end.x;
    const dz = previous.z - end.z;
    if (Math.abs(dx) > Math.abs(dz)) return dx > 0 ? 'East' : 'West';
    return dz > 0 ? 'North' : 'South';
}

function createDraftPhaseId(
    nodeId: RoadNodeId,
    phases: JunctionTrafficSignalController['phases'],
): string {
    let phaseNumber: number = phases.length + 1;
    while (
        phases.some(
            (phase) => phase.id === `${nodeId}:manual-phase:${phaseNumber}`,
        )
    ) {
        phaseNumber += 1;
    }
    return `${nodeId}:manual-phase:${phaseNumber}`;
}
