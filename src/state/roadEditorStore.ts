import { create, type UseBoundStore, type StoreApi } from 'zustand';
import {
    DEFAULT_MAP_SETTINGS,
    type MapSettings,
} from '#/config/regions/regionConfig';
import {
    createPreviewDraft,
    getPreviewValidation,
    getMagnetDraftFields,
    isSameRoadConnection,
    isSameRoadSegmentHit,
    resolveConstructionPoint,
    type ConstructionPoint,
} from '#/state/roadEditorHelpers';
import {
    createRoadNetwork,
    findNearestRoadSegment,
    insertCurvedRoadSegment,
    insertRoadSegment,
    removeRoadSection,
    type RoadConnection,
    type RoadNetwork,
    type RoadSegmentHit,
    type RemoveRoadSectionResult,
    type InsertRoadSegmentResult,
} from '#/roads/network';
import {
    canAppendRoadPoint,
    getRoadProfileWithDirection,
    isOneWayRoadProfile,
    type RoadDraft,
    type RoadNodeId,
    type RoadPoint,
    type RoadProfile,
} from '#/roads/model';
import {
    createTrafficSignId,
    removeTrafficSign,
    setTrafficSign,
    type TrafficSignType,
} from '#/roads/trafficSigns';
import type { TrafficSignApproachSelection } from '#/traffic/signs/trafficSignPlacement';
/**
 * Names the road shapes: straight, or curved through a control point.
 */
export type RoadShape = 'straight' | 'curved';

/**
 * Selects the traffic-sign editor operation.
 */
export type TrafficSignEditMode = TrafficSignType | 'remove';

/**
 * Holds the road network, the road being drawn, and the tool settings of the
 * road editor.
 */
export interface RoadEditorState {
    readonly mapSettings: MapSettings;
    readonly network: RoadNetwork;
    readonly undoStack: readonly RoadNetwork[];
    readonly redoStack: readonly RoadNetwork[];
    readonly draft: RoadDraft | null;
    readonly isRoadToolActive: boolean;
    readonly isRoadRemovalToolActive: boolean;
    readonly trafficSignEditMode: TrafficSignEditMode | null;
    readonly hoveredTrafficSignApproach: TrafficSignApproachSelection | null;
    readonly isRoadMagnetEnabled: boolean;
    readonly isAngleSnapEnabled: boolean;
    readonly selectedRoadShape: RoadShape;
    readonly selectedRoadProfile: RoadProfile;
    readonly hoveredRoadConnection: RoadConnection | null;
    readonly hoveredRoadSegment: RoadSegmentHit | null;
    activateRoadTool: () => void;
    selectRoadRemovalTool: () => void;
    deactivateRoadTool: () => void;
    undo: () => void;
    redo: () => void;
    setRoadMagnetEnabled: (isEnabled: boolean) => void;
    setAngleSnapEnabled: (isEnabled: boolean) => void;
    selectRoadShape: (shape: RoadShape) => void;
    selectRoadTool: (profile: RoadProfile, shape: RoadShape) => void;
    toggleOneWayRoad: () => void;
    setHoveredRoadConnection: (connection: RoadConnection | null) => void;
    setHoveredRoadSegment: (segment: RoadSegmentHit | null) => void;
    removeRoadAtPoint: (pointerPoint: RoadPoint) => void;
    /**
     * Moves the road preview.
     * With shouldValidate set to false the previous validation result is kept,
     * so callers can rate-limit validation.
     */
    updateRoadPreview: (
        pointerPoint: RoadPoint,
        shouldValidate?: boolean,
    ) => void;
    placeRoadPoint: (
        pointerPoint: RoadPoint,
        nodeId?: RoadNodeId | null,
    ) => void;
    finishRoad: () => void;
    finishRoadWithoutPreviewSection: () => void;
    cancelRoad: () => void;
    selectTrafficSignMode: (mode: TrafficSignEditMode | null) => void;
    setHoveredTrafficSignApproach: (
        approach: TrafficSignApproachSelection | null,
    ) => void;
    placeTrafficSign: (approach: TrafficSignApproachSelection) => void;
    replaceNetwork: (network: RoadNetwork) => void;
}

/**
 * Provides the state and the actions of the road editor.
 */
