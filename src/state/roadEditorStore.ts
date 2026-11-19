import { create } from 'zustand';
import {
    createRoadNetwork,
    findNearestRoadConnection,
    findRoadDirectionAtHit,
    findNearestRoadSegment,
    insertCurvedRoadSegment,
    insertRoadSegment,
    removeRoadSection,
    ROAD_DIRECTION_SNAP_DISTANCE,
    type RoadConnection,
    type RoadNetwork,
    type RoadSegmentHit,
} from '#/roads/network';
import {
    canAppendRoadPoint,
    getRoadProfileWithDirection,
    isOneWayRoadProfile,
    ROAD_MAGNET_RELEASE_THRESHOLD_RADIANS,
    ROAD_SNAP_THRESHOLD_RADIANS,
    resolveRoadPreview,
    type RoadDraft,
    type RoadMagnetSide,
    type RoadNodeId,
    type RoadPoint,
    type RoadProfile,
} from '#/roads/model';
import {
    createMemoizedRoadConstructionValidator,
    validateRoadConstruction,
    type RoadConstructionCandidate,
} from './roadConstructionValidation';

export type RoadShape = 'straight' | 'curved';

/** Skips repeated preview validation while the snapped candidate is unchanged. */
const validatePreviewConstruction: typeof validateRoadConstruction =
    createMemoizedRoadConstructionValidator();

interface RoadEditorState {
    readonly network: RoadNetwork;
    readonly undoStack: readonly RoadNetwork[];
    readonly redoStack: readonly RoadNetwork[];
    readonly draft: RoadDraft | null;
    readonly isRoadToolActive: boolean;
    readonly isRoadRemovalToolActive: boolean;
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
     * Moves the road preview. With shouldValidate set to false the previous
     * validation result is kept, so callers can rate-limit validation.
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
}

export const useRoadEditorStore = create<RoadEditorState>()((set) => ({
    network: createRoadNetwork(),
    undoStack: [],
    redoStack: [],
    draft: null,
    isRoadToolActive: false,
    isRoadRemovalToolActive: false,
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
            hoveredRoadSegment: null,
        }),
    selectRoadRemovalTool: () =>
        set({
            draft: null,
            isRoadToolActive: false,
            isRoadRemovalToolActive: true,
            hoveredRoadConnection: null,
            hoveredRoadSegment: null,
        }),
    deactivateRoadTool: () =>
        set({
            draft: null,
            isRoadToolActive: false,
            isRoadRemovalToolActive: false,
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
            const nextNetwork: RoadNetwork | undefined = state.redoStack.at(-1);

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
                  };
        }),
    setHoveredRoadConnection: (connection: RoadConnection | null) =>
        set((state) =>
            areRoadConnectionsEqual(state.hoveredRoadConnection, connection)
                ? state
                : {
                      hoveredRoadConnection: connection,
                      hoveredRoadSegment: null,
                  },
        ),
    setHoveredRoadSegment: (segment: RoadSegmentHit | null) =>
        set((state) =>
            areRoadSegmentHitsEqual(state.hoveredRoadSegment, segment)
                ? state
                : {
                      hoveredRoadSegment: segment,
                      hoveredRoadConnection: null,
                  },
        ),
    removeRoadAtPoint: (pointerPoint: RoadPoint) =>
        set((state) => {
            const hit: RoadSegmentHit | null = findNearestRoadSegment(
                state.network,
                pointerPoint,
            );

            if (hit === null) {
                return state;
            }

            const result = removeRoadSection(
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

            const preview = resolveConstructionPoint(state, pointerPoint);
            const previewValidation: ReturnType<typeof getPreviewValidation> =
                shouldValidate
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
                    },
                    hoveredRoadConnection: null,
                    hoveredRoadSegment: null,
                };
            }

            const previousPoint: RoadPoint = state.draft.points.at(-1)!;
            const previewValidation: ReturnType<typeof getPreviewValidation> =
                getPreviewValidation(state, preview, connectionNodeId);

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
                const result = insertRoadSegment(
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
}));

