import { useRef, useState, type ReactElement } from 'react';
import { ROAD_PROFILE_OPTIONS } from '#/editor/roadProfileCatalog';
import { focusRoadEditorSurface } from '#/editor/roadEditorFocus';
import type { GeometryDiagnostic } from '#/geometry/roadGeometryTypes';
import { findRouteViaWaypoints, type RouteResult } from '#/routing/roadRouter';
import { routeControlPointCount } from '#/routing/routeSelection';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { TrafficInspection } from '#/components/TrafficInspection';
import styles from './RoadToolPanel.module.css';

/** Provides compact road construction, upgrade, and editing controls. */
export function RoadToolPanel(): ReactElement {
    const activeTool = useRoadEditorStore((state) => state.activeTool);
    const sourceProfileId = useRoadEditorStore(
        (state) => state.sourceProfileId,
    );
    const sourceGeometryKind = useRoadEditorStore(
        (state) => state.sourceGeometryKind,
    );
    const snapToRoadEndpoints = useRoadEditorStore(
        (state) => state.snapToRoadEndpoints,
    );
    const smoothContinuation = useRoadEditorStore(
        (state) => state.smoothContinuation,
    );
    const laneDebugVisible = useRoadEditorStore(
        (state) => state.laneDebugVisible,
    );
    const laneGraphResult = useRoadEditorStore(
        (state) => state.laneGraphResult,
    );
    const upgradeProfileId = useRoadEditorStore(
        (state) => state.upgradeProfileId,
    );
    const constructionStart = useRoadEditorStore(
        (state) => state.constructionStart,
    );
    const curveControlPoint = useRoadEditorStore(
        (state) => state.curveControlPoint,
    );
    const network = useRoadEditorStore((state) => state.network);
    const compiledGeometry = useRoadEditorStore(
        (state) => state.compiledGeometry,
    );
    const lastAttempt = useRoadEditorStore((state) => state.lastAttempt);
    const lastHistoryFailure = useRoadEditorStore(
        (state) => state.lastHistoryFailure,
    );
    const selectedSegmentId = useRoadEditorStore(
        (state) => state.selectedSegmentId,
    );
    const upgradeTargetSegmentId = useRoadEditorStore(
        (state) => state.upgradeTargetSegmentId,
    );
    const canUndo = useRoadEditorStore((state) => state.past.length > 0);
    const canRedo = useRoadEditorStore((state) => state.future.length > 0);
    const selectTool = useRoadEditorStore((state) => state.selectTool);
    const selectSourceProfile = useRoadEditorStore(
        (state) => state.selectSourceProfile,
    );
    const setSnapToRoadEndpoints = useRoadEditorStore(
        (state) => state.setSnapToRoadEndpoints,
    );
    const setSmoothContinuation = useRoadEditorStore(
        (state) => state.setSmoothContinuation,
    );
    const setLaneDebugVisible = useRoadEditorStore(
        (state) => state.setLaneDebugVisible,
    );
    const selectSourceGeometry = useRoadEditorStore(
        (state) => state.selectSourceGeometry,
    );
    const selectUpgradeProfile = useRoadEditorStore(
        (state) => state.selectUpgradeProfile,
    );
    const clearSelection = useRoadEditorStore((state) => state.clearSelection);
    const deleteSelectedRoad = useRoadEditorStore(
        (state) => state.deleteSelectedRoad,
    );
    const cancelConstruction = useRoadEditorStore(
        (state) => state.cancelConstruction,
    );
    const setUpgradeTarget = useRoadEditorStore(
        (state) => state.setUpgradeTarget,
    );
    const undo = useRoadEditorStore((state) => state.undo);
    const redo = useRoadEditorStore((state) => state.redo);
    const reset = useRoadEditorStore((state) => state.reset);
    const region = useRoadEditorStore((state) => state.region);
    const [resetPending, setResetPending] = useState(false);
    const selectedSegment =
        selectedSegmentId === undefined
            ? undefined
            : network.segments[selectedSegmentId];
    const selectedProfile =
        selectedSegment === undefined
            ? undefined
            : network.profiles[selectedSegment.profileId];
    const rejection =
        lastAttempt?.status === 'rejected'
            ? lastAttempt.diagnostics[0]
            : undefined;
    const pointerSelectionPending = useRef(false);
    const primaryTask = getPrimaryTask(activeTool);
    const isCurve = sourceGeometryKind === 'cubic-bezier';
    const markPointerSelection = (): void => {
        pointerSelectionPending.current = true;
    };
    const focusAfterPointerSelection = (): void => {
        if (!pointerSelectionPending.current) {
            return;
        }
        pointerSelectionPending.current = false;
        focusRoadEditorSurface();
    };
    const selectPrimaryTask = (task: PrimaryTask): void => {
        selectTool(
            task === 'build' ? 'road' : task === 'routes' ? 'route' : 'traffic',
        );
    };
    const upgradeSelectedRoad = (): void => {
        if (selectedSegmentId === undefined) {
            return;
        }
        selectTool('upgrade');
        setUpgradeTarget(selectedSegmentId);
    };
    const status = constructionStart
        ? sourceGeometryKind === 'cubic-bezier'
            ? curveControlPoint === undefined
                ? 'Click a bend control point'
                : 'Click an end point to finish'
            : 'Click a second point to finish'
        : activeTool === 'road'
          ? 'Click the ground to start'
          : activeTool === 'route'
            ? undefined
            : activeTool === 'traffic'
              ? 'Click a source junction to inspect signals'
              : activeTool === 'upgrade'
                ? 'Choose a profile, then click a road'
                : selectedSegmentId === undefined
                  ? 'Click a road to edit it'
                  : 'Road selected';

    return (
        <aside className={styles.root} aria-label="Road editor">
            <div className={styles.eyebrow}>Roads</div>
            <h2 className={styles.title}>Road editor</h2>
            <div
                className={styles.primaryNavigation}
                role="group"
                aria-label="Editor tasks"
            >
                <button
                    className={`${styles.modeButton} ${primaryTask === 'build' ? styles.selected : ''}`}
                    type="button"
                    aria-pressed={primaryTask === 'build'}
                    onClick={() => selectPrimaryTask('build')}
                >
                    Build
                </button>
                <button
                    className={`${styles.modeButton} ${primaryTask === 'routes' ? styles.selected : ''}`}
                    type="button"
                    aria-pressed={primaryTask === 'routes'}
                    onClick={() => selectPrimaryTask('routes')}
                >
                    Routes
                </button>
                <button
                    className={`${styles.modeButton} ${primaryTask === 'traffic' ? styles.selected : ''}`}
                    type="button"
                    aria-pressed={primaryTask === 'traffic'}
                    onClick={() => selectPrimaryTask('traffic')}
                >
                    Traffic
                </button>
            </div>
            <div
                className={styles.toolbar}
                aria-label="Editor history and help"
            >
                <button
                    className={styles.toolbarButton}
                    type="button"
                    aria-label="Undo last road edit"
                    disabled={!canUndo}
                    onClick={undo}
                >
                    Undo
                </button>
                <button
                    className={styles.toolbarButton}
                    type="button"
                    aria-label="Redo last road edit"
                    disabled={!canRedo}
                    onClick={redo}
                >
                    Redo
                </button>
                <details className={styles.helpPanel}>
                    <summary>Help &amp; shortcuts</summary>
                    <p>Escape cancels the current construction or selection.</p>
                    <p>
                        Ctrl/Cmd+Z undoes a road edit. Shift+Ctrl/Cmd+Z redoes
                        it.
                    </p>
                </details>
            </div>
            {primaryTask === 'build' && (
                <section
                    className={styles.taskSection}
                    aria-label="Build controls"
                >
                    <div className={styles.taskHeading}>
                        <strong>Build roads</strong>
                        <span>Choose a road, then click the map.</span>
                    </div>
                    <div
                        className={styles.contextActions}
                        role="group"
                        aria-label="Build actions"
                    >
                        <button
                            className={`${styles.contextButton} ${activeTool === 'road' ? styles.selected : ''}`}
                            type="button"
                            aria-pressed={activeTool === 'road'}
                            onClick={() => selectTool('road')}
                        >
                            Build road
                        </button>
                        <button
                            className={`${styles.contextButton} ${activeTool === 'select' ? styles.selected : ''}`}
                            type="button"
                            aria-pressed={activeTool === 'select'}
                            onClick={() => selectTool('select')}
                        >
                            Edit roads
                        </button>
                        <button
                            className={`${styles.contextButton} ${activeTool === 'upgrade' ? styles.selected : ''}`}
                            type="button"
                            aria-pressed={activeTool === 'upgrade'}
                            onClick={() => selectTool('upgrade')}
                        >
                            Upgrade roads
                        </button>
                    </div>
                    {activeTool === 'road' && (
                        <>
                            <label className={styles.profileLabel}>
                                Road shape
                                <select
                                    aria-label="Road shape"
                                    value={sourceGeometryKind}
                                    onPointerDown={markPointerSelection}
                                    onBlur={() => {
                                        pointerSelectionPending.current = false;
                                    }}
                                    onChange={(event) => {
                                        selectSourceGeometry(
                                            event.target
                                                .value as typeof sourceGeometryKind,
                                        );
                                        focusAfterPointerSelection();
                                    }}
                                >
                                    <option value="straight">Straight</option>
                                    <option value="cubic-bezier">Curve</option>
                                </select>
                            </label>
                            <label className={styles.profileLabel}>
                                Road type
                                <select
                                    aria-label="Road profile"
                                    value={sourceProfileId}
                                    onPointerDown={markPointerSelection}
                                    onBlur={() => {
                                        pointerSelectionPending.current = false;
                                    }}
                                    onChange={(event) => {
                                        selectSourceProfile(event.target.value);
                                        focusAfterPointerSelection();
                                    }}
                                >
                                    {ROAD_PROFILE_OPTIONS.map((profile) => (
                                        <option
                                            key={profile.id}
                                            value={profile.id}
                                        >
                                            {profileName(profile.id)} /{' '}
                                            {profile.width} m
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label className={styles.snapToggle}>
                                <input
                                    type="checkbox"
                                    aria-label="Magnetic snapping"
                                    title="Snap road ends to existing road endpoints."
                                    checked={snapToRoadEndpoints}
                                    onChange={(event) =>
                                        setSnapToRoadEndpoints(
                                            event.target.checked,
                                        )
                                    }
                                />
                                <span>Magnetic snapping</span>
                                <strong>
                                    {snapToRoadEndpoints ? 'ON' : 'OFF'}
                                </strong>
                            </label>
                            {isCurve && (
                                <label className={styles.snapToggle}>
                                    <input
                                        type="checkbox"
                                        aria-label="Smooth continuation"
                                        title="Aligns the curve join tangent, not only the endpoint."
                                        checked={smoothContinuation}
                                        onChange={(event) =>
                                            setSmoothContinuation(
                                                event.target.checked,
                                            )
                                        }
                                    />
                                    <span>Smooth continuation</span>
                                    <strong>
                                        {smoothContinuation ? 'ON' : 'OFF'}
                                    </strong>
                                </label>
                            )}
                        </>
                    )}
                    {activeTool === 'upgrade' && (
                        <label className={styles.profileLabel}>
                            Upgrade to
                            <select
                                aria-label="Upgrade target profile"
                                value={upgradeProfileId}
                                onChange={(event) =>
                                    selectUpgradeProfile(event.target.value)
                                }
                            >
                                {ROAD_PROFILE_OPTIONS.map((profile) => (
                                    <option key={profile.id} value={profile.id}>
                                        {profileName(profile.id)} /{' '}
                                        {profile.width} m
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                    {activeTool === 'select' &&
                        selectedSegment !== undefined &&
                        selectedProfile !== undefined && (
                            <section
                                className={styles.selection}
                                aria-label="Selected road"
                            >
                                <div className={styles.selectionHeader}>
                                    <span>Selected road</span>
                                    <button
                                        type="button"
                                        onClick={clearSelection}
                                    >
                                        Clear
                                    </button>
                                </div>
                                <div className={styles.profileReadout}>
                                    <span>Profile</span>
                                    <strong>
                                        {profileName(selectedProfile.id)} /{' '}
                                        {selectedProfile.width} m
                                    </strong>
                                </div>
                                <div className={styles.selectionActions}>
                                    <button
                                        className={styles.contextButton}
                                        type="button"
                                        onClick={upgradeSelectedRoad}
                                    >
                                        Upgrade selected road
                                    </button>
                                    <button
                                        className={styles.deleteButton}
                                        type="button"
                                        onClick={deleteSelectedRoad}
                                    >
                                        Delete road
                                    </button>
                                </div>
                            </section>
                        )}
                </section>
            )}
            {primaryTask === 'routes' && <RoutePanel />}
            {primaryTask === 'traffic' && <TrafficInspection />}
            {status !== undefined && (
                <p className={styles.status} role="status">
                    {status}
                </p>
            )}
            {region.status === 'loading' && (
                <p className={styles.regionStatus} role="status">
                    Loading {region.regionId ?? 'authored region'}...
                </p>
            )}
            {region.status === 'ready' && (
                <p className={styles.regionStatus} role="status">
                    {region.regionId} / {region.loadedSegmentCount} roads
                </p>
            )}
            {constructionStart !== undefined && (
                <button
                    className={styles.cancelButton}
                    type="button"
                    onClick={cancelConstruction}
                >
                    Cancel
                </button>
            )}
            <div className={styles.metrics}>
                <span>{Object.keys(network.segments).length} roads</span>
                <span>{compiledGeometry?.junctions.length ?? 0} junctions</span>
            </div>
            <details className={styles.diagnostics}>
                <summary>Diagnostics</summary>
                <div className={styles.diagnosticsContent}>
                    <label className={styles.snapToggle}>
                        <input
                            type="checkbox"
                            aria-label="Lane debug overlay"
                            checked={laneDebugVisible}
                            onChange={(event) =>
                                setLaneDebugVisible(event.target.checked)
                            }
                        />
                        <span>Lane debug overlay</span>
                        <strong>{laneDebugVisible ? 'ON' : 'OFF'}</strong>
                    </label>
                    {laneDebugVisible && (
                        <p className={styles.status} role="status">
                            Lane graph:{' '}
                            {Object.keys(laneGraphResult.graph.lanes).length}{' '}
                            lanes / {laneGraphResult.graph.connections.length}{' '}
                            moves
                        </p>
                    )}
                    {selectedSegmentId !== undefined && (
                        <p className={styles.diagnosticNote}>
                            Selected source segment: {selectedSegmentId}
                        </p>
                    )}
                    {upgradeTargetSegmentId !== undefined && (
                        <p className={styles.diagnosticNote}>
                            Upgrade target: {upgradeTargetSegmentId}
                        </p>
                    )}
                </div>
            </details>
            <div className={styles.resetSection}>
                {!resetPending ? (
                    <button
                        className={styles.resetButton}
                        type="button"
                        onClick={() => setResetPending(true)}
                    >
                        Reset editor
                    </button>
                ) : (
                    <div className={styles.resetConfirmation} role="alert">
                        <p>
                            This clears roads, routes, closures and inspection
                            state.
                        </p>
                        <div className={styles.selectionActions}>
                            <button
                                className={styles.resetButton}
                                type="button"
                                onClick={() => {
                                    reset();
                                    setResetPending(false);
                                }}
                            >
                                Confirm reset
                            </button>
                            <button
                                className={styles.toolbarButton}
                                type="button"
                                onClick={() => setResetPending(false)}
                            >
                                Cancel reset
                            </button>
                        </div>
                    </div>
                )}
            </div>
            {rejection !== undefined && (
                <div className={styles.diagnostic} role="alert">
                    {briefDiagnostic(rejection)}
                </div>
            )}
            {region.status === 'rejected' && (
                <div className={styles.diagnostic} role="alert">
                    Region could not be loaded.
                </div>
            )}
            {lastHistoryFailure !== undefined && (
                <div className={styles.diagnostic} role="alert">
                    Road edit could not be restored.
                </div>
            )}
        </aside>
    );
}

/** Provides map-first route selection and closure controls. */
function RoutePanel(): ReactElement {
    const routeSelection = useRoadEditorStore((state) => state.routeSelection);
    const routeResult = useRoadEditorStore((state) => state.routeResult);
    const network = useRoadEditorStore((state) => state.network);
    const compiledGeometry = useRoadEditorStore(
        (state) => state.compiledGeometry,
    );
    const unavailableSegmentIds = useRoadEditorStore(
        (state) => state.unavailableSegmentIds,
    );
    const routeExtensionFailure = useRoadEditorStore(
        (state) => state.routeExtensionFailure,
    );
    const routeInteractionMode = useRoadEditorStore(
        (state) => state.routeInteractionMode,
    );
    const routeConstructionStatus = useRoadEditorStore(
        (state) => state.routeConstructionStatus,
    );
    const clearRoute = useRoadEditorStore((state) => state.clearRoute);
    const setRouteInteractionMode = useRoadEditorStore(
        (state) => state.setRouteInteractionMode,
    );
    const hasSelection = routeSelection.originNodeId !== undefined;

    return (
        <section className={styles.routeSection} aria-label="Routes">
            <div className={styles.sectionHeading}>
                <span>Routes</span>
                <button
                    className={styles.clearRouteButton}
                    type="button"
                    disabled={!hasSelection}
                    onClick={clearRoute}
                >
                    Clear route
                </button>
            </div>
            <div
                className={styles.routeModeGroup}
                role="group"
                aria-label="Route actions"
            >
                <button
                    className={`${styles.routeModeButton} ${routeInteractionMode === 'select' ? styles.selected : ''}`}
                    type="button"
                    aria-pressed={routeInteractionMode === 'select'}
                    onClick={() => setRouteInteractionMode('select')}
                >
                    Route selection
                </button>
                <button
                    className={`${styles.routeModeButton} ${routeInteractionMode === 'close' ? styles.selected : ''}`}
                    type="button"
                    aria-pressed={routeInteractionMode === 'close'}
                    onClick={() => setRouteInteractionMode('close')}
                >
                    Close roads
                </button>
            </div>
            {routeInteractionMode === 'close' ? (
                <p className={styles.routeHint} role="status">
                    Click a road to close or open it for routing.
                </p>
            ) : (
                <RouteSelectionContent
                    network={network}
                    compiledGeometry={compiledGeometry}
                    unavailableSegmentIds={unavailableSegmentIds}
                    routeSelection={routeSelection}
                    routeResult={routeResult}
                    routeExtensionFailure={routeExtensionFailure}
                    routeConstructionStatus={routeConstructionStatus}
                />
            )}
        </section>
    );
}

interface RouteSelectionContentProps {
    readonly network: ReturnType<typeof useRoadEditorStore.getState>['network'];
    readonly compiledGeometry: ReturnType<
        typeof useRoadEditorStore.getState
    >['compiledGeometry'];
    readonly unavailableSegmentIds: readonly string[];
    readonly routeSelection: ReturnType<
        typeof useRoadEditorStore.getState
    >['routeSelection'];
    readonly routeResult: ReturnType<
        typeof useRoadEditorStore.getState
    >['routeResult'];
    readonly routeExtensionFailure: ReturnType<
        typeof useRoadEditorStore.getState
    >['routeExtensionFailure'];
    readonly routeConstructionStatus: ReturnType<
        typeof useRoadEditorStore.getState
    >['routeConstructionStatus'];
}

function RouteSelectionContent({
    network,
    compiledGeometry,
    unavailableSegmentIds,
    routeSelection,
    routeResult,
    routeExtensionFailure,
    routeConstructionStatus,
}: RouteSelectionContentProps): ReactElement {
    const hasOrigin = routeSelection.originNodeId !== undefined;
    const hasDestination = routeSelection.destinationNodeId !== undefined;
    const isNoRoute =
        routeExtensionFailure !== undefined ||
        (routeResult !== undefined && routeResult.kind !== 'found');
    const routeFailure =
        routeExtensionFailure ??
        (routeResult !== undefined && routeResult.kind !== 'found'
            ? routeResult
            : undefined);
    const isDisconnectedVisualCrossing = hasDisconnectedVisualCrossing(
        network,
        compiledGeometry,
        routeFailure,
    );
    const routeHint =
        routeConstructionStatus === 'completed'
            ? 'Route complete. Click Clear route to start again.'
            : routeExtensionFailure !== undefined
              ? 'No route available for the new segment. Select another node.'
              : !hasOrigin
                ? 'Select starting point on the map.'
                : !hasDestination
                  ? 'Select the next point on the map.'
                  : 'Select the next point or click empty ground to finish.';

    return (
        <>
            <p className={styles.routeHint} role="status">
                {routeHint}
            </p>
            {routeResult?.kind === 'found' && (
                <div className={styles.routeSummary}>
                    <strong>Route found</strong>
                    <span>From selected</span>
                    <span>To selected</span>
                    <span>
                        Distance: {routeResult.totalDistance.toFixed(2)} m
                    </span>
                    <span>{routeResult.segmentIds.length} roads</span>
                    <span>
                        User points: {routeControlPointCount(routeSelection)}
                    </span>
                </div>
            )}
            {isNoRoute && (
                <div className={styles.routeUnavailable} role="status">
                    <strong>
                        {describeRouteFailure(
                            routeFailure,
                            network,
                            unavailableSegmentIds,
                        )}
                    </strong>
                    <span>
                        Keep selecting connected source endpoints or clear the
                        route.
                    </span>
                    {isDisconnectedVisualCrossing && (
                        <span>
                            The visual crossing is not a connection. Roads join
                            only at explicit snapped endpoints.
                        </span>
                    )}
                </div>
            )}
        </>
    );
}

function describeRouteFailure(
    routeFailure: RouteResult | undefined,
    network: ReturnType<typeof useRoadEditorStore.getState>['network'],
    unavailableSegmentIds: readonly string[],
): string {
    if (routeFailure?.kind !== 'unreachable') {
        return 'No route available.';
    }
    if (unavailableSegmentIds.length === 0) {
        return 'These roads are not connected.';
    }
    const routeWithoutClosures = findRouteViaWaypoints({
        network,
        originNodeId: routeFailure.originNodeId,
        destinationNodeId: routeFailure.destinationNodeId,
        unavailableSegmentIds: new Set(),
    });
    return routeWithoutClosures?.kind === 'found'
        ? 'A road closure blocks this route.'
        : 'These roads are not connected.';
}

function hasDisconnectedVisualCrossing(
    network: ReturnType<typeof useRoadEditorStore.getState>['network'],
    compiledGeometry: ReturnType<
        typeof useRoadEditorStore.getState
    >['compiledGeometry'],
    routeFailure: RouteResult | undefined,
): boolean {
    if (
        compiledGeometry === undefined ||
        routeFailure?.kind !== 'unreachable'
    ) {
        return false;
    }
    const originSegmentIds = getIncidentSegmentIds(
        network,
        routeFailure.originNodeId,
    );
    const destinationSegmentIds = getIncidentSegmentIds(
        network,
        routeFailure.destinationNodeId,
    );
    return compiledGeometry.junctions.some(
        (junction) =>
            junction.kind !== 'endpoint' &&
            junction.segmentIds.some((segmentId) =>
                originSegmentIds.includes(segmentId),
            ) &&
            junction.segmentIds.some((segmentId) =>
                destinationSegmentIds.includes(segmentId),
            ),
    );
}

function getIncidentSegmentIds(
    network: ReturnType<typeof useRoadEditorStore.getState>['network'],
    nodeId: string,
): readonly string[] {
    return Object.values(network.segments)
        .filter(
            (segment) =>
                segment.startNodeId === nodeId || segment.endNodeId === nodeId,
        )
        .map((segment) => segment.id);
}

type PrimaryTask = 'build' | 'routes' | 'traffic';

function getPrimaryTask(
    activeTool: ReturnType<typeof useRoadEditorStore.getState>['activeTool'],
): PrimaryTask {
    if (activeTool === 'route') {
        return 'routes';
    }
    if (activeTool === 'traffic') {
        return 'traffic';
    }
    return 'build';
}

function profileName(profileId: string): string {
    return profileId === 'local' ? 'Local road' : 'Wide road';
}

function briefDiagnostic(diagnostic: GeometryDiagnostic): string {
    switch (diagnostic.code) {
        case 'ZERO_LENGTH_SEGMENT':
            return 'Road needs two different points.';
        case 'DUPLICATE_SEGMENT':
            return 'That road already exists.';
        case 'UNKNOWN_PROFILE':
        case 'INVALID_PROFILE':
            return 'Choose a valid road profile.';
        case 'INVALID_SNAP_TARGET':
            return diagnostic.message;
        case 'COVERAGE_MISSING':
        case 'COVERAGE_ADDED':
        case 'PARTITION_MISMATCH':
        case 'TRIANGULATION_FAILED':
        case 'TRIANGLE_AREA_MISMATCH':
        case 'DEGENERATE_TRIANGLE':
            return 'Road geometry could not be accepted.';
        case 'AMBIGUOUS_INTERSECTION':
            return `Ambiguous endpoint intersection: ${formatSegmentIds(diagnostic)}.`;
        case 'UNSUPPORTED_PARALLEL_OVERLAP':
            return `Roads overlap along their centerlines: ${formatSegmentIds(diagnostic)}.`;
        default:
            return `${diagnostic.code}: Road could not be built.`;
    }
}

function formatSegmentIds(diagnostic: GeometryDiagnostic): string {
    return diagnostic.subject.segmentIds?.join(', ') ?? 'source segments';
}
