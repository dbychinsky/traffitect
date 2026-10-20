import { create } from 'zustand';
import {
    createRoadDeletionCandidate,
    createRoadProfileCandidate,
    createRoadCubicCurve,
    getRoadAngleAssistance,
    getRoadCurveAngleAssistance,
    snapConstructionEndpoint,
    transactRoadConstruction,
    type ConstructionEndpoint,
    type RoadAngleAssistance,
    type ReplacedRoadSegments,
} from '#/editor/roadEditorTransaction';
import { createEditorProfiles } from '#/editor/roadProfileCatalog';
import type { CubicBezierCurve } from '#/geometry/cubicBezier';
import {
    appendHistorySnapshot,
    cloneRoadNetwork,
    ROAD_EDITOR_HISTORY_CAPACITY,
    type RoadEditorHistorySnapshot,
    type RoadEditorHistoryCommand,
} from '#/editor/roadEditorHistory';
import { areaTwice, SNAP_GRID } from '#/geometry/clipper2Adapter';
import type { RoadSnapTarget } from '#/editor/roadEndpointSnapping';
import type { LegacyAdapterDiagnostic } from '#/geometry/legacyRoadNetworkAdapter';
import { compileRoadGeometry } from '#/geometry/roadGeometryCompiler';
import {
    type AuthoredRegionDefinition,
    type RegionBounds,
    type RegionCameraFrame,
} from '#/region/regionDefinition';
import { createRegionNetwork } from '#/region/regionNetwork';
import type {
    CompiledRoadGeometry,
    GeometryDiagnostic,
    RoadNetwork,
    WorldPoint,
} from '#/geometry/roadGeometryTypes';
import {
    findRouteViaWaypoints,
    pruneUnavailableSegmentIds,
    type RouteResult,
} from '#/routing/roadRouter';
import {
    deriveLaneGraph,
    type LaneGraphBuildResult,
    type LaneGraphDiagnostic,
} from '#/routing/laneGraph';
import {
    getSignalStateAtTime,
    type JunctionSignalPlan,
    type SignalControllerState,
    type SignalPlanDiagnostic,
} from '#/traffic/junctionSignals';
import {
    createSampleTrafficDemand,
    type TrafficDemand,
    type TrafficFlowAssignment,
} from '#/traffic/trafficFlows';
import {
    deriveTrafficState,
    type TrafficDerivedState,
} from '#/traffic/trafficState';
import {
    createEmptyRouteNodeSelection,
    extendRouteNodeSelection,
    type RouteNodeSelection,
} from '#/routing/routeSelection';

export type RoadEditorTool =
    'select' | 'road' | 'upgrade' | 'route' | 'traffic';
export type RouteInteractionMode = 'select' | 'close';
export type RouteConstructionStatus = 'selecting' | 'completed';
export type RoadConstructionGeometryKind = 'straight' | 'cubic-bezier';
export type RoadEditorOperation = 'construction' | 'delete' | 'change-profile';
export type RoadEditorHistoryAction = 'undo' | 'redo';
export type RegionInitializationStatus =
    'idle' | 'loading' | 'ready' | 'rejected';

interface ReconciledRouteState {
    readonly routeSelection: RouteNodeSelection;
    readonly routeResult?: RouteResult;
    readonly routeExtensionFailure?: RouteResult;
    readonly routeConstructionStatus: RouteConstructionStatus;
}

export type RegionInitializationDiagnostic =
    LegacyAdapterDiagnostic | GeometryDiagnostic;

export interface RegionInitializationState {
    readonly status: RegionInitializationStatus;
    readonly regionId?: string;
    readonly loadedNodeCount: number;
    readonly loadedSegmentCount: number;
    readonly excludedSegmentIds: readonly string[];
    readonly bounds?: RegionBounds;
    readonly camera?: RegionCameraFrame;
    readonly diagnostics: readonly RegionInitializationDiagnostic[];
}

export interface RoadEditorAttempt {
    readonly operation: RoadEditorOperation;
    readonly status: 'valid' | 'rejected';
    readonly candidate: RoadNetwork;
    readonly diagnostics: readonly GeometryDiagnostic[];
}

export interface RoadEditorHistoryFailure {
    readonly command: RoadEditorHistoryAction;
    readonly diagnostics: readonly GeometryDiagnostic[];
    readonly message: string;
}

export type { RouteNodeSelection } from '#/routing/routeSelection';

