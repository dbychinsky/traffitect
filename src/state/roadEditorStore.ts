import { create } from 'zustand';
import {
    createRoadDeletionCandidate,
    createRoadProfileCandidate,
    snapConstructionEndpoint,
    transactRoadConstruction,
    type ConstructionEndpoint,
} from '#/editor/roadEditorTransaction';
import { createEditorProfiles } from '#/editor/roadProfileCatalog';
import {
    createCurveFromControlPoint,
    type CubicBezierCurve,
} from '#/geometry/cubicBezier';
import {
    appendHistorySnapshot,
    cloneRoadNetwork,
    ROAD_EDITOR_HISTORY_CAPACITY,
    type RoadEditorHistoryCommand,
} from '#/editor/roadEditorHistory';
import { areaTwice, SNAP_GRID } from '#/geometry/clipper2Adapter';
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

export type RoadEditorTool = 'select' | 'road' | 'upgrade';
export type RoadConstructionGeometryKind = 'straight' | 'cubic-bezier';
export type RoadEditorOperation = 'construction' | 'delete' | 'change-profile';
export type RoadEditorHistoryAction = 'undo' | 'redo';
export type RegionInitializationStatus =
    'idle' | 'loading' | 'ready' | 'rejected';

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

export interface RoadEditorState {
    readonly activeTool: RoadEditorTool;
    readonly sourceProfileId: string;
    readonly sourceGeometryKind: RoadConstructionGeometryKind;
    readonly snapToRoadEndpoints: boolean;
    readonly upgradeProfileId: string;
    readonly network: RoadNetwork;
    readonly compiledGeometry?: CompiledRoadGeometry;
    readonly constructionStart?: ConstructionEndpoint;
    readonly previewEnd?: WorldPoint;
    readonly curveControlPoint?: WorldPoint;
    readonly curveDraft?: CubicBezierCurve;
    readonly selectedSegmentId?: string;
    readonly upgradeTargetSegmentId?: string;
    readonly region: RegionInitializationState;
    readonly lastAttempt?: RoadEditorAttempt;
    readonly lastRejectedCandidate?: RoadNetwork;
    readonly past: readonly RoadNetwork[];
    readonly future: readonly RoadNetwork[];
    readonly lastHistoryCommand?: RoadEditorHistoryCommand;
    readonly lastHistoryFailure?: RoadEditorHistoryFailure;
    readonly lastSuccessfulOperation?: RoadEditorOperation;
    readonly selectTool: (tool: RoadEditorTool) => void;
    readonly setSnapToRoadEndpoints: (enabled: boolean) => void;
    readonly selectSourceProfile: (profileId: string) => void;
    readonly selectSourceGeometry: (kind: RoadConstructionGeometryKind) => void;
    readonly selectUpgradeProfile: (profileId: string) => void;
    readonly setUpgradeTarget: (segmentId: string | undefined) => void;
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
    activeTool: 'road',
    sourceProfileId: 'local',
    sourceGeometryKind: 'straight',
    snapToRoadEndpoints: true,
    upgradeProfileId: 'wide',
    network: createEmptyRoadNetwork(),
    region: createEmptyRegionState(),
    past: [],
    future: [],
    selectTool: (activeTool) =>
        set({
            activeTool,
            constructionStart: undefined,
            previewEnd: undefined,
            curveControlPoint: undefined,
            curveDraft: undefined,
            selectedSegmentId: undefined,
            upgradeTargetSegmentId: undefined,
        }),
    setSnapToRoadEndpoints: (enabled) => set({ snapToRoadEndpoints: enabled }),
    selectSourceProfile: (sourceProfileId) => set({ sourceProfileId }),
    selectSourceGeometry: (sourceGeometryKind) =>
        set({
            sourceGeometryKind,
            constructionStart: undefined,
            previewEnd: undefined,
            curveControlPoint: undefined,
            curveDraft: undefined,
        }),
    selectUpgradeProfile: (upgradeProfileId) => set({ upgradeProfileId }),
    setUpgradeTarget: (upgradeTargetSegmentId) =>
        set({ upgradeTargetSegmentId }),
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
        );
        set({
            constructionStart: start,
            previewEnd: start.position,
            curveControlPoint: undefined,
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
        const previewPoint = resolveConstructionPoint(
            state,
            point,
            snappedEndpoint,
            state.sourceGeometryKind === 'straight' ||
                state.curveControlPoint !== undefined,
        );
        if (
            state.sourceGeometryKind === 'cubic-bezier' &&
            state.curveControlPoint !== undefined
        ) {
            set({
                previewEnd: previewPoint,
                curveDraft: createCurveFromControlPoint(
                    state.constructionStart.position,
                    state.curveControlPoint,
                    previewPoint,
                ),
            });
            return;
        }
        set({ previewEnd: previewPoint });
    },
    commitConstruction: (point, snappedEndpoint) => {
        const state = get();
        if (state.constructionStart === undefined) {
            return;
        }
        const shouldSnapEnd =
            state.sourceGeometryKind === 'straight' ||
            state.curveControlPoint !== undefined;
        const commitEndpoint = shouldSnapEnd
            ? resolveConstructionEndpoint(state, point, snappedEndpoint)
            : { position: point };
        const commitPoint = commitEndpoint.position;
        if (
            state.sourceGeometryKind === 'cubic-bezier' &&
            state.curveControlPoint === undefined
        ) {
            set({
                previewEnd: commitPoint,
                curveControlPoint: commitPoint,
                curveDraft: createCurveFromControlPoint(
                    state.constructionStart.position,
                    commitPoint,
                    commitPoint,
                ),
            });
            return;
        }
        const constructionGeometry =
            state.sourceGeometryKind === 'cubic-bezier' &&
            state.curveControlPoint !== undefined
                ? (() => {
                      const curve = createCurveFromControlPoint(
                          state.constructionStart!.position,
                          state.curveControlPoint!,
                          commitPoint,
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
                curveControlPoint: undefined,
                curveDraft: undefined,
            },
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
            constructionStart: undefined,
            previewEnd: undefined,
            curveControlPoint: undefined,
            curveDraft: undefined,
            lastAttempt: undefined,
            lastRejectedCandidate: undefined,
        }),
    reset: () =>
        set({
            activeTool: 'road',
            sourceProfileId: 'local',
            sourceGeometryKind: 'straight',
            snapToRoadEndpoints: true,
            network: createEmptyRoadNetwork(),
            compiledGeometry: undefined,
            constructionStart: undefined,
            previewEnd: undefined,
            curveControlPoint: undefined,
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
): ConstructionEndpoint {
    if (!state.snapToRoadEndpoints) {
        return { position: point };
    }
    return snappedEndpoint ?? snapConstructionEndpoint(state.network, point);
}

function resolveConstructionPoint(
    state: RoadEditorState,
    point: WorldPoint,
    snappedEndpoint: ConstructionEndpoint | undefined,
    shouldSnap: boolean,
): WorldPoint {
    return shouldSnap
        ? resolveConstructionEndpoint(state, point, snappedEndpoint).position
        : point;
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
    set({
        network: regionNetwork.network,
        compiledGeometry: compilation.value,
        constructionStart: undefined,
        previewEnd: undefined,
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
            | 'selectedSegmentId'
            | 'curveControlPoint'
            | 'curveDraft'
        >
    >,
): void {
    set({
        network: candidate,
        compiledGeometry,
        ...cleanup,
        past: appendHistorySnapshot(state.past, state.network),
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
    const restoredNetwork = cloneRoadNetwork(target);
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
            : [...state.past, cloneRoadNetwork(state.network)].slice(
                  -ROAD_EDITOR_HISTORY_CAPACITY,
              );
    const nextFuture =
        command === 'undo'
            ? [cloneRoadNetwork(state.network), ...state.future]
            : state.future.slice(1);

    set({
        network: restoredNetwork,
        compiledGeometry: compilation.value,
        constructionStart: undefined,
        previewEnd: undefined,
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
    return {
        tool: state.activeTool,
        sourceProfileId: state.sourceProfileId,
        snapToRoadEndpoints: state.snapToRoadEndpoints,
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
        constructionStart: state.constructionStart,
        previewEnd: state.previewEnd,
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
    readonly constructionStart?: ConstructionEndpoint;
    readonly previewEnd?: WorldPoint;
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
    readonly acceptedNodeIds: readonly string[];
    readonly acceptedSegmentIds: readonly string[];
    readonly lastHistoryCommand?: RoadEditorHistoryCommand;
    readonly lastHistoryFailure?: RoadEditorHistoryFailure;
    readonly lastSuccessfulOperation?: RoadEditorOperation;
}