/** Resolves connection snapping before angle snapping for preview and commit. */
function resolveConstructionPoint(
    state: RoadEditorState,
    pointerPoint: RoadPoint,
): {
    readonly point: RoadPoint;
    readonly nodeId: RoadNodeId | null;
    readonly magnetAngle: number | null;
    readonly magnetPoint: RoadPoint | null;
    readonly magnetProfile: RoadProfile | null;
    readonly magnetReferenceAngle: number | null;
    readonly magnetSide: RoadMagnetSide | null;
} {
    const isControlPoint: boolean =
        state.selectedRoadShape === 'curved' &&
        state.draft?.points.length === 1;
    const isCurvedFinalPoint: boolean =
        state.selectedRoadShape === 'curved' &&
        (state.draft?.points.length ?? 0) >= 2;
    const isMagnetControlPhase: boolean =
        state.selectedRoadShape === 'straight' || isControlPoint;
    const storedMagnetAngle: number | undefined = state.isRoadMagnetEnabled
        ? state.draft?.magnetAngle
        : undefined;
    const lockedMagnetAngle: number | undefined = isMagnetControlPhase
        ? storedMagnetAngle
        : undefined;
    const magnetReferenceAngle: number | undefined = state.isRoadMagnetEnabled
        ? (state.draft?.magnetReferenceAngle ?? storedMagnetAngle)
        : undefined;
    const isMagnetReleased: boolean =
        isMagnetControlPhase &&
        lockedMagnetAngle !== undefined &&
        isPointerOutsideMagnetReleaseAngle(state, pointerPoint);
    const activeLockedMagnetAngle: number | undefined = isMagnetReleased
        ? undefined
        : lockedMagnetAngle;
    const curvedRoadReference: RoadReference | null = findCurvedRoadReference(
        state,
        pointerPoint,
    );
    const activeMagnetReferenceAngle: number | undefined =
        magnetReferenceAngle ?? curvedRoadReference?.angle;
    const controlPointMagnetAngle: number | undefined = activeLockedMagnetAngle;
    const connection: RoadConnection | null = isControlPoint
        ? null
        : findNearestRoadConnection(state.network, pointerPoint);

    if (isControlPoint) {
        const preview = resolveRoadPreview(
            state.draft?.points ?? [],
            pointerPoint,
            state.isAngleSnapEnabled,
            activeMagnetReferenceAngle === undefined
                ? []
                : [activeMagnetReferenceAngle],
            controlPointMagnetAngle,
        );
        const isMagnetSnapped: boolean =
            activeMagnetReferenceAngle !== undefined &&
            preview.snappedAngle !== undefined &&
            areParallelAngles(preview.snappedAngle, activeMagnetReferenceAngle);

        return {
            ...preview,
            nodeId: null,
            magnetAngle:
                controlPointMagnetAngle ??
                (isMagnetSnapped ? (preview.snappedAngle ?? null) : null),
            magnetPoint:
                state.draft?.magnetPoint ?? curvedRoadReference?.point ?? null,
            magnetProfile:
                state.draft?.magnetProfile ??
                curvedRoadReference?.profile ??
                null,
            magnetReferenceAngle:
                activeMagnetReferenceAngle ??
                (isMagnetSnapped ? (preview.snappedAngle ?? null) : null),
            magnetSide:
                curvedRoadReference?.side ?? state.draft?.magnetSide ?? null,
        };
    }

    if (connection !== null) {
        return {
            ...connection,
            magnetAngle: isCurvedFinalPoint
                ? null
                : (activeLockedMagnetAngle ?? null),
            magnetPoint: isCurvedFinalPoint
                ? null
                : (state.draft?.magnetPoint ?? null),
            magnetProfile: isCurvedFinalPoint
                ? null
                : (state.draft?.magnetProfile ?? null),
            magnetReferenceAngle: activeMagnetReferenceAngle ?? null,
            magnetSide: isCurvedFinalPoint
                ? null
                : (state.draft?.magnetSide ?? null),
        };
    }

    const nearestMagnetSegment: RoadSegmentHit | null =
        isRoadMagnetEligible(state) &&
        state.isRoadMagnetEnabled &&
        activeLockedMagnetAngle === undefined
            ? findNearestRoadSegment(
                  state.network,
                  pointerPoint,
                  ROAD_DIRECTION_SNAP_DISTANCE,
              )
            : null;
    const endpointReferenceAngle: number | undefined =
        state.selectedRoadShape === 'straight'
            ? activeMagnetReferenceAngle
            : undefined;
    const nearestMagnetAngle: number | null =
        activeLockedMagnetAngle ??
        endpointReferenceAngle ??
        (nearestMagnetSegment === null
            ? null
            : findRoadDirectionAtHit(state.network, nearestMagnetSegment));
    const nearestMagnetProfile: RoadProfile | null =
        nearestMagnetSegment === null
            ? null
            : findRoadProfileAtHit(state.network, nearestMagnetSegment);
    const preview = resolveRoadPreview(
        state.draft?.points ?? [],
        pointerPoint,
        state.isAngleSnapEnabled,
        nearestMagnetAngle === null ? [] : [nearestMagnetAngle],
        activeLockedMagnetAngle,
    );

    const isMagnetSnapped: boolean =
        nearestMagnetAngle !== null &&
        preview.snappedAngle !== undefined &&
        areParallelAngles(preview.snappedAngle, nearestMagnetAngle);

    return {
        ...preview,
        nodeId: null,
        magnetAngle: isCurvedFinalPoint
            ? null
            : (activeLockedMagnetAngle ??
              (isMagnetSnapped ? nearestMagnetAngle : null)),
        magnetPoint: isCurvedFinalPoint
            ? null
            : (state.draft?.magnetPoint ??
              (isMagnetSnapped ? nearestMagnetSegment?.point : null) ??
              null),
        magnetProfile: isCurvedFinalPoint
            ? null
            : (state.draft?.magnetProfile ??
              (isMagnetSnapped ? nearestMagnetProfile : null) ??
              null),
        magnetReferenceAngle:
            activeMagnetReferenceAngle ??
            (isMagnetSnapped ? nearestMagnetAngle : null),
        magnetSide: isCurvedFinalPoint
            ? null
            : activeLockedMagnetAngle !== undefined
              ? (state.draft?.magnetSide ?? null)
              : isMagnetSnapped && nearestMagnetSegment !== null
                ? findRoadMagnetSide(
                      pointerPoint,
                      nearestMagnetSegment.point,
                      nearestMagnetAngle ?? 0,
                  )
                : (state.draft?.magnetSide ?? null),
    };
}

