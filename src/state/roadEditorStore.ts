import { create } from 'zustand';
import {
    createRoadNetwork,
    findNearestRoadConnection,
    insertCurvedRoadSegment,
    insertRoadSegment,
    type RoadConnection,
    type RoadNetwork,
} from '#/roads/network';
import {
    canAppendRoadPoint,
    resolveRoadPreview,
    type RoadDraft,
    type RoadNodeId,
    type RoadPoint,
    type RoadProfile,
} from '#/roads/model';

export type RoadShape = 'straight' | 'curved';

interface RoadEditorState {
    readonly network: RoadNetwork;
    readonly draft: RoadDraft | null;
    readonly isRoadToolActive: boolean;
    readonly isAngleSnapEnabled: boolean;
    readonly selectedRoadShape: RoadShape;
    readonly selectedRoadProfile: RoadProfile;
    readonly hoveredRoadConnection: RoadConnection | null;
    activateRoadTool: () => void;
    deactivateRoadTool: () => void;
    setAngleSnapEnabled: (isEnabled: boolean) => void;
    selectRoadShape: (shape: RoadShape) => void;
    selectRoadTool: (profile: RoadProfile, shape: RoadShape) => void;
    setHoveredRoadConnection: (connection: RoadConnection | null) => void;
    updateRoadPreview: (pointerPoint: RoadPoint) => void;
    placeRoadPoint: (
        pointerPoint: RoadPoint,
        nodeId?: RoadNodeId | null,
    ) => void;
    finishRoad: () => void;
    finishRoadWithoutPreviewSection: () => void;
    cancelRoad: () => void;
}