export interface RoadEditorState {
    readonly activeTool: RoadEditorTool;
    readonly sourceProfileId: string;
    readonly sourceGeometryKind: RoadConstructionGeometryKind;
    readonly snapToRoadEndpoints: boolean;
    readonly smoothContinuation: boolean;
    readonly snapTarget?: RoadSnapTarget;
    readonly upgradeProfileId: string;
    readonly network: RoadNetwork;
    readonly compiledGeometry?: CompiledRoadGeometry;
    readonly laneGraphResult: LaneGraphBuildResult;
    readonly laneDebugVisible: boolean;
    readonly trafficDemands: readonly TrafficDemand[];
    readonly trafficFlowAssignment: TrafficFlowAssignment;
    readonly signalPlans: Readonly<Record<string, JunctionSignalPlan>>;
    readonly signalPlanDiagnostics: Readonly<
        Record<string, readonly SignalPlanDiagnostic[]>
    >;
    readonly selectedTrafficJunctionId?: string;
    readonly trafficInspectionTimeSeconds: number;
    readonly trafficFlowVisible: boolean;
    readonly trafficSignalsVisible: boolean;
    readonly unavailableSegmentIds: readonly string[];
    readonly routeSelection: RouteNodeSelection;
    readonly routeResult?: RouteResult;
    readonly routeExtensionFailure?: RouteResult;
    readonly routeInteractionMode: RouteInteractionMode;
    readonly routeConstructionStatus: RouteConstructionStatus;
    readonly constructionStart?: ConstructionEndpoint;
    readonly previewEnd?: WorldPoint;
    readonly previewPointer?: WorldPoint;
    readonly angleAssist?: RoadAngleAssistance;
    readonly curveControlPoint?: WorldPoint;
    readonly curveControlPointer?: WorldPoint;
    readonly curveDraft?: CubicBezierCurve;
    readonly selectedSegmentId?: string;
    readonly upgradeTargetSegmentId?: string;
    readonly region: RegionInitializationState;
    readonly lastAttempt?: RoadEditorAttempt;
    readonly lastRejectedCandidate?: RoadNetwork;
    readonly past: readonly RoadEditorHistorySnapshot[];
    readonly future: readonly RoadEditorHistorySnapshot[];
    readonly lastHistoryCommand?: RoadEditorHistoryCommand;
    readonly lastHistoryFailure?: RoadEditorHistoryFailure;
    readonly lastSuccessfulOperation?: RoadEditorOperation;
    readonly selectTool: (tool: RoadEditorTool) => void;
    readonly setSnapToRoadEndpoints: (enabled: boolean) => void;
    readonly setSmoothContinuation: (enabled: boolean) => void;
    readonly setLaneDebugVisible: (visible: boolean) => void;
    readonly selectTrafficJunction: (
        junctionNodeId: string | undefined,
    ) => void;
    readonly setTrafficInspectionTime: (timeSeconds: number) => void;
    readonly setTrafficFlowVisible: (visible: boolean) => void;
    readonly setTrafficSignalsVisible: (visible: boolean) => void;
    readonly addSampleTrafficDemand: () => void;
    readonly setTrafficDemandRate: (demandId: string, rate: number) => void;
    readonly setSnapTarget: (target: RoadSnapTarget | undefined) => void;
    readonly selectSourceProfile: (profileId: string) => void;
    readonly selectSourceGeometry: (kind: RoadConstructionGeometryKind) => void;
    readonly selectUpgradeProfile: (profileId: string) => void;
    readonly setUpgradeTarget: (segmentId: string | undefined) => void;
    readonly setSegmentAvailability: (
        segmentId: string,
        available: boolean,
    ) => void;
    readonly selectRouteNode: (nodeId: string) => void;
    readonly finishRouteConstruction: () => void;
    readonly clearRoute: () => void;
    readonly setRouteInteractionMode: (mode: RouteInteractionMode) => void;
    readonly upgradeRoad: (segmentId: string) => void;
    readonly initializeRegion: (region: AuthoredRegionDefinition) => void;
    readonly beginConstruction: (
        point: WorldPoint,
        snappedEndpoint?: ConstructionEndpoint,
    ) => void;
    readonly updatePreview: (
        point: WorldPoint,
        snappedEndpoint?: ConstructionEndpoint,
    ) => void;
    readonly commitConstruction: (
        point: WorldPoint,
        snappedEndpoint?: ConstructionEndpoint,
    ) => void;
    readonly cancelConstruction: () => void;
    readonly reset: () => void;
    readonly selectRoad: (segmentId: string | undefined) => void;
    readonly clearSelection: () => void;
    readonly deleteSelectedRoad: () => void;
    readonly changeSelectedProfile: (profileId: string) => void;
    readonly undo: () => void;
    readonly redo: () => void;
    readonly handleEscape: () => void;
}

/** The initial empty road network used by the interactive editor. */
export function createEmptyRoadNetwork(): RoadNetwork {
    return {
        nodes: {},
        segments: {},
        profiles: createEditorProfiles(),
        identity: { networkId: 'editor-network' },
    };
}

/** Creates the empty derived lane graph for a clean editor state. */
export function createEmptyLaneGraphResult(): LaneGraphBuildResult {
    return deriveLaneGraph(createEmptyRoadNetwork());
}

/** Creates the empty M7 state used before the first accepted source edit. */
export function createEmptyTrafficState(): TrafficDerivedState {
    return deriveTrafficState(createEmptyLaneGraphResult(), [], [], {});
}

/** Creates the empty region lifecycle state before authored data is loaded. */
export function createEmptyRegionState(): RegionInitializationState {
    return {
        status: 'idle',
        loadedNodeCount: 0,
        loadedSegmentCount: 0,
        excludedSegmentIds: [],
        diagnostics: [],
    };
}