function getPreviewValidation(
    state: RoadEditorState,
    preview: ReturnType<typeof resolveConstructionPoint>,
    endNodeId: RoadNodeId | null = preview.nodeId,
): ReturnType<typeof validateRoadConstruction> | null {
    if (state.draft === null) {
        return null;
    }

    const isCurvedFinalPoint: boolean =
        state.selectedRoadShape === 'curved' && state.draft.points.length >= 2;

    if (state.selectedRoadShape === 'curved' && !isCurvedFinalPoint) {
        return null;
    }

    const candidate: RoadConstructionCandidate = {
        endNodeId,
        endPoint: preview.point,
        profile: state.draft.profile,
        startNodeId: state.draft.startNodeId,
        startPoint: isCurvedFinalPoint
            ? state.draft.points[0]
            : state.draft.points.at(-1)!,
        ...(isCurvedFinalPoint ? { controlPoint: state.draft.points[1] } : {}),
    };

    return validatePreviewConstruction(state.network, candidate);
}

function createPreviewDraft(
    draft: RoadDraft,
    preview: ReturnType<typeof resolveConstructionPoint>,
    validation: ReturnType<typeof getPreviewValidation>,
): RoadDraft {
    return {
        ...draft,
        previewPoint: preview.point,
        previewValidation: validation ?? undefined,
        ...getMagnetDraftFields(preview),
    };
}

interface RoadReference {
    readonly angle: number;
    readonly point: RoadPoint;
    readonly profile: RoadProfile;
    readonly side: RoadMagnetSide;
}