export const useRoadEditorStore = create<RoadEditorState>()((set) => ({
    network: createRoadNetwork(),
    draft: null,
    isRoadToolActive: false,
    isAngleSnapEnabled: true,
    selectedRoadShape: 'straight',
    selectedRoadProfile: 'two-lane',
    hoveredRoadConnection: null,
    activateRoadTool: () => set({ isRoadToolActive: true }),
    deactivateRoadTool: () =>
        set({
            draft: null,
            isRoadToolActive: false,
            hoveredRoadConnection: null,
        }),
    setAngleSnapEnabled: (isEnabled: boolean) =>
        set({ isAngleSnapEnabled: isEnabled }),
    selectRoadShape: (shape: RoadShape) =>
        set((state) =>
            state.selectedRoadShape === shape
                ? { isRoadToolActive: true }
                : {
                      selectedRoadShape: shape,
                      draft: null,
                      isRoadToolActive: true,
                      hoveredRoadConnection: null,
                  },
        ),
    selectRoadTool: (profile: RoadProfile, shape: RoadShape) =>
        set((state) =>
            state.selectedRoadProfile === profile &&
            state.selectedRoadShape === shape
                ? { isRoadToolActive: true }
                : {
                      selectedRoadProfile: profile,
                      selectedRoadShape: shape,
                      draft: null,
                      isRoadToolActive: true,
                      hoveredRoadConnection: null,
                  },
        ),
    setHoveredRoadConnection: (connection: RoadConnection | null) =>
        set((state) =>
            areRoadConnectionsEqual(state.hoveredRoadConnection, connection)
                ? state
                : { hoveredRoadConnection: connection },
        ),
    updateRoadPreview: (pointerPoint: RoadPoint) =>
        set((state) => {
            if (state.draft === null) {
                return state;
            }

            const preview = resolveConstructionPoint(state, pointerPoint);

            return {
                draft: {
                    ...state.draft,
                    previewPoint: preview.point,
                    isPreviewAngleSnapped: preview.isAngleSnapped,
                },
            };
        }),
    placeRoadPoint: (
        pointerPoint: RoadPoint,
        nodeId: RoadNodeId | null = null,
    ) =>
        set((state) => {
            const preview = resolveConstructionPoint(state, pointerPoint);
            const connectionNodeId: RoadNodeId | null =
                preview.nodeId ?? nodeId;
            if (state.draft === null) {
                return {
                    draft: {
                        points: [preview.point],
                        profile: state.selectedRoadProfile,
                        startNodeId: connectionNodeId,
                        previewPoint: null,
                        isPreviewAngleSnapped: false,
                    },
                    hoveredRoadConnection: null,
                };
            }

            const previousPoint: RoadPoint = state.draft.points.at(-1)!;

            if (!canAppendRoadPoint(previousPoint, preview.point)) {
                return state;
            }

            if (state.selectedRoadShape === 'straight') {
                const result = insertRoadSegment(
                    state.network,
                    state.draft.startNodeId,
                    previousPoint,
                    connectionNodeId,
                    preview.point,
                    state.draft.profile,
                );

                if (!result.success) {
                    return state;
                }

                return {
                    network: result.network,
                    draft: null,
                    isRoadToolActive: true,
                    hoveredRoadConnection: null,
                };
            }

            if (state.draft.points.length === 1) {
                return {
                    draft: {
                        ...state.draft,
                        points: [...state.draft.points, preview.point],
                        previewPoint: null,
                        isPreviewAngleSnapped: false,
                    },
                };
            }

            const result = insertCurvedRoadSegment(
                state.network,
                state.draft.startNodeId,
                state.draft.points[0],
                state.draft.points[1],
                connectionNodeId,
                preview.point,
                state.draft.profile,
            );

            if (!result.success) {
                return state;
            }

            return {
                network: result.network,
                draft: null,
                isRoadToolActive: true,
                hoveredRoadConnection: null,
            };
        }),
    finishRoad: () =>
        set((state) => {
            if (
                state.selectedRoadShape === 'straight' ||
                state.draft === null ||
                state.draft.points.length < 3
            ) {
                return state;
            }

            return {
                draft: null,
            };
        }),
    finishRoadWithoutPreviewSection: () =>
        set((state) => {
            if (state.selectedRoadShape === 'straight') {
                if (state.draft !== null) {
                    return { draft: null, hoveredRoadConnection: null };
                }

                return {
                    isRoadToolActive: false,
                    hoveredRoadConnection: null,
                };
            }

            if (state.draft === null) {
                return {
                    draft: null,
                    isRoadToolActive: false,
                    hoveredRoadConnection: null,
                };
            }

            return {
                draft: null,
                isRoadToolActive: true,
                hoveredRoadConnection: null,
            };
        }),
    cancelRoad: () => set({ draft: null, hoveredRoadConnection: null }),
}));

/** Resolves connection snapping before angle snapping for preview and commit. */
function resolveConstructionPoint(
    state: RoadEditorState,
    pointerPoint: RoadPoint,
): {
    readonly point: RoadPoint;
    readonly nodeId: RoadNodeId | null;
    readonly isAngleSnapped: boolean;
} {
    const isControlPoint: boolean =
        state.selectedRoadShape === 'curved' &&
        state.draft?.points.length === 1;
    const connection: RoadConnection | null = isControlPoint
        ? null
        : findNearestRoadConnection(state.network, pointerPoint);
    if (connection !== null) {
        return { ...connection, isAngleSnapped: false };
    }
    const preview = resolveRoadPreview(
        state.draft?.points ?? [],
        pointerPoint,
        state.isAngleSnapEnabled,
    );
    return { ...preview, nodeId: null };
}

function areRoadConnectionsEqual(
    firstConnection: RoadConnection | null,
    secondConnection: RoadConnection | null,
): boolean {
    if (firstConnection === null || secondConnection === null) {
        return firstConnection === secondConnection;
    }

    return (
        firstConnection.nodeId === secondConnection.nodeId &&
        firstConnection.point.x === secondConnection.point.x &&
        firstConnection.point.z === secondConnection.point.z
    );
}
