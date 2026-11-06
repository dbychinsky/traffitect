import { create } from 'zustand';
import {
    addRoadSegment,
    createRoadNetwork,
    type RoadNetwork,
} from '#/roads/network';
import { isStableVariableRoadNetworkGeometryValid } from '#/experiments/road-geometry/networkGeometry';
import {
    canAppendRoadPoint,
    resolveRoadPreview,
    type Road,
    type RoadDraft,
    type RoadNodeId,
    type RoadPoint,
} from '#/roads/model';

export type RoadShape = 'straight' | 'curved';
export type RoadDirection = 'one-way' | 'two-way';

interface RoadEditorState {
    readonly network: RoadNetwork;
    readonly roads: readonly Road[];
    readonly draft: RoadDraft | null;
    readonly isRoadToolActive: boolean;
    readonly isAngleSnapEnabled: boolean;
    readonly selectedRoadShape: RoadShape;
    readonly selectedRoadDirection: RoadDirection;
    readonly hoveredRoadNodeId: RoadNodeId | null;
    activateRoadTool: () => void;
    deactivateRoadTool: () => void;
    setAngleSnapEnabled: (isEnabled: boolean) => void;
    selectRoadShape: (shape: RoadShape) => void;
    selectRoadDirection: (direction: RoadDirection) => void;
    setHoveredRoadNodeId: (nodeId: RoadNodeId | null) => void;
    updateRoadPreview: (
        pointerPoint: RoadPoint,
        nodeId?: RoadNodeId | null,
    ) => void;
    placeRoadPoint: (
        pointerPoint: RoadPoint,
        nodeId?: RoadNodeId | null,
        shouldValidateVariableCorners?: boolean,
    ) => void;
    finishRoad: () => void;
    finishRoadWithoutPreviewSection: () => void;
    cancelRoad: () => void;
}

export const useRoadEditorStore = create<RoadEditorState>()((set) => ({
    network: createRoadNetwork(),
    roads: [],
    draft: null,
    isRoadToolActive: false,
    isAngleSnapEnabled: true,
    selectedRoadShape: 'straight',
    selectedRoadDirection: 'two-way',
    hoveredRoadNodeId: null,
    activateRoadTool: () => set({ isRoadToolActive: true }),
    deactivateRoadTool: () =>
        set({
            draft: null,
            isRoadToolActive: false,
            hoveredRoadNodeId: null,
        }),
    setAngleSnapEnabled: (isEnabled: boolean) =>
        set({ isAngleSnapEnabled: isEnabled }),
    selectRoadShape: (shape: RoadShape) =>
        set({ selectedRoadShape: shape, isRoadToolActive: true }),
    selectRoadDirection: (direction: RoadDirection) =>
        set({ selectedRoadDirection: direction, isRoadToolActive: true }),
    setHoveredRoadNodeId: (nodeId: RoadNodeId | null) =>
        set((state) =>
            state.hoveredRoadNodeId === nodeId
                ? state
                : { hoveredRoadNodeId: nodeId },
        ),
    updateRoadPreview: (
        pointerPoint: RoadPoint,
        nodeId: RoadNodeId | null = null,
    ) =>
        set((state) => {
            if (state.draft === null) {
                return state;
            }

            const preview = resolveRoadPreview(
                state.draft.points,
                pointerPoint,
                state.isAngleSnapEnabled,
            );

            return {
                draft: {
                    ...state.draft,
                    previewNodeId: nodeId,
                    previewPoint: preview.point,
                    isPreviewAngleSnapped: preview.isAngleSnapped,
                },
            };
        }),
    placeRoadPoint: (
        pointerPoint: RoadPoint,
        nodeId: RoadNodeId | null = null,
        shouldValidateVariableCorners: boolean = false,
    ) =>
        set((state) => {
            if (state.draft === null) {
                return {
                    draft: {
                        points: [pointerPoint],
                        startNodeId: nodeId,
                        previewNodeId: null,
                        previewPoint: null,
                        isPreviewAngleSnapped: false,
                    },
                    hoveredRoadNodeId: null,
                };
            }

            const preview = resolveRoadPreview(
                state.draft.points,
                pointerPoint,
                state.isAngleSnapEnabled,
            );
            const previousPoint: RoadPoint = state.draft.points.at(-1)!;

            if (!canAppendRoadPoint(previousPoint, preview.point)) {
                return state;
            }

            if (state.selectedRoadShape === 'straight') {
                const result = addRoadSegment(
                    state.network,
                    state.draft.startNodeId,
                    state.draft.points[0],
                    nodeId,
                    preview.point,
                );

                if (!result.success) {
                    return state;
                }

                if (
                    shouldValidateVariableCorners &&
                    !isStableVariableRoadNetworkGeometryValid(result.network)
                ) {
                    return state;
                }

                return {
                    network: result.network,
                    draft: null,
                    isRoadToolActive: true,
                    hoveredRoadNodeId: null,
                };
            }

            return {
                draft: {
                    ...state.draft,
                    points: [...state.draft.points, preview.point],
                    previewNodeId: null,
                    previewPoint: null,
                    isPreviewAngleSnapped: false,
                },
            };
        }),
    finishRoad: () =>
        set((state) => {
            if (
                state.selectedRoadShape === 'straight' ||
                state.draft === null ||
                state.draft.points.length < 2
            ) {
                return state;
            }

            const roadNumber: number = state.roads.length + 1;
            const completedRoad: Road = {
                id: `road-${roadNumber}`,
                points: state.draft.points,
            };

            return {
                roads: [...state.roads, completedRoad],
                draft: null,
            };
        }),
    finishRoadWithoutPreviewSection: () =>
        set((state) => {
            if (state.selectedRoadShape === 'straight') {
                if (state.draft !== null) {
                    return { draft: null, hoveredRoadNodeId: null };
                }

                return {
                    isRoadToolActive: false,
                    hoveredRoadNodeId: null,
                };
            }

            if (state.draft === null || state.draft.points.length < 2) {
                return {
                    draft: null,
                    isRoadToolActive: false,
                    hoveredRoadNodeId: null,
                };
            }

            const roadNumber: number = state.roads.length + 1;
            const completedRoad: Road = {
                id: `road-${roadNumber}`,
                points: state.draft.points,
            };

            return {
                roads: [...state.roads, completedRoad],
                draft: null,
                isRoadToolActive: false,
                hoveredRoadNodeId: null,
            };
        }),
    cancelRoad: () => set({ draft: null, hoveredRoadNodeId: null }),
}));