export const useRoadEditorStore = create<RoadEditorState>()((set, get) => ({
    ...createEmptyTrafficState(),
    activeTool: 'road',
    sourceProfileId: 'local',
    sourceGeometryKind: 'straight',
    snapToRoadEndpoints: true,
    smoothContinuation: false,
    snapTarget: undefined,
    upgradeProfileId: 'wide',
    network: createEmptyRoadNetwork(),
    unavailableSegmentIds: [],
    laneGraphResult: createEmptyLaneGraphResult(),
    laneDebugVisible: false,
    trafficDemands: [],
    selectedTrafficJunctionId: undefined,
    trafficInspectionTimeSeconds: 0,
    trafficFlowVisible: false,
    trafficSignalsVisible: false,
    routeSelection: createEmptyRouteNodeSelection(),
    routeInteractionMode: 'select',
    routeConstructionStatus: 'selecting',
    region: createEmptyRegionState(),
    past: [],
    future: [],
    selectTool: (activeTool) => {
        const state = get();
        const routeState =
            activeTool !== state.activeTool &&
            (activeTool === 'route' || state.activeTool === 'route')
                ? {
                      routeSelection: createEmptyRouteNodeSelection(),
                      routeResult: undefined,
                      routeExtensionFailure: undefined,
                      routeInteractionMode: 'select' as const,
                      routeConstructionStatus: 'selecting' as const,
                  }
                : {};
        const trafficInspectionState =
            state.activeTool === 'traffic' && activeTool !== 'traffic'
                ? { selectedTrafficJunctionId: undefined }
                : {};
        set({
            activeTool,
            constructionStart: undefined,
            previewEnd: undefined,
            previewPointer: undefined,
            curveControlPoint: undefined,
            curveControlPointer: undefined,
            curveDraft: undefined,
            angleAssist: undefined,
            selectedSegmentId: undefined,
            upgradeTargetSegmentId: undefined,
            snapTarget: undefined,
            ...routeState,
            ...trafficInspectionState,
        });
    },
    setSnapToRoadEndpoints: (enabled) => {
        const state = get();
        set({
            snapToRoadEndpoints: enabled,
            snapTarget: undefined,
            angleAssist: undefined,
        });
        if (
            state.constructionStart !== undefined &&
            state.previewPointer !== undefined
        ) {
            get().updatePreview(state.previewPointer);
        }
    },
    setSmoothContinuation: (smoothContinuation) => {
        const state = get();
        set({ smoothContinuation });
        if (
            state.constructionStart !== undefined &&
            state.previewPointer !== undefined
        ) {
            get().updatePreview(state.previewPointer);
        }
    },
    setLaneDebugVisible: (laneDebugVisible) => set({ laneDebugVisible }),
    selectTrafficJunction: (selectedTrafficJunctionId) => {
        const state = get();
        if (
            selectedTrafficJunctionId !== undefined &&
            !hasTrafficJunction(
                state.laneGraphResult,
                selectedTrafficJunctionId,
            )
        ) {
            return;
        }
        set({ selectedTrafficJunctionId });
    },
    setTrafficInspectionTime: (trafficInspectionTimeSeconds) =>
        set({ trafficInspectionTimeSeconds }),
    setTrafficFlowVisible: (trafficFlowVisible) => set({ trafficFlowVisible }),
    setTrafficSignalsVisible: (trafficSignalsVisible) =>
        set({ trafficSignalsVisible }),
    addSampleTrafficDemand: () => {
        const state = get();
        const sample = createSampleTrafficDemand(state.laneGraphResult.graph);
        if (sample === undefined) {
            return;
        }
        const trafficDemands = [
            ...state.trafficDemands.filter((demand) => demand.id !== sample.id),
            sample,
        ].sort(compareTrafficDemands);
        set({
            trafficDemands,
            ...rebuildTrafficState(state, trafficDemands),
        });
    },
    setTrafficDemandRate: (demandId, rateVehiclesPerHour) => {
        const state = get();
        const trafficDemands = state.trafficDemands.map((demand) =>
            demand.id === demandId
                ? { ...demand, rateVehiclesPerHour }
                : demand,
        );
        set({
            trafficDemands,
            ...rebuildTrafficState(state, trafficDemands),
        });
    },
    setSnapTarget: (snapTarget) => set({ snapTarget }),
    selectSourceProfile: (sourceProfileId) => set({ sourceProfileId }),
    selectSourceGeometry: (sourceGeometryKind) =>
        set({
            sourceGeometryKind,
            snapTarget: undefined,
            constructionStart: undefined,
            previewEnd: undefined,
            previewPointer: undefined,
            curveControlPoint: undefined,
            curveControlPointer: undefined,
            curveDraft: undefined,
            angleAssist: undefined,
        }),
    selectUpgradeProfile: (upgradeProfileId) => set({ upgradeProfileId }),
    setUpgradeTarget: (upgradeTargetSegmentId) =>
        set({ upgradeTargetSegmentId }),
    setSegmentAvailability: (segmentId, available) => {
        const state = get();
        if (state.network.segments[segmentId] === undefined) {
            return;
        }
        const unavailableSegmentIds = available
            ? state.unavailableSegmentIds.filter((id) => id !== segmentId)
            : sortIds([...state.unavailableSegmentIds, segmentId]);
        const laneGraphResult = deriveLaneGraph(state.network);
        set({
            unavailableSegmentIds,
            laneGraphResult,
            ...rebuildTrafficState(
                state,
                state.trafficDemands,
                laneGraphResult,
                unavailableSegmentIds,
            ),
            routeExtensionFailure: undefined,
            routeResult: calculateEditorRoute(
                state.network,
                state.routeSelection,
                unavailableSegmentIds,
            ),
        });
    },
    selectRouteNode: (nodeId) => selectRouteNode(set, get, nodeId),
    finishRouteConstruction: () => {
        const state = get();
        if (
            state.activeTool !== 'route' ||
            state.routeSelection.originNodeId === undefined ||
            state.routeSelection.destinationNodeId === undefined ||
            state.routeResult?.kind !== 'found' ||
            state.routeResult.segmentIds.length === 0
        ) {
            return;
        }
        set({ routeConstructionStatus: 'completed' });
    },
    clearRoute: () =>
        set({
            routeSelection: createEmptyRouteNodeSelection(),
            routeResult: undefined,
            routeExtensionFailure: undefined,
            routeConstructionStatus: 'selecting',
        }),
    setRouteInteractionMode: (routeInteractionMode) =>
        set({ routeInteractionMode }),
    upgradeRoad: (segmentId) => {
        const state = get();
        if (state.activeTool !== 'upgrade') {
            return;
        }
        if (state.network.segments[segmentId] === undefined) {
            return;
        }
        if (
            state.network.segments[segmentId]?.profileId ===
            state.upgradeProfileId
        ) {
            set({ selectedSegmentId: segmentId });
            return;
        }
        changeRoadProfile(set, state, segmentId, state.upgradeProfileId);
    },
    initializeRegion: (region) => initializeRegion(set, get, region),
    selectRoad: (selectedSegmentId) =>
        set({ selectedSegmentId, upgradeTargetSegmentId: undefined }),
    clearSelection: () =>
        set({
            selectedSegmentId: undefined,
            upgradeTargetSegmentId: undefined,
        }),
    handleEscape: () => {
        const state = get();
        if (state.constructionStart !== undefined) {
            state.cancelConstruction();
            return;
        }
        if (state.activeTool === 'upgrade') {
            set({
                activeTool: 'select',
                upgradeTargetSegmentId: undefined,
            });
            return;
        }
        state.clearSelection();
    },
    beginConstruction: (point, snappedEndpoint) => {
        const state = get();
        if (state.activeTool !== 'road') {
            return;
        }
        const start = resolveConstructionEndpoint(
            state,
            point,
            snappedEndpoint,
        ).endpoint;
        set({
            constructionStart: start,
            previewEnd: start.position,
            previewPointer: start.position,
            angleAssist: undefined,
            curveControlPoint: undefined,
            curveControlPointer: undefined,
            curveDraft: undefined,
            selectedSegmentId: undefined,
            lastAttempt: undefined,
            lastRejectedCandidate: undefined,
        });
    },
    updatePreview: (point, snappedEndpoint) => {
        const state = get();
        if (state.constructionStart === undefined) {
            return;
        }
        if (state.sourceGeometryKind === 'cubic-bezier') {
            if (state.curveControlPoint === undefined) {
                const control = resolveCurveControlPoint(state, point);
                set({
                    previewEnd: control.position,
                    previewPointer: point,
                    angleAssist: control.angleAssist,
                    curveDraft: createRoadCubicCurve(
                        state.network,
                        state.constructionStart,
                        control.position,
                        { position: control.position },
                        state.smoothContinuation,
                    ),
                });
                return;
            }
            const rawControlPoint =
                state.curveControlPointer ?? state.curveControlPoint;
            const control = resolveCurveControlPoint(state, rawControlPoint);
            const endpoint = resolveConstructionEndpoint(
                state,
                point,
                snappedEndpoint,
            );
            const resolvedPreview = resolveCurveEndPoint(
                state,
                control.position,
                endpoint.endpoint,
            );
            set({
                previewEnd: resolvedPreview.endpoint.position,
                previewPointer: point,
                angleAssist: resolvedPreview.angleAssist,
                curveDraft: createRoadCubicCurve(
                    state.network,
                    state.constructionStart,
                    control.position,
                    resolvedPreview.endpoint,
                    state.smoothContinuation,
                ),
            });
            return;
        }
        const resolvedPreview = resolveConstructionEndpoint(
            state,
            point,
            snappedEndpoint,
            true,
        );
        set({
            previewEnd: resolvedPreview.endpoint.position,
            previewPointer: point,
            angleAssist: resolvedPreview.angleAssist,
        });
    },
    commitConstruction: (point, snappedEndpoint) => {
        const state = get();
        if (state.constructionStart === undefined) {
            return;
        }
        if (
            state.sourceGeometryKind === 'cubic-bezier' &&
            state.curveControlPoint === undefined
        ) {
            const control = resolveCurveControlPoint(state, point);
            set({
                previewEnd: control.position,
                previewPointer: point,
                curveControlPoint: control.position,
                curveControlPointer: point,
                angleAssist: control.angleAssist,
                curveDraft: createRoadCubicCurve(
                    state.network,
                    state.constructionStart,
                    control.position,
                    { position: control.position },
                    state.smoothContinuation,
                ),
            });
            return;
        }
        const resolvedCommit =
            state.sourceGeometryKind === 'cubic-bezier'
                ? resolveCurveEndPoint(
                      state,
                      resolveCurveControlPoint(
                          state,
                          state.curveControlPointer ?? state.curveControlPoint!,
                      ).position,
                      resolveConstructionEndpoint(state, point, snappedEndpoint)
                          .endpoint,
                  )
                : resolveConstructionEndpoint(
                      state,
                      point,
                      snappedEndpoint,
                      true,
                  );
        const commitEndpoint = resolvedCommit.endpoint;
        const commitPoint = commitEndpoint.position;
        const controlPoint =
            state.sourceGeometryKind === 'cubic-bezier'
                ? resolveCurveControlPoint(
                      state,
                      state.curveControlPointer ?? state.curveControlPoint!,
                  ).position
                : undefined;
        const constructionGeometry =
            state.sourceGeometryKind === 'cubic-bezier' &&
            state.curveControlPoint !== undefined
                ? (() => {
                      const curve = createRoadCubicCurve(
                          state.network,
                          state.constructionStart!,
                          controlPoint!,
                          commitEndpoint,
                          state.smoothContinuation,
                      );
                      return {
                          kind: 'cubic-bezier' as const,
                          startControl: curve.startControl,
                          endControl: curve.endControl,
                      };
                  })()
                : { kind: 'straight' as const };
        const result = transactRoadConstruction(
            state.network,
            state.constructionStart,
            commitEndpoint,
            state.sourceProfileId,
            constructionGeometry,
        );
        if (result.status === 'rejected') {
            set({
                lastAttempt: {
                    operation: 'construction',
                    status: 'rejected',
                    candidate: result.candidate,
                    diagnostics: result.diagnostics,
                },
                lastRejectedCandidate: result.candidate,
                previewEnd: commitPoint,
                previewPointer: point,
                angleAssist: resolvedCommit.angleAssist,
            });
            return;
        }
        publishAcceptedEdit(
            set,
            state,
            result.candidate,
            result.compilation.value,
            {
                operation: 'construction',
                status: 'valid',
                candidate: result.candidate,
                diagnostics: result.compilation.diagnostics,
            },
            {
                constructionStart: undefined,
                previewEnd: undefined,
                previewPointer: undefined,
                curveControlPoint: undefined,
                curveControlPointer: undefined,
                curveDraft: undefined,
                angleAssist: undefined,
            },
            result.replacedSegments,
        );
    },
    deleteSelectedRoad: () => {
        const state = get();
        if (state.selectedSegmentId === undefined) {
            return;
        }
        const candidate = createRoadDeletionCandidate(
            state.network,
            state.selectedSegmentId,
        );
        publishEdit(set, state, candidate, 'delete');
    },
    changeSelectedProfile: (profileId) => {
        const state = get();
        changeRoadProfile(set, state, state.selectedSegmentId, profileId);
    },
    undo: () => restoreHistory(set, get, 'undo'),
    redo: () => restoreHistory(set, get, 'redo'),
    cancelConstruction: () =>
        set({
            snapTarget: undefined,
            constructionStart: undefined,
            previewEnd: undefined,
            previewPointer: undefined,
            curveControlPoint: undefined,
            curveControlPointer: undefined,
            curveDraft: undefined,
            angleAssist: undefined,
            lastAttempt: undefined,
            lastRejectedCandidate: undefined,
        }),
    reset: () =>
        set({
            activeTool: 'road',
            sourceProfileId: 'local',
            sourceGeometryKind: 'straight',
            snapToRoadEndpoints: true,
            smoothContinuation: false,
            network: createEmptyRoadNetwork(),
            compiledGeometry: undefined,
            laneGraphResult: createEmptyLaneGraphResult(),
            laneDebugVisible: false,
            trafficDemands: [],
            ...createEmptyTrafficState(),
            selectedTrafficJunctionId: undefined,
            trafficInspectionTimeSeconds: 0,
            trafficFlowVisible: false,
            trafficSignalsVisible: false,
            unavailableSegmentIds: [],
            routeSelection: createEmptyRouteNodeSelection(),
            routeResult: undefined,
            routeExtensionFailure: undefined,
            routeInteractionMode: 'select',
            routeConstructionStatus: 'selecting',
            snapTarget: undefined,
            constructionStart: undefined,
            previewEnd: undefined,
            previewPointer: undefined,
            angleAssist: undefined,
            curveControlPoint: undefined,
            curveControlPointer: undefined,
            curveDraft: undefined,
            selectedSegmentId: undefined,
            upgradeTargetSegmentId: undefined,
            upgradeProfileId: 'wide',
            region: createEmptyRegionState(),
            lastAttempt: undefined,
            lastRejectedCandidate: undefined,
            past: [],
            future: [],
            lastHistoryCommand: undefined,
            lastHistoryFailure: undefined,
            lastSuccessfulOperation: undefined,
        }),
}));

