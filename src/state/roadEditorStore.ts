import { create } from 'zustand';
import {
    canAppendRoadPoint,
    resolveRoadPreview,
    type Road,
    type RoadDraft,
    type RoadPoint,
} from '#/roads/model';

export type RoadShape = 'straight' | 'curved';
export type RoadDirection = 'one-way' | 'two-way';

interface RoadEditorState {
    readonly roads: readonly Road[];
    readonly draft: RoadDraft | null;
    readonly isRoadToolActive: boolean;
    readonly isAngleSnapEnabled: boolean;
    readonly selectedRoadShape: RoadShape;
    readonly selectedRoadDirection: RoadDirection;
    activateRoadTool: () => void;
    deactivateRoadTool: () => void;
    setAngleSnapEnabled: (isEnabled: boolean) => void;
    selectRoadShape: (shape: RoadShape) => void;
    selectRoadDirection: (direction: RoadDirection) => void;
    updateRoadPreview: (pointerPoint: RoadPoint) => void;
    placeRoadPoint: (pointerPoint: RoadPoint) => void;
    finishRoad: () => void;
    finishRoadWithoutPreviewSection: () => void;
    cancelRoad: () => void;
}

export const useRoadEditorStore = create<RoadEditorState>()((set) => ({
    roads: [],
    draft: null,
    isRoadToolActive: false,
    isAngleSnapEnabled: true,
    selectedRoadShape: 'straight',
    selectedRoadDirection: 'two-way',
    activateRoadTool: () => set({ isRoadToolActive: true }),
    deactivateRoadTool: () =>
        set({ draft: null, isRoadToolActive: false }),
    setAngleSnapEnabled: (isEnabled: boolean) =>
        set({ isAngleSnapEnabled: isEnabled }),
    selectRoadShape: (shape: RoadShape) =>
        set({ selectedRoadShape: shape, isRoadToolActive: true }),
    selectRoadDirection: (direction: RoadDirection) =>
        set({ selectedRoadDirection: direction, isRoadToolActive: true }),
    updateRoadPreview: (pointerPoint: RoadPoint) =>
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
                    previewPoint: preview.point,
                    isPreviewAngleSnapped: preview.isAngleSnapped,
                },
            };
        }),
    placeRoadPoint: (pointerPoint: RoadPoint) =>
        set((state) => {
            if (state.draft === null) {
                return {
                    draft: {
                        points: [pointerPoint],
                        previewPoint: null,
                        isPreviewAngleSnapped: false,
                    },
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

            return {
                draft: {
                    points: [...state.draft.points, preview.point],
                    previewPoint: null,
                    isPreviewAngleSnapped: false,
                },
            };
        }),
    finishRoad: () =>
        set((state) => {
            if (state.draft === null || state.draft.points.length < 2) {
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
            if (state.draft === null || state.draft.points.length < 2) {
                return { draft: null, isRoadToolActive: false };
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
            };
        }),
    cancelRoad: () => set({ draft: null }),
}));
