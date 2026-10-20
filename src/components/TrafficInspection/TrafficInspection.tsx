import { useMemo, type ReactElement } from 'react';
import {
    describeSignalMovement,
    getSignalStateAtTime,
} from '#/traffic/junctionSignals';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import styles from './TrafficInspection.module.css';

/** Provides deterministic M7 flow and signal inspection controls. */
export function TrafficInspection(): ReactElement {
    const trafficDemands = useRoadEditorStore((state) => state.trafficDemands);
    const trafficFlowAssignment = useRoadEditorStore(
        (state) => state.trafficFlowAssignment,
    );
    const signalPlans = useRoadEditorStore((state) => state.signalPlans);
    const signalPlanDiagnostics = useRoadEditorStore(
        (state) => state.signalPlanDiagnostics,
    );
    const network = useRoadEditorStore((state) => state.network);
    const laneGraph = useRoadEditorStore(
        (state) => state.laneGraphResult.graph,
    );
    const selectedJunctionId = useRoadEditorStore(
        (state) => state.selectedTrafficJunctionId,
    );
    const inspectionTimeSeconds = useRoadEditorStore(
        (state) => state.trafficInspectionTimeSeconds,
    );
    const flowVisible = useRoadEditorStore((state) => state.trafficFlowVisible);
    const signalsVisible = useRoadEditorStore(
        (state) => state.trafficSignalsVisible,
    );
    const addSampleTrafficDemand = useRoadEditorStore(
        (state) => state.addSampleTrafficDemand,
    );
    const setTrafficDemandRate = useRoadEditorStore(
        (state) => state.setTrafficDemandRate,
    );
    const selectTrafficJunction = useRoadEditorStore(
        (state) => state.selectTrafficJunction,
    );
    const setTrafficInspectionTime = useRoadEditorStore(
        (state) => state.setTrafficInspectionTime,
    );
    const setTrafficFlowVisible = useRoadEditorStore(
        (state) => state.setTrafficFlowVisible,
    );
    const setTrafficSignalsVisible = useRoadEditorStore(
        (state) => state.setTrafficSignalsVisible,
    );
    const junctionIds = useMemo(
        () =>
            Object.keys(signalPlans).sort((first, second) =>
                first.localeCompare(second),
            ),
        [signalPlans],
    );
    const selectedPlan =
        selectedJunctionId === undefined
            ? undefined
            : signalPlans[selectedJunctionId];
    const selectedMovementIds = laneGraph.connections
        .filter(
            (connection) => connection.junctionNodeId === selectedJunctionId,
        )
        .map((connection) => connection.id);
    const signalState = getSignalStateAtTime(
        selectedPlan,
        inspectionTimeSeconds,
        selectedMovementIds,
    );
    const selectedPlanDiagnostics =
        selectedJunctionId === undefined
            ? []
            : (signalPlanDiagnostics[selectedJunctionId] ?? []);
    const sampleDemand = trafficDemands.find((demand) =>
        demand.id.startsWith('sample:'),
    );
    const outcome = trafficFlowAssignment.outcomes[0];

    return (
        <section className={styles.root} aria-label="Traffic flows and signals">
            <div className={styles.heading}>
                <span>Traffic</span>
                <span>Requested demand and signals</span>
            </div>
            <button
                className={styles.sampleButton}
                type="button"
                onClick={addSampleTrafficDemand}
            >
                {sampleDemand === undefined
                    ? 'Add sample OD'
                    : 'Reset sample OD'}
            </button>
            <details
                className={styles.disclosure}
                open={sampleDemand !== undefined}
            >
                <summary>Demand setup</summary>
                {sampleDemand !== undefined ? (
                    <label className={styles.field}>
                        Demand / vehicles per hour
                        <input
                            aria-label="Traffic demand rate"
                            type="number"
                            min="0"
                            step="1"
                            value={
                                Number.isNaN(sampleDemand.rateVehiclesPerHour)
                                    ? ''
                                    : sampleDemand.rateVehiclesPerHour
                            }
                            onChange={(event) =>
                                setTrafficDemandRate(
                                    sampleDemand.id,
                                    Number(event.target.value),
                                )
                            }
                        />
                    </label>
                ) : (
                    <p className={styles.note}>
                        Add the sample OD to inspect requested flow on the
                        accepted road graph.
                    </p>
                )}
            </details>
            <p className={styles.summary} role="status">
                Requested{' '}
                {formatRate(trafficFlowAssignment.requestedVehiclesPerHour)}{' '}
                veh/h
                <br />
                Assigned{' '}
                {formatRate(trafficFlowAssignment.assignedVehiclesPerHour)}{' '}
                veh/h
                {outcome !== undefined && <>&nbsp; / {outcome.kind}</>}
            </p>
            <label className={styles.toggle}>
                <input
                    aria-label="Requested flow overlay"
                    type="checkbox"
                    checked={flowVisible}
                    onChange={(event) =>
                        setTrafficFlowVisible(event.target.checked)
                    }
                />
                <span>Requested flow arrows</span>
            </label>
            <label className={styles.toggle}>
                <input
                    aria-label="Signal overlay"
                    type="checkbox"
                    checked={signalsVisible}
                    onChange={(event) =>
                        setTrafficSignalsVisible(event.target.checked)
                    }
                />
                <span>Signal movement overlay</span>
            </label>
            <label className={styles.field}>
                Junction
                <select
                    aria-label="Traffic junction"
                    disabled={junctionIds.length === 0}
                    value={
                        signalPlans[selectedJunctionId ?? ''] === undefined
                            ? ''
                            : selectedJunctionId
                    }
                    onChange={(event) =>
                        selectTrafficJunction(event.target.value || undefined)
                    }
                >
                    <option value="">
                        {junctionIds.length === 0
                            ? 'No source junctions available'
                            : 'Select a source junction'}
                    </option>
                    {junctionIds.map((junctionId) => (
                        <option key={junctionId} value={junctionId}>
                            Source junction {junctionId}
                        </option>
                    ))}
                </select>
            </label>
            {selectedJunctionId === undefined ? (
                <SignalSummary
                    graph={laneGraph}
                    selectedJunctionId={selectedJunctionId}
                    signalState={signalState}
                />
            ) : (
                <details className={styles.disclosure} open>
                    <summary>Signal details</summary>
                    <label className={styles.field}>
                        Manual phase time / seconds
                        <input
                            aria-label="Inspection time seconds"
                            type="number"
                            min="0"
                            step="1"
                            value={inspectionTimeSeconds}
                            onChange={(event) =>
                                setTrafficInspectionTime(
                                    Number(event.target.value),
                                )
                            }
                        />
                    </label>
                    <SignalSummary
                        graph={laneGraph}
                        selectedJunctionId={selectedJunctionId}
                        signalState={signalState}
                    />
                    {selectedPlanDiagnostics.length > 0 && (
                        <p className={styles.warning} role="alert">
                            Signal plan was revalidated after a topology change;
                            the conservative default is active.
                        </p>
                    )}
                </details>
            )}
            <p className={styles.note}>
                Requested demand only. No cars, queues or simulated throughput
                in M7.
                {Object.keys(network.segments).length === 0 &&
                    ' Build roads to inspect a sample OD.'}
            </p>
        </section>
    );
}