function resolveConstructionEndpoint(
    state: RoadEditorState,
    point: WorldPoint,
    snappedEndpoint: ConstructionEndpoint | undefined,
    assistAngle: boolean = false,
): {
    readonly endpoint: ConstructionEndpoint;
    readonly angleAssist?: RoadAngleAssistance;
} {
    if (!state.snapToRoadEndpoints) {
        return { endpoint: { position: point } };
    }
    const resolved =
        snappedEndpoint ?? snapConstructionEndpoint(state.network, point);
    if (
        !assistAngle ||
        resolved.nodeId !== undefined ||
        resolved.join !== undefined
    ) {
        return { endpoint: resolved };
    }
    const angleAssist = getRoadAngleAssistance(
        state.network,
        state.constructionStart ?? { position: point },
        point,
    );
    if (angleAssist === undefined) {
        return { endpoint: resolved };
    }
    return {
        endpoint: { position: angleAssist.position },
        angleAssist,
    };
}

function resolveCurveControlPoint(
    state: RoadEditorState,
    point: WorldPoint,
): {
    readonly position: WorldPoint;
    readonly angleAssist?: RoadAngleAssistance;
} {
    if (
        !state.snapToRoadEndpoints ||
        state.smoothContinuation ||
        state.constructionStart === undefined
    ) {
        return { position: point };
    }
    const angleAssist = getRoadCurveAngleAssistance(
        state.network,
        state.constructionStart,
        point,
        point,
        'curve-control',
    );
    return {
        position: angleAssist?.position ?? point,
        angleAssist,
    };
}

