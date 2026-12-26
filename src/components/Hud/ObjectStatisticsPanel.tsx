import { useId, useMemo, type ReactElement } from 'react';
import { MOBILE_HUD_WINDOW_POSITION } from '#/components/Hud/hudWindowLayout';
import { ManagedHudPanel } from '#/components/Hud/ManagedHudPanel';
import {
    createRoadStatisticsScopes,
    type RoadStatisticsScope,
} from '#/components/Hud/roadStatisticsScopes';
import {
    formatCount,
    formatEfficiency,
    getStatisticsStatus,
} from '#/components/Hud/trafficStatisticsFormat';
import { TrafficStatisticsView } from '#/components/Hud/TrafficStatisticsView';
import { useInterfaceLayout } from '#/components/Hud/useInterfaceLayout';
import { resolveRoadSegmentPoints } from '#/roads/network';
import { getTrafficFlowColor } from '#/shared/theme/trafficFlowColors';
import {
    getInspectedTrafficObject,
    useHudStore,
    type TrafficObjectSelection,
} from '#/state/hudStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import {
    useTrafficStatisticsStore,
    type TrafficEfficiencyPoint,
    type TrafficStatisticsSnapshot,
} from '#/state/trafficStatisticsStore';
import { useVehicleDemoStore } from '#/state/vehicleDemoStore';
import {
    calculateElementEfficiency,
    type TrafficElementReference,
    type TrafficMetrics,
} from '#/traffic/analytics/trafficMetrics';
import viewStyles from './TrafficStatisticsView.module.css';
import styles from './ObjectStatisticsPanel.module.css';

/**
 * Shows the traffic statistics of the road or intersection that is selected in
 * the traffic flow overlay.
 */
export function ObjectStatisticsPanel(): ReactElement | null {
    const isMobile: boolean = useInterfaceLayout() === 'mobile';
    const selection = useHudStore(getInspectedTrafficObject);
    const clearSelectedObject = useHudStore(
        (state) => state.clearSelectedObject,
    );

    return selection === null ? null : (
        <ManagedHudPanel
            className={`${viewStyles.root} ${styles.root}`}
            defaultPosition={isMobile ? MOBILE_HUD_WINDOW_POSITION : undefined}
            title={
                selection.kind === 'road'
                    ? 'Road statistics'
                    : 'Intersection statistics'
            }
            windowId="object-statistics"
            onClose={clearSelectedObject}
        >
            <ObjectStatisticsContent key={selection.id} selection={selection} />
        </ManagedHudPanel>
    );
}

/**
 * Subscribes to statistics only while the window is open.
 */
function ObjectStatisticsContent({
    selection,
}: {
    readonly selection: TrafficObjectSelection;
}): ReactElement {
    const snapshot: TrafficStatisticsSnapshot | null =
        useTrafficStatisticsStore((state) => state.snapshot);
    const isPaused: boolean = useVehicleDemoStore(
        (state) => state.status === 'paused',
    );
    const selectedElement = useHudStore(
        (state) => state.selectedTrafficElement,
    );
    const network = useRoadEditorStore((state) => state.network);
    const scopes: readonly RoadStatisticsScope[] = useMemo(() => {
        const segment =
            selection.kind === 'road'
                ? network.segments.find(({ id }) => id === selection.id)
                : undefined;
        const points =
            segment === undefined
                ? null
                : resolveRoadSegmentPoints(network, segment);

        return segment === undefined || points === null
            ? []
            : createRoadStatisticsScopes(segment.id, segment.profile, points);
    }, [network, selection]);
    // A profile change can remove the selected lane.
    const scope: RoadStatisticsScope | undefined =
        scopes.find(({ element }) => element.id === selectedElement?.id) ??
        scopes[0];
    const { id, kind }: TrafficElementReference = scope?.element ?? {
        id: selection.id,
        kind: 'intersections',
    };
    const samples = snapshot?.history;
    const history: readonly TrafficEfficiencyPoint[] = useMemo(
        () =>
            (samples ?? []).map((sample) => ({
                efficiency: calculateElementEfficiency(sample, { id, kind }),
                endSeconds: sample.endSeconds,
            })),
        [id, kind, samples],
    );

    return (
        <TrafficStatisticsView
            currentSeconds={snapshot?.simulationSeconds ?? 0}
            headline="Flow efficiency"
            history={history}
            metrics={snapshot?.elements[kind].get(id)}
            scope={
                scopes.length === 0 ? undefined : (
                    <RoadScopeList
                        elements={snapshot?.elements}
                        scopes={scopes}
                        selectedId={id}
                    />
                )
            }
            statusMessage={getStatisticsStatus(
                snapshot,
                isPaused,
                selection.kind === 'junction'
                    ? 'Includes vehicles on the approaches.'
                    : '',
            )}
            throughputUnit="vehicles/min"
        />
    );
}

/**
 * Compares the parts of a road and selects the one that is shown in detail.
 */
function RoadScopeList({
    elements,
    scopes,
    selectedId,
}: {
    readonly elements: TrafficStatisticsSnapshot['elements'] | undefined;
    readonly scopes: readonly RoadStatisticsScope[];
    readonly selectedId: string;
}): ReactElement {
    const groupName: string = useId();
    const selectTrafficElement = useHudStore(
        (state) => state.selectTrafficElement,
    );

    return (
        <fieldset className={styles.scopes}>
            <legend className={styles.legend}>
                <span>Directions and lanes</span>
                <span aria-hidden="true">Vehicles</span>
                <span aria-hidden="true">Flow</span>
            </legend>
            {scopes.map(({ element, isLane, label }) => {
                const metrics: TrafficMetrics | undefined = elements?.[
                    element.kind
                ].get(element.id);
                const efficiency: number | null = metrics?.efficiency ?? null;

                return (
                    <label
                        key={element.id}
                        className={styles.scope}
                        data-lane={isLane}
                    >
                        <input
                            aria-label={label}
                            checked={element.id === selectedId}
                            className={styles.radio}
                            name={groupName}
                            type="radio"
                            onChange={() => selectTrafficElement(element)}
                        />
                        <span
                            aria-hidden="true"
                            className={styles.swatch}
                            style={{
                                backgroundColor: getTrafficFlowColor(
                                    efficiency ?? undefined,
                                ),
                            }}
                        />
                        <span>{label}</span>
                        <span className={styles.value}>
                            {formatCount(metrics?.activeVehicles)}
                        </span>
                        <span className={styles.value}>
                            {formatEfficiency(efficiency)}
                        </span>
                    </label>
                );
            })}
        </fieldset>
    );
}