function SignalSummary({
    graph,
    selectedJunctionId,
    signalState,
}: {
    readonly graph: ReturnType<
        typeof useRoadEditorStore.getState
    >['laneGraphResult']['graph'];
    readonly selectedJunctionId: string | undefined;
    readonly signalState: ReturnType<typeof getSignalStateAtTime>;
}): ReactElement {
    if (selectedJunctionId === undefined) {
        return (
            <p className={styles.note}>
                Select a source junction on the map or above.
            </p>
        );
    }
    if (
        signalState.status === 'invalid-time' ||
        signalState.status === 'invalid-plan'
    ) {
        return <p className={styles.warning}>Signal inspection is invalid.</p>;
    }
    const permitted = signalState.permittedConnectionIds.map((connectionId) =>
        describeSignalMovement(graph, connectionId),
    );
    const heading =
        signalState.status === 'controlled'
            ? `${signalState.phaseKind === 'clearance' ? 'Clearance' : 'Allowed'} / ${signalState.phaseId}`
            : 'Uncontrolled junction';
    return (
        <div className={styles.signalSummary}>
            <strong>{heading}</strong>
            <span>
                {permitted.length === 0
                    ? 'No movement permitted'
                    : permitted.join(' | ')}
            </span>
        </div>
    );
}

function formatRate(rateVehiclesPerHour: number): string {
    return Number.isFinite(rateVehiclesPerHour)
        ? rateVehiclesPerHour.toFixed(0)
        : 'invalid';
}