function resolveCurveEndPoint(
    state: RoadEditorState,
    controlPoint: WorldPoint,
    endpoint: ConstructionEndpoint,
): {
    readonly endpoint: ConstructionEndpoint;
    readonly angleAssist?: RoadAngleAssistance;
} {
    if (
        !state.snapToRoadEndpoints ||
        state.constructionStart === undefined ||
        endpoint.nodeId !== undefined ||
        endpoint.join !== undefined
    ) {
        return { endpoint };
    }
    const angleAssist = getRoadCurveAngleAssistance(
        state.network,
        state.constructionStart,
        controlPoint,
        endpoint.position,
        'curve-end',
    );
    return {
        endpoint: { position: angleAssist?.position ?? endpoint.position },
        angleAssist,
    };
}

function publishEdit(
    set: (partial: Partial<RoadEditorState>) => void,
    state: RoadEditorState,
    candidate: RoadNetwork,
    operation: Exclude<RoadEditorOperation, 'construction'>,
    selectedSegmentId: string | undefined = state.selectedSegmentId,
): void {
    if (candidate === state.network) {
        return;
    }
    const compilation = compileRoadGeometry(candidate);
    if (compilation.status === 'rejected') {
        set({
            lastAttempt: {
                operation,
                status: 'rejected',
                candidate,
                diagnostics: compilation.diagnostics,
            },
            lastRejectedCandidate: candidate,
        });
        return;
    }
    publishAcceptedEdit(
        set,
        state,
        candidate,
        compilation.value,
        {
            operation,
            status: 'valid',
            candidate,
            diagnostics: compilation.diagnostics,
        },
        {
            selectedSegmentId:
                operation === 'delete' ? undefined : selectedSegmentId,
        },
    );
}

function changeRoadProfile(
    set: (partial: Partial<RoadEditorState>) => void,
    state: RoadEditorState,
    segmentId: string | undefined,
    profileId: string,
): void {
    if (segmentId === undefined) {
        return;
    }
    if (state.network.segments[segmentId]?.profileId === profileId) {
        set({ selectedSegmentId: segmentId });
        return;
    }
    const candidate = createRoadProfileCandidate(
        state.network,
        segmentId,
        profileId,
    );
    publishEdit(set, state, candidate, 'change-profile', segmentId);
}

function initializeRegion(
    set: (partial: Partial<RoadEditorState>) => void,
    get: () => RoadEditorState,
    region: AuthoredRegionDefinition,
): void {
    const state = get();
    if (
        state.region.status !== 'idle' ||
        Object.keys(state.network.segments).length > 0 ||
        state.past.length > 0
    ) {
        return;
    }
    set({
        region: {
            status: 'loading',
            regionId: region.id,
            loadedNodeCount: 0,
            loadedSegmentCount: 0,
            excludedSegmentIds: [],
            bounds: region.bounds,
            camera: region.camera,
            diagnostics: [],
        },
    });
    const regionNetwork = createRegionNetwork(region);
    if (!regionNetwork.ok) {
        set({
            region: createRejectedRegionState(
                region,
                regionNetwork.diagnostics,
            ),
        });
        return;
    }
    const compilation = compileRoadGeometry(regionNetwork.network);
    if (compilation.status === 'rejected') {
        set({
            region: createRejectedRegionState(region, compilation.diagnostics),
        });
        return;
    }
    const laneGraphResult = deriveLaneGraph(regionNetwork.network);
    const trafficState = rebuildTrafficState(
        state,
        state.trafficDemands,
        laneGraphResult,
        [],
        {},
    );
    set({
        network: regionNetwork.network,
        compiledGeometry: compilation.value,
        laneGraphResult,
        ...trafficState,
        snapTarget: undefined,
        unavailableSegmentIds: [],
        routeSelection: createEmptyRouteNodeSelection(),
        routeResult: undefined,
        routeExtensionFailure: undefined,
        routeInteractionMode: 'select',
        routeConstructionStatus: 'selecting',
        constructionStart: undefined,
        previewEnd: undefined,
        previewPointer: undefined,
        angleAssist: undefined,
        curveControlPointer: undefined,
        selectedSegmentId: undefined,
        upgradeTargetSegmentId: undefined,
        past: [],
        future: [],
        lastAttempt: undefined,
        lastRejectedCandidate: undefined,
        lastHistoryCommand: undefined,
        lastHistoryFailure: undefined,
        lastSuccessfulOperation: undefined,
        region: {
            status: 'ready',
            regionId: region.id,
            loadedNodeCount: Object.keys(regionNetwork.network.nodes).length,
            loadedSegmentCount: Object.keys(regionNetwork.network.segments)
                .length,
            excludedSegmentIds: [],
            bounds: region.bounds,
            camera: region.camera,
            diagnostics: [],
        },
    });
}

