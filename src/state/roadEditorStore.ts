import { create } from 'zustand';
import {
    snapConstructionEndpoint,
    transactRoadConstruction,
    type ConstructionEndpoint,
} from '#/editor/roadEditorTransaction';
import { areaTwice, SNAP_GRID } from '#/geometry/clipper2Adapter';
import type {
    CompiledRoadGeometry,
    GeometryDiagnostic,
    RoadNetwork,
    WorldPoint,
} from '#/geometry/roadGeometryTypes';

export type RoadEditorTool = 'select' | 'road';

export interface RoadEditorAttempt {
    readonly status: 'valid' | 'rejected';
    readonly candidate: RoadNetwork;
    readonly diagnostics: readonly GeometryDiagnostic[];
}

export interface RoadEditorState {
    readonly activeTool: RoadEditorTool;
    readonly sourceProfileId: string;
    readonly network: RoadNetwork;
    readonly compiledGeometry?: CompiledRoadGeometry;
    readonly constructionStart?: ConstructionEndpoint;
    readonly previewEnd?: WorldPoint;
    readonly lastAttempt?: RoadEditorAttempt;
    readonly lastRejectedCandidate?: RoadNetwork;
    readonly selectTool: (tool: RoadEditorTool) => void;
    readonly beginConstruction: (point: WorldPoint) => void;
    readonly updatePreview: (point: WorldPoint) => void;
    readonly commitConstruction: (point: WorldPoint) => void;
    readonly cancelConstruction: () => void;
    readonly reset: () => void;
}

/** The initial empty road network used by the interactive editor. */
export function createEmptyRoadNetwork(): RoadNetwork {
    return {
        nodes: {},
        segments: {},
        profiles: { local: { id: 'local', width: 2 } },
        identity: { networkId: 'editor-network' },
    };
}

export const useRoadEditorStore = create<RoadEditorState>()((set, get) => ({
    activeTool: 'select',
    sourceProfileId: 'local',
    network: createEmptyRoadNetwork(),
    selectTool: (activeTool) => set({ activeTool }),
    beginConstruction: (point) => {
        const state = get();
        if (state.activeTool !== 'road') {
            return;
        }
        set({
            constructionStart: snapConstructionEndpoint(state.network, point),
            previewEnd: point,
            lastAttempt: undefined,
            lastRejectedCandidate: undefined,
        });
    },
    updatePreview: (point) => {
        if (get().constructionStart === undefined) {
            return;
        }
        set({ previewEnd: point });
    },
    commitConstruction: (point) => {
        const state = get();
        if (state.constructionStart === undefined) {
            return;
        }
        const result = transactRoadConstruction(
            state.network,
            state.constructionStart,
            point,
            state.sourceProfileId,
        );
        if (result.status === 'rejected') {
            set({
                lastAttempt: {
                    status: 'rejected',
                    candidate: result.candidate,
                    diagnostics: result.diagnostics,
                },
                lastRejectedCandidate: result.candidate,
                previewEnd: point,
            });
            return;
        }
        set({
            network: result.candidate,
            compiledGeometry: result.compilation.value,
            constructionStart: undefined,
            previewEnd: undefined,
            lastAttempt: {
                status: 'valid',
                candidate: result.candidate,
                diagnostics: result.compilation.diagnostics,
            },
            lastRejectedCandidate: undefined,
        });
    },
    cancelConstruction: () =>
        set({
            constructionStart: undefined,
            previewEnd: undefined,
            lastAttempt: undefined,
            lastRejectedCandidate: undefined,
        }),
    reset: () =>
        set({
            activeTool: 'select',
            sourceProfileId: 'local',
            network: createEmptyRoadNetwork(),
            compiledGeometry: undefined,
            constructionStart: undefined,
            previewEnd: undefined,
            lastAttempt: undefined,
            lastRejectedCandidate: undefined,
        }),
}));

export function getRoadEditorSnapshot(): RoadEditorTestSnapshot {
    const state = useRoadEditorStore.getState();
    return {
        tool: state.activeTool,
        sourceProfileId: state.sourceProfileId,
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
        lastAttempt: state.lastAttempt,
        lastRejectedCandidate: state.lastRejectedCandidate,
    };
}

export interface RoadEditorTestSnapshot {
    readonly tool: RoadEditorTool;
    readonly sourceProfileId: string;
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
    readonly lastAttempt?: RoadEditorAttempt;
    readonly lastRejectedCandidate?: RoadNetwork;
}