export const useRoadEditorStore: UseBoundStore<StoreApi<RoadEditorState>> =
    create<RoadEditorState>()((set) => ({
        mapSettings: DEFAULT_MAP_SETTINGS,
        network: createRoadNetwork(),
        undoStack: [],
        redoStack: [],
        draft: null,
        isRoadToolActive: false,
        isRoadRemovalToolActive: false,
        trafficSignEditMode: null,
        hoveredTrafficSignApproach: null,
        isRoadMagnetEnabled: true,
        isAngleSnapEnabled: true,
        selectedRoadShape: 'straight',
        selectedRoadProfile: 'two-lane',
        hoveredRoadConnection: null,
        hoveredRoadSegment: null,
        activateRoadTool: () =>
            set({
                isRoadToolActive: true,
                isRoadRemovalToolActive: false,
                trafficSignEditMode: null,
                hoveredRoadSegment: null,
            }),
        selectRoadRemovalTool: () =>
            set({
                draft: null,
                isRoadToolActive: false,
                isRoadRemovalToolActive: true,
                trafficSignEditMode: null,
                hoveredRoadConnection: null,
                hoveredRoadSegment: null,
            }),
        deactivateRoadTool: () =>
            set({
                draft: null,
                isRoadToolActive: false,
                isRoadRemovalToolActive: false,
                trafficSignEditMode: null,
                hoveredRoadConnection: null,
                hoveredRoadSegment: null,
            }),
        undo: () =>
            set((state) => {
                const previousNetwork: RoadNetwork | undefined =
                    state.undoStack.at(-1);

                if (previousNetwork === undefined) {
                    return state;
                }

                return {
                    network: previousNetwork,
                    undoStack: state.undoStack.slice(0, -1),
                    redoStack: [...state.redoStack, state.network],
                    draft: null,
                    hoveredRoadConnection: null,
                    hoveredRoadSegment: null,
                };
            }),
        redo: () =>
            set((state) => {
                const nextNetwork: RoadNetwork | undefined =
                    state.redoStack.at(-1);

                if (nextNetwork === undefined) {
                    return state;
                }

                return {
                    network: nextNetwork,
                    undoStack: [...state.undoStack, state.network],
                    redoStack: state.redoStack.slice(0, -1),
                    draft: null,
                    hoveredRoadConnection: null,
                    hoveredRoadSegment: null,
                };
            }),
        setRoadMagnetEnabled: (isEnabled: boolean) =>
            set((state) => ({
                isRoadMagnetEnabled: isEnabled,
                draft:
                    !isEnabled &&
                    (state.draft?.magnetAngle !== undefined ||
                        state.draft?.magnetReferenceAngle !== undefined)
                        ? {
                              ...state.draft,
                              magnetAngle: undefined,
                              magnetPoint: undefined,
                              magnetProfile: undefined,
                              magnetReferenceAngle: undefined,
                              magnetSide: undefined,
                          }
                        : state.draft,
            })),
        setAngleSnapEnabled: (isEnabled: boolean) =>
            set({ isAngleSnapEnabled: isEnabled }),
        selectRoadShape: (shape: RoadShape) =>
            set((state) =>
                state.selectedRoadShape === shape
                    ? {
                          isRoadToolActive: true,
                          isRoadRemovalToolActive: false,
                          hoveredRoadSegment: null,
                      }
                    : {
                          selectedRoadShape: shape,
                          draft: null,
                          isRoadToolActive: true,
                          isRoadRemovalToolActive: false,
                          hoveredRoadConnection: null,
                          hoveredRoadSegment: null,
                          hoveredTrafficSignApproach: null,
                      },
            ),
        selectRoadTool: (profile: RoadProfile, shape: RoadShape) =>
            set((state) => {
                const selectedProfile: RoadProfile = profile;

                return selectedProfile === state.selectedRoadProfile &&
                    state.selectedRoadShape === shape
                    ? {
                          isRoadToolActive: true,
                          isRoadRemovalToolActive: false,
                          hoveredRoadSegment: null,
                      }
                    : {
                          selectedRoadProfile: selectedProfile,
                          selectedRoadShape: shape,
                          draft: null,
                          isRoadToolActive: true,
                          isRoadRemovalToolActive: false,
                          hoveredRoadConnection: null,
                          hoveredRoadSegment: null,
                          hoveredTrafficSignApproach: null,
                      };
            }),
        setHoveredRoadConnection: (connection: RoadConnection | null) =>
            set((state) =>
                isSameRoadConnection(state.hoveredRoadConnection, connection)
                    ? state
                    : {
                          hoveredRoadConnection: connection,
                          hoveredRoadSegment: null,
                      },
            ),
        setHoveredRoadSegment: (segment: RoadSegmentHit | null) =>
            set((state) =>
                isSameRoadSegmentHit(state.hoveredRoadSegment, segment)
                    ? state
                    : {
                          hoveredRoadSegment: segment,
                          hoveredRoadConnection: null,
                      },
            ),
        selectTrafficSignMode: (mode: TrafficSignEditMode | null) =>
            set({
                trafficSignEditMode: mode,
                draft: null,
                isRoadToolActive: false,
                isRoadRemovalToolActive: false,
                hoveredRoadConnection: null,
                hoveredRoadSegment: null,
                hoveredTrafficSignApproach: null,
            }),
        setHoveredTrafficSignApproach: (
            approach: TrafficSignApproachSelection | null,
        ) =>
            set((state) =>
                state.hoveredTrafficSignApproach?.nodeId === approach?.nodeId &&
                state.hoveredTrafficSignApproach?.segmentId ===
                    approach?.segmentId
                    ? state
                    : { hoveredTrafficSignApproach: approach },
            ),
        placeTrafficSign: (approach: TrafficSignApproachSelection) =>
            set((state) => {
                if (state.trafficSignEditMode === null) {
                    return state;
                }

                const existingSign = state.network.trafficSigns?.find(
                    (sign) =>
                        sign.nodeId === approach.nodeId &&
                        sign.segmentId === approach.segmentId,
                );

                if (state.trafficSignEditMode === 'remove') {
                    if (existingSign === undefined) {
                        return state;
                    }

                    return {
                        network: removeTrafficSign(state.network, approach),
                        undoStack: [...state.undoStack, state.network],
                        redoStack: [],
                    };
                }

                const result = setTrafficSign(state.network, {
                    headingRadians: approach.headingRadians,
                    id: createTrafficSignId(approach),
                    nodeId: approach.nodeId,
                    position: approach.position,
                    segmentId: approach.segmentId,
                    type: state.trafficSignEditMode,
                });

                if (!result.success) {
                    return state;
                }

                if (
                    existingSign?.type === result.sign.type &&
                    existingSign.position.x === result.sign.position.x &&
                    existingSign.position.z === result.sign.position.z
                ) {
                    return state;
                }

                return {
                    network: result.network,
                    undoStack: [...state.undoStack, state.network],
                    redoStack: [],
                };
            }),
        removeRoadAtPoint: (pointerPoint: RoadPoint) =>
            set((state) => {
                const hit: RoadSegmentHit | null = findNearestRoadSegment(
                    state.network,
                    pointerPoint,
                );

                if (hit === null) {
                    return state;
                }

                const result: RemoveRoadSectionResult = removeRoadSection(
                    state.network,
                    hit.segmentId,
                    hit.point,
                );

                return result.success
                    ? {
                          network: result.network,
                          undoStack: [...state.undoStack, state.network],
                          redoStack: [],
                          hoveredRoadSegment: null,
                      }
                    : state;
            }),
        toggleOneWayRoad: () =>
            set((state) =>
                state.selectedRoadProfile === 'one-way-one-lane'
                    ? state
                    : {
                          selectedRoadProfile: getRoadProfileWithDirection(
                              state.selectedRoadProfile,
                              !isOneWayRoadProfile(state.selectedRoadProfile),
                          ),
                          draft: null,
                          isRoadToolActive: true,
                          isRoadRemovalToolActive: false,
                          hoveredRoadConnection: null,
                          hoveredRoadSegment: null,
                      },
            ),
        updateRoadPreview: (pointerPoint: RoadPoint, shouldValidate = true) =>
            set((state) => {
                if (state.draft === null) {
                    return state;
                }

                const preview: ConstructionPoint = resolveConstructionPoint(
                    state,
                    pointerPoint,
                );
                const previewValidation: ReturnType<
                    typeof getPreviewValidation
                > = shouldValidate
                    ? getPreviewValidation(state, preview)
                    : (state.draft.previewValidation ?? null);

                return {
                    draft: createPreviewDraft(
                        state.draft,
                        preview,
                        previewValidation,
                    ),
                };
            }),
        placeRoadPoint: (
            pointerPoint: RoadPoint,
            nodeId: RoadNodeId | null = null,
        ) =>
            set((state) => {
                const preview: ConstructionPoint = resolveConstructionPoint(
                    state,
                    pointerPoint,
                );
                const connectionNodeId: RoadNodeId | null =
                    preview.nodeId ?? nodeId;
                if (state.draft === null) {
                    return {
                        draft: {
                            points: [preview.point],
                            profile: state.selectedRoadProfile,
                            startNodeId: connectionNodeId,
                            previewPoint: null,
                        },
                        hoveredRoadConnection: null,
                        hoveredRoadSegment: null,
                    };
                }

                const previousPoint: RoadPoint = state.draft.points.at(-1)!;
                const previewValidation: ReturnType<
                    typeof getPreviewValidation
                > = getPreviewValidation(state, preview, connectionNodeId);

                if (previewValidation !== null && !previewValidation.isValid) {
                    return {
                        draft: createPreviewDraft(
                            state.draft,
                            preview,
                            previewValidation,
                        ),
                    };
                }

                if (!canAppendRoadPoint(previousPoint, preview.point)) {
                    return state;
                }

                if (state.selectedRoadShape === 'straight') {
                    const result: InsertRoadSegmentResult = insertRoadSegment(
                        state.network,
                        state.draft.startNodeId,
                        previousPoint,
                        connectionNodeId,
                        preview.point,
                        state.draft.profile,
                    );

                    if (!result.success) {
                        return {
                            draft: createPreviewDraft(state.draft, preview, {
                                isValid: false,
                                reason: result.error,
                            }),
                        };
                    }

                    return {
                        network: result.network,
                        undoStack: [...state.undoStack, state.network],
                        redoStack: [],
                        draft: null,
                        isRoadToolActive: true,
                        hoveredRoadConnection: null,
                        hoveredRoadSegment: null,
                    };
                }

                if (state.draft.points.length === 1) {
                    return {
                        draft: {
                            ...state.draft,
                            points: [...state.draft.points, preview.point],
                            previewPoint: null,
                            previewValidation: undefined,
                            ...getMagnetDraftFields(preview),
                        },
                    };
                }

                const result: InsertRoadSegmentResult = insertCurvedRoadSegment(
                    state.network,
                    state.draft.startNodeId,
                    state.draft.points[0],
                    state.draft.points[1],
                    connectionNodeId,
                    preview.point,
                    state.draft.profile,
                );

                if (!result.success) {
                    return {
                        draft: createPreviewDraft(state.draft, preview, {
                            isValid: false,
                            reason: result.error,
                        }),
                    };
                }

                return {
                    network: result.network,
                    undoStack: [...state.undoStack, state.network],
                    redoStack: [],
                    draft: null,
                    isRoadToolActive: true,
                    hoveredRoadConnection: null,
                    hoveredRoadSegment: null,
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
                        return {
                            draft: null,
                            hoveredRoadConnection: null,
                            hoveredRoadSegment: null,
                        };
                    }

                    return {
                        isRoadToolActive: false,
                        hoveredRoadConnection: null,
                        hoveredRoadSegment: null,
                    };
                }

                if (state.draft === null) {
                    return {
                        draft: null,
                        isRoadToolActive: false,
                        hoveredRoadConnection: null,
                        hoveredRoadSegment: null,
                    };
                }

                return {
                    draft: null,
                    isRoadToolActive: true,
                    hoveredRoadConnection: null,
                    hoveredRoadSegment: null,
                };
            }),
        cancelRoad: () =>
            set({
                draft: null,
                hoveredRoadConnection: null,
                hoveredRoadSegment: null,
            }),
        replaceNetwork: (network: RoadNetwork) =>
            set((state) => ({
                network,
                undoStack: [...state.undoStack, state.network],
                redoStack: [],
                draft: null,
                isRoadToolActive: false,
                isRoadRemovalToolActive: false,
                trafficSignEditMode: null,
                hoveredTrafficSignApproach: null,
                hoveredRoadConnection: null,
                hoveredRoadSegment: null,
            })),
    }));