function createRejectedRegionState(
    region: AuthoredRegionDefinition,
    diagnostics: readonly RegionInitializationDiagnostic[],
): RegionInitializationState {
    return {
        status: 'rejected',
        regionId: region.id,
        loadedNodeCount: 0,
        loadedSegmentCount: 0,
        excludedSegmentIds: diagnostics.flatMap((item) =>
            item.code === 'UNSUPPORTED_CUBIC_GEOMETRY'
                ? (item.subject.segmentIds ?? [])
                : [],
        ),
        bounds: region.bounds,
        camera: region.camera,
        diagnostics,
    };
}

function publishAcceptedEdit(
    set: (partial: Partial<RoadEditorState>) => void,
    state: RoadEditorState,
    candidate: RoadNetwork,
    compiledGeometry: CompiledRoadGeometry,
    lastAttempt: RoadEditorAttempt,
    cleanup: Partial<
        Pick<
            RoadEditorState,
            | 'constructionStart'
            | 'previewEnd'
            | 'previewPointer'
            | 'selectedSegmentId'
            | 'angleAssist'
            | 'curveControlPoint'
            | 'curveControlPointer'
            | 'curveDraft'
        >
    >,
    replacedSegments: ReplacedRoadSegments = {},
): void {
    const unavailableSegmentIds = inheritUnavailableSegmentIds(
        state.unavailableSegmentIds,
        candidate,
        replacedSegments,
    );
    const historyUnavailableSegmentIds =
        lastAttempt.operation === 'delete' &&
        state.selectedSegmentId !== undefined
            ? state.unavailableSegmentIds.filter(
                  (id) => id !== state.selectedSegmentId,
              )
            : state.unavailableSegmentIds;
    const routeState = reconcileRouteState(
        candidate,
        state.routeSelection,
        state.routeConstructionStatus,
        unavailableSegmentIds,
    );
    const laneGraphResult = deriveLaneGraph(candidate);
    set({
        network: candidate,
        compiledGeometry,
        laneGraphResult,
        ...rebuildTrafficState(
            state,
            state.trafficDemands,
            laneGraphResult,
            unavailableSegmentIds,
        ),
        snapTarget: undefined,
        unavailableSegmentIds,
        ...routeState,
        ...cleanup,
        past: appendHistorySnapshot(
            state.past,
            state.network,
            historyUnavailableSegmentIds,
        ),
        future: [],
        lastAttempt,
        lastRejectedCandidate: undefined,
        lastHistoryCommand: 'edit',
        lastHistoryFailure: undefined,
        lastSuccessfulOperation: lastAttempt.operation,
    });
}

function restoreHistory(
    set: (partial: Partial<RoadEditorState>) => void,
    get: () => RoadEditorState,
    command: RoadEditorHistoryAction,
): void {
    const state = get();
    const target =
        command === 'undo'
            ? state.past[state.past.length - 1]
            : state.future[0];
    if (target === undefined) {
        return;
    }
    const restoredNetwork = cloneRoadNetwork(target.network);
    const compilation = compileRoadGeometry(restoredNetwork);
    if (compilation.status === 'rejected') {
        set({
            lastHistoryFailure: {
                command,
                diagnostics: compilation.diagnostics,
                message: `Unable to restore the ${command} road editor state.`,
            },
        });
        return;
    }

    const selectedSegmentId =
        state.selectedSegmentId !== undefined &&
        restoredNetwork.segments[state.selectedSegmentId] !== undefined
            ? state.selectedSegmentId
            : undefined;
    const nextPast =
        command === 'undo'
            ? state.past.slice(0, -1)
            : [
                  ...state.past,
                  {
                      network: cloneRoadNetwork(state.network),
                      unavailableSegmentIds: [...state.unavailableSegmentIds],
                  },
              ].slice(-ROAD_EDITOR_HISTORY_CAPACITY);
    const nextFuture =
        command === 'undo'
            ? [
                  {
                      network: cloneRoadNetwork(state.network),
                      unavailableSegmentIds: [...state.unavailableSegmentIds],
                  },
                  ...state.future,
              ]
            : state.future.slice(1);
    const unavailableSegmentIds = reconcileUnavailableSegmentIds(
        restoredNetwork,
        target.unavailableSegmentIds,
    );
    const routeState = reconcileRouteState(
        restoredNetwork,
        state.routeSelection,
        state.routeConstructionStatus,
        unavailableSegmentIds,
    );
    const laneGraphResult = deriveLaneGraph(restoredNetwork);

    set({
        network: restoredNetwork,
        compiledGeometry: compilation.value,
        laneGraphResult,
        ...rebuildTrafficState(
            state,
            state.trafficDemands,
            laneGraphResult,
            unavailableSegmentIds,
        ),
        snapTarget: undefined,
        unavailableSegmentIds,
        ...routeState,
        constructionStart: undefined,
        previewEnd: undefined,
        previewPointer: undefined,
        angleAssist: undefined,
        curveControlPointer: undefined,
        selectedSegmentId,
        past: nextPast,
        future: nextFuture,
        lastAttempt: undefined,
        lastRejectedCandidate: undefined,
        lastHistoryCommand: command,
        lastHistoryFailure: undefined,
    });
}