function findCurvedRoadReference(
    state: RoadEditorState,
    pointerPoint: RoadPoint,
): RoadReference | null {
    if (
        !state.isRoadMagnetEnabled ||
        state.selectedRoadShape !== 'curved' ||
        state.draft?.points.length !== 1
    ) {
        return null;
    }

    const startPoint: RoadPoint = state.draft.points[0];
    const controlPointHit: RoadSegmentHit | null = findNearestRoadSegment(
        state.network,
        pointerPoint,
        ROAD_DIRECTION_SNAP_DISTANCE,
    );
    const startPointHit: RoadSegmentHit | null = findNearestRoadSegment(
        state.network,
        startPoint,
        ROAD_DIRECTION_SNAP_DISTANCE,
    );
    const hit: RoadSegmentHit | null = controlPointHit ?? startPointHit;
    const angle: number | null =
        hit === null ? null : findRoadDirectionAtHit(state.network, hit);

    const profile: RoadProfile | null =
        hit === null ? null : findRoadProfileAtHit(state.network, hit);

    return hit === null || angle === null || profile === null
        ? null
        : {
              angle,
              point: hit.point,
              profile,
              side: findRoadMagnetSide(pointerPoint, hit.point, angle),
          };
}

function findRoadMagnetSide(
    pointerPoint: RoadPoint,
    referencePoint: RoadPoint,
    referenceAngle: number,
): RoadMagnetSide {
    const lateralOffset: number =
        (pointerPoint.x - referencePoint.x) * -Math.sin(referenceAngle) +
        (pointerPoint.z - referencePoint.z) * Math.cos(referenceAngle);

    return lateralOffset >= 0 ? 'left' : 'right';
}

function findRoadProfileAtHit(
    network: RoadNetwork,
    hit: RoadSegmentHit,
): RoadProfile | null {
    return (
        network.segments.find((segment) => segment.id === hit.segmentId)
            ?.profile ?? null
    );
}

function isRoadMagnetEligible(state: RoadEditorState): boolean {
    return (
        state.selectedRoadShape === 'straight' ||
        (state.selectedRoadShape === 'curved' &&
            (state.draft?.points.length ?? 0) >= 2)
    );
}

function isPointerOutsideMagnetReleaseAngle(
    state: RoadEditorState,
    pointerPoint: RoadPoint,
): boolean {
    const startPoint: RoadPoint | undefined = state.draft?.points.at(-1);
    const lockedMagnetAngle: number | undefined = state.draft?.magnetAngle;

    if (startPoint === undefined || lockedMagnetAngle === undefined) {
        return false;
    }

    const pointerAngle: number = Math.atan2(
        pointerPoint.z - startPoint.z,
        pointerPoint.x - startPoint.x,
    );

    return !areParallelAngles(
        pointerAngle,
        lockedMagnetAngle,
        ROAD_MAGNET_RELEASE_THRESHOLD_RADIANS,
    );
}

function getMagnetDraftFields(
    preview: ReturnType<typeof resolveConstructionPoint>,
): {
    readonly magnetAngle?: number;
    readonly magnetPoint?: RoadPoint;
    readonly magnetProfile?: RoadProfile;
    readonly magnetReferenceAngle?: number;
    readonly magnetSide?: RoadMagnetSide;
} {
    return {
        magnetAngle: preview.magnetAngle ?? undefined,
        magnetPoint: preview.magnetPoint ?? undefined,
        magnetProfile: preview.magnetProfile ?? undefined,
        magnetReferenceAngle: preview.magnetReferenceAngle ?? undefined,
        magnetSide: preview.magnetSide ?? undefined,
    };
}

function areParallelAngles(
    firstAngle: number,
    secondAngle: number,
    threshold: number = ROAD_SNAP_THRESHOLD_RADIANS,
): boolean {
    const difference: number = Math.abs(
        Math.atan2(
            Math.sin(firstAngle - secondAngle),
            Math.cos(firstAngle - secondAngle),
        ),
    );
    const parallelDifference: number = Math.min(
        difference,
        Math.abs(Math.PI - difference),
    );

    return parallelDifference <= threshold;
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

function areRoadSegmentHitsEqual(
    firstHit: RoadSegmentHit | null,
    secondHit: RoadSegmentHit | null,
): boolean {
    if (firstHit === null || secondHit === null) {
        return firstHit === secondHit;
    }

    return (
        firstHit.segmentId === secondHit.segmentId &&
        firstHit.point.x === secondHit.point.x &&
        firstHit.point.z === secondHit.point.z
    );
}