export function getRoadEditorSnapshot(): RoadEditorTestSnapshot {
    const state = useRoadEditorStore.getState();
    const selectedSignalPlan =
        state.selectedTrafficJunctionId === undefined
            ? undefined
            : state.signalPlans[state.selectedTrafficJunctionId];
    const selectedMovementIds = state.laneGraphResult.graph.connections
        .filter(
            (connection) =>
                connection.junctionNodeId === state.selectedTrafficJunctionId,
        )
        .map((connection) => connection.id);
    return {
        tool: state.activeTool,
        sourceProfileId: state.sourceProfileId,
        snapToRoadEndpoints: state.snapToRoadEndpoints,
        smoothContinuation: state.smoothContinuation,
        snapTarget: state.snapTarget,
        upgradeProfileId: state.upgradeProfileId,
        acceptedNodeCount: Object.keys(state.network.nodes).length,
        acceptedSegmentCount: Object.keys(state.network.segments).length,
        acceptedCompiled:
            state.compiledGeometry === undefined
                ? { status: 'empty' }
                : {
                      status: 'valid',
                      area:
                          (Number(areaTwice(state.compiledGeometry.produced)) *
                              SNAP_GRID ** 2) /
                          2,
                      triangleCount: state.compiledGeometry.triangles.length,
                      junctionCount: state.compiledGeometry.junctions.length,
                  },
        acceptedNetwork: state.network,
        laneGraphStatus: state.laneGraphResult.status,
        laneCount: Object.keys(state.laneGraphResult.graph.lanes).length,
        laneIds: Object.keys(state.laneGraphResult.graph.lanes).sort(),
        laneConnectionCount: state.laneGraphResult.graph.connections.length,
        laneConnectionIds: state.laneGraphResult.graph.connections
            .map((connection) => connection.id)
            .sort(),
        laneGraphDiagnostics: state.laneGraphResult.diagnostics,
        laneDebugVisible: state.laneDebugVisible,
        trafficDemands: state.trafficDemands,
        trafficFlowAssignment: state.trafficFlowAssignment,
        signalPlans: state.signalPlans,
        signalPlanDiagnostics: state.signalPlanDiagnostics,
        selectedTrafficJunctionId: state.selectedTrafficJunctionId,
        trafficInspectionTimeSeconds: state.trafficInspectionTimeSeconds,
        trafficFlowVisible: state.trafficFlowVisible,
        trafficSignalsVisible: state.trafficSignalsVisible,
        trafficSignalState: getSignalStateAtTime(
            selectedSignalPlan,
            state.trafficInspectionTimeSeconds,
            selectedMovementIds,
        ),
        constructionStart: state.constructionStart,
        previewEnd: state.previewEnd,
        previewPointer: state.previewPointer,
        angleAssist: state.angleAssist,
        curveControlPoint: state.curveControlPoint,
        curveDraft: state.curveDraft,
        selectedSegmentId: state.selectedSegmentId,
        upgradeTargetSegmentId: state.upgradeTargetSegmentId,
        region: state.region,
        lastAttempt: state.lastAttempt,
        lastRejectedCandidate: state.lastRejectedCandidate,
        history: {
            canUndo: state.past.length > 0,
            canRedo: state.future.length > 0,
            pastDepth: state.past.length,
            futureDepth: state.future.length,
            capacity: ROAD_EDITOR_HISTORY_CAPACITY,
        },
        networkId: state.network.identity?.networkId,
        unavailableSegmentIds: state.unavailableSegmentIds,
        routeSelection: state.routeSelection,
        routeResult: state.routeResult,
        routeExtensionFailure: state.routeExtensionFailure,
        routeInteractionMode: state.routeInteractionMode,
        routeConstructionStatus: state.routeConstructionStatus,
        acceptedNodeIds: Object.keys(state.network.nodes).sort(),
        acceptedSegmentIds: Object.keys(state.network.segments).sort(),
        lastHistoryCommand: state.lastHistoryCommand,
        lastHistoryFailure: state.lastHistoryFailure,
        lastSuccessfulOperation: state.lastSuccessfulOperation,
    };
}

export interface RoadEditorTestSnapshot {
    readonly tool: RoadEditorTool;
    readonly sourceProfileId: string;
    readonly snapToRoadEndpoints: boolean;
    readonly smoothContinuation: boolean;
    readonly snapTarget?: RoadSnapTarget;
    readonly upgradeProfileId: string;
    readonly acceptedNodeCount: number;
    readonly acceptedSegmentCount: number;
    readonly acceptedCompiled:
        | { readonly status: 'empty' }
        | {
              readonly status: 'valid';
              readonly area: number;
              readonly triangleCount: number;
              readonly junctionCount: number;
          };
    readonly acceptedNetwork: RoadNetwork;
    readonly laneGraphStatus: LaneGraphBuildResult['status'];
    readonly laneCount: number;
    readonly laneIds: readonly string[];
    readonly laneConnectionCount: number;
    readonly laneConnectionIds: readonly string[];
    readonly laneGraphDiagnostics: readonly LaneGraphDiagnostic[];
    readonly laneDebugVisible: boolean;
    readonly trafficDemands: readonly TrafficDemand[];
    readonly trafficFlowAssignment: TrafficFlowAssignment;
    readonly signalPlans: Readonly<Record<string, JunctionSignalPlan>>;
    readonly signalPlanDiagnostics: Readonly<
        Record<string, readonly SignalPlanDiagnostic[]>
    >;
    readonly selectedTrafficJunctionId?: string;
    readonly trafficInspectionTimeSeconds: number;
    readonly trafficFlowVisible: boolean;
    readonly trafficSignalsVisible: boolean;
    readonly trafficSignalState: SignalControllerState;
    readonly constructionStart?: ConstructionEndpoint;
    readonly previewEnd?: WorldPoint;
    readonly previewPointer?: WorldPoint;
    readonly angleAssist?: RoadAngleAssistance;
    readonly curveControlPoint?: WorldPoint;
    readonly curveDraft?: CubicBezierCurve;
    readonly selectedSegmentId?: string;
    readonly upgradeTargetSegmentId?: string;
    readonly region: RegionInitializationState;
    readonly lastAttempt?: RoadEditorAttempt;
    readonly lastRejectedCandidate?: RoadNetwork;
    readonly history: {
        readonly canUndo: boolean;
        readonly canRedo: boolean;
        readonly pastDepth: number;
        readonly futureDepth: number;
        readonly capacity: number;
    };
    readonly networkId?: string;
    readonly unavailableSegmentIds: readonly string[];
    readonly routeSelection: RouteNodeSelection;
    readonly routeResult?: RouteResult;
    readonly routeExtensionFailure?: RouteResult;
    readonly routeInteractionMode: RouteInteractionMode;
    readonly routeConstructionStatus: RouteConstructionStatus;
    readonly acceptedNodeIds: readonly string[];
    readonly acceptedSegmentIds: readonly string[];
    readonly lastHistoryCommand?: RoadEditorHistoryCommand;
    readonly lastHistoryFailure?: RoadEditorHistoryFailure;
    readonly lastSuccessfulOperation?: RoadEditorOperation;
}

function selectRouteNode(
    set: (partial: Partial<RoadEditorState>) => void,
    get: () => RoadEditorState,
    nodeId: string,
): void {
    const state = get();
    if (
        state.activeTool !== 'route' ||
        state.routeConstructionStatus === 'completed' ||
        state.network.nodes[nodeId] === undefined
    ) {
        return;
    }
    if (getLastRouteNodeId(state.routeSelection) === nodeId) {
        return;
    }
    const routeSelection = extendRouteNodeSelection(
        state.routeSelection,
        nodeId,
    );
    const routeResult = calculateEditorRoute(
        state.network,
        routeSelection,
        state.unavailableSegmentIds,
    );
    if (routeResult !== undefined && routeResult.kind !== 'found') {
        set({ routeExtensionFailure: routeResult });
        return;
    }
    set({
        routeSelection,
        routeResult,
        routeExtensionFailure: undefined,
    });
}

function getLastRouteNodeId(
    routeSelection: RouteNodeSelection,
): string | undefined {
    return routeSelection.destinationNodeId ?? routeSelection.originNodeId;
}

function calculateEditorRoute(
    network: RoadNetwork,
    routeSelection: RouteNodeSelection,
    unavailableSegmentIds: readonly string[],
): RouteResult | undefined {
    if (
        routeSelection.originNodeId === undefined ||
        routeSelection.destinationNodeId === undefined
    ) {
        return undefined;
    }
    return findRouteViaWaypoints({
        network,
        originNodeId: routeSelection.originNodeId,
        destinationNodeId: routeSelection.destinationNodeId,
        waypointNodeIds: routeSelection.waypointNodeIds,
        unavailableSegmentIds: new Set(unavailableSegmentIds),
    });
}

function reconcileRouteState(
    network: RoadNetwork,
    routeSelection: RouteNodeSelection,
    routeConstructionStatus: RouteConstructionStatus,
    unavailableSegmentIds: readonly string[],
): ReconciledRouteState {
    const normalizedSelection = normalizeRouteSelection(
        network,
        routeSelection,
    );
    if (normalizedSelection.originNodeId === undefined) {
        return {
            routeSelection: createEmptyRouteNodeSelection(),
            routeResult: undefined,
            routeExtensionFailure: undefined,
            routeConstructionStatus: 'selecting',
        };
    }

    const routeResult = calculateEditorRoute(
        network,
        normalizedSelection,
        unavailableSegmentIds,
    );
    const hasSuccessfulRoute =
        routeResult?.kind === 'found' && routeResult.segmentIds.length > 0;
    return {
        routeSelection: normalizedSelection,
        routeResult,
        routeExtensionFailure: undefined,
        routeConstructionStatus:
            routeConstructionStatus === 'completed' && hasSuccessfulRoute
                ? 'completed'
                : 'selecting',
    };
}

function normalizeRouteSelection(
    network: RoadNetwork,
    routeSelection: RouteNodeSelection,
): RouteNodeSelection {
    if (
        routeSelection.originNodeId === undefined ||
        network.nodes[routeSelection.originNodeId] === undefined
    ) {
        return createEmptyRouteNodeSelection();
    }

    const waypointNodeIds = routeSelection.waypointNodeIds.filter(
        (nodeId) => network.nodes[nodeId] !== undefined,
    );
    const destinationNodeId = routeSelection.destinationNodeId;
    if (
        destinationNodeId === undefined ||
        network.nodes[destinationNodeId] === undefined
    ) {
        return {
            originNodeId: routeSelection.originNodeId,
            waypointNodeIds,
        };
    }
    return {
        originNodeId: routeSelection.originNodeId,
        waypointNodeIds,
        destinationNodeId,
    };
}

function reconcileUnavailableSegmentIds(
    network: RoadNetwork,
    unavailableSegmentIds: readonly string[],
): readonly string[] {
    return [
        ...pruneUnavailableSegmentIds(network, new Set(unavailableSegmentIds)),
    ];
}

function inheritUnavailableSegmentIds(
    unavailableSegmentIds: readonly string[],
    network: RoadNetwork,
    replacedSegments: ReplacedRoadSegments,
): readonly string[] {
    const inheritedSegmentIds = unavailableSegmentIds.flatMap(
        (segmentId) => replacedSegments[segmentId] ?? [segmentId],
    );
    return reconcileUnavailableSegmentIds(network, inheritedSegmentIds);
}

function sortIds(ids: readonly string[]): readonly string[] {
    return [...new Set(ids)].sort((first, second) =>
        first.localeCompare(second),
    );
}

function rebuildTrafficState(
    state: RoadEditorState,
    trafficDemands: readonly TrafficDemand[] = state.trafficDemands,
    laneGraphResult: LaneGraphBuildResult = state.laneGraphResult,
    unavailableSegmentIds: readonly string[] = state.unavailableSegmentIds,
    previousSignalPlans: Readonly<
        Record<string, JunctionSignalPlan>
    > = state.signalPlans,
): TrafficDerivedState & { readonly selectedTrafficJunctionId?: string } {
    const derived = deriveTrafficState(
        laneGraphResult,
        trafficDemands,
        unavailableSegmentIds,
        previousSignalPlans,
    );
    const selectedTrafficJunctionId = hasTrafficJunction(
        laneGraphResult,
        state.selectedTrafficJunctionId,
    )
        ? state.selectedTrafficJunctionId
        : undefined;
    return { ...derived, selectedTrafficJunctionId };
}

function hasTrafficJunction(
    laneGraphResult: LaneGraphBuildResult,
    junctionNodeId: string | undefined,
): boolean {
    return (
        junctionNodeId !== undefined &&
        laneGraphResult.graph.connections.some(
            (connection) => connection.junctionNodeId === junctionNodeId,
        )
    );
}

function compareTrafficDemands(
    first: TrafficDemand,
    second: TrafficDemand,
): number {
    return first.id.localeCompare(second.id);
}
