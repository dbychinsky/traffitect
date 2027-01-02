import { create, type UseBoundStore, type StoreApi } from 'zustand';
import {
    DEFAULT_MAP_SETTINGS,
    resolveRegionPreset,
    type MapSettings,
} from '#/config/regions/regionConfig';
import { CURRENT_MAP_ROADSIDE_TREATMENT } from '#/config/roadsideTreatmentConfig';
import {
    createPreviewDraft,
    getPreviewValidation,
    getConstructionSidewalkType,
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
    type RoadConnection,
    type RoadNetwork,
    type RoadSegmentHit,
    type InsertRoadSegmentResult,
} from '#/roads/network';
import {
    canAppendRoadPoint,
    getRoadProfileWithDirection,
    isAsymmetricRoadProfile,
    isHighwayProfile,
    isOneWayRoadProfile,
    reverseAsymmetricRoadProfile,
    type RoadDraft,
    type RoadNodeId,
    type RoadPoint,
    type RoadProfile,
} from '#/roads/model';
import { describeUnchangedRoad } from '#/state/roadEditMessages';
import { removeRoad } from '#/state/roadRemoval';
import {
    upgradeRoadSection,
    type RoadUpgradeResult,
} from '#/state/roadUpgrade';
import { editRoadSidewalk } from '#/state/sidewalkEditing';
import {
    DEFAULT_SIDEWALK_TYPE,
    type SidewalkType,
} from '#/roads/sidewalkTypes';
import {
    editTurnLanes,
    type TurnLaneEditResult,
} from '#/state/turnLaneEditing';
import { getTurnLaneApproach, type TurnLaneEdit } from '#/roads/turnLanes';
import { refreshTrafficSignals } from '#/state/trafficSignalRefresh';
import {
    createTrafficSignId,
    removeTrafficSign,
    setTrafficSign,
    type TrafficSignType,
} from '#/roads/trafficSigns';
import {
    getCrosswalkMarkingOverride,
    createPavementWordMarkingId,
    hideLaneUseArrow,
    removePavementWordMarking,
    removeSegmentCrosswalkMarking,
    removeCrosswalkMarkingOverride,
    restoreAutomaticLaneMovementConfiguration,
    setSegmentCrosswalkMarking,
    setCrosswalkMarkingOverride,
    setPavementWordMarking,
    showLaneUseArrow,
} from '#/roads/markings/roadMarkingConfiguration';
import {
    getApproachControls,
    getLaneUseControlSignOverrides,
    hideLaneUseControlSigns,
    restoreAutomaticLaneUseControlSigns,
    setApproachControl,
} from '#/roads/markings/roadMarkingConfiguration';
import { findEligibleRoadCrosswalk } from '#/roads/markings/roadMarkingResolution';
import type { CrosswalkApproach } from '#/roads/markings/crosswalkMarkings';
import type { CrosswalkApproachSelection } from '#/roads/markings/crosswalkPlacement';
import { getRoadMarkingStandard } from '#/roads/markings/roadMarkingStandards';
import type { RoadServiceDepot } from '#/roadService/depot';
import type { SceneryObject } from '#/scenery/scenery';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { setRoadSpeedLimit } from '#/roads/speedLimits';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import type { TrafficSignApproachSelection } from '#/traffic/signs/trafficSignPlacement';
import type { TrafficControlMarkingApproach } from '#/roads/markings/roadMarkingConfiguration';
import type { TrafficControlMarkingSelection } from '#/roads/markings/trafficControlMarkingPlacement';
import {
    applyTrafficControlMarkingEdit,
    type TrafficControlMarkingEditMode,
} from '#/state/trafficControlMarkingEditing';
import type { LongitudinalMarkingSelection } from '#/roads/markings/longitudinalMarkingPlacement';
import {
    applyLongitudinalMarkingClick,
    DEFAULT_LONGITUDINAL_MARKING_TOOL_SETTINGS,
    type LongitudinalMarkingToolSettings,
} from '#/state/longitudinalMarkingEditing';
import {
    toggleLaneConnection,
    toggleLaneMovementEditorMovement,
} from '#/state/laneMovementEditing';
import type {
    LaneConnectionDestination,
    LaneUseArrowVisibility,
    LaneMovementOwner,
} from '#/traffic/lanes/laneMovementConfiguration';
import type { LaneMovementType } from '#/traffic/lanes/laneGraph';
import type {
    PavementWordEditMode,
    PavementWordSelection,
} from '#/roads/markings/pavementWordPlacement';
/**
 * Names the road shapes: straight, or curved through a control point.
 */
export type RoadShape = 'straight' | 'curved';

/**
 * Selects the traffic-sign editor operation.
 */
export type TrafficSignEditMode = TrafficSignType | 'remove';

/**
 * Selects the crosswalk marking operation.
 */
export type CrosswalkEditMode =
    | 'move-crosswalk'
    | 'place-crosswalk'
    | 'remove-crosswalk'
    | 'restore-crosswalk';

/**
 * Selects the pavement word editor operation.
 */
export type PavementWordEditorMode = PavementWordEditMode;

/**
 * Contains everything that is placed on the map. Undo restores it as one unit.
 */
export interface MapSnapshot {
    readonly depots: readonly RoadServiceDepot[];
    readonly network: RoadNetwork;
    readonly scenery: readonly SceneryObject[];
}

/** Tells what a click with the active tool would do to the hovered road. */
export interface RoadEditPreview {
    /** Names the tool that made the preview. */
    readonly edit: string;
    /** Explains why a click would change nothing. */
    readonly hint: string | null;
    readonly network: RoadNetwork;
    /** Explains why a click would fail, which the road shows in red. */
    readonly rejection: string | null;
    /** Parts of the roads that a turn-lane tool would change. */
    readonly sections: TurnLaneEditResult['sections'];
    readonly segmentId: string;
    /** Every point of one target has the same result. */
    readonly target: string;
}

/**
 * Holds the road network, the road being drawn, and the tool settings of the
 * road editor.
 */
export interface RoadEditorState extends MapSnapshot {
    readonly mapSettings: MapSettings;
    readonly undoStack: readonly MapSnapshot[];
    readonly redoStack: readonly MapSnapshot[];
    readonly draft: RoadDraft | null;
    readonly isRoadToolActive: boolean;
    /** The road tool changes existing roads instead of building new ones. */
    readonly isRoadUpgradeMode: boolean;
    /** Turn lane tool of the upgrade mode; null changes the road type. */
    readonly turnLaneEdit: TurnLaneEdit | null;
    /** Sidewalk that the upgrade mode sets; null changes the road type. */
    readonly sidewalkEdit: SidewalkType | null;
    /** Result of a click at the pointer on an existing road. */
    readonly roadEditPreview: RoadEditPreview | null;
    readonly isRoadRemovalToolActive: boolean;
    readonly trafficSignEditMode: TrafficSignEditMode | null;
    readonly hoveredTrafficSignApproach: TrafficSignApproachSelection | null;
    readonly crosswalkEditMode: CrosswalkEditMode | null;
    readonly hoveredCrosswalkApproach: CrosswalkApproachSelection | null;
    readonly selectedSegmentCrosswalkId: string | null;
    readonly pavementWordEditMode: PavementWordEditorMode | null;
    readonly hoveredPavementWord: PavementWordSelection | null;
    readonly selectedPavementWordId: string | null;
    readonly trafficControlMarkingEditMode: TrafficControlMarkingEditMode | null;
    readonly hoveredTrafficControlMarking: TrafficControlMarkingSelection | null;
    /**
     * Approach whose marking the move operation has picked up, waiting for
     * its new position.
     */
    readonly selectedTrafficControlMarkingApproach: TrafficControlMarkingApproach | null;
    readonly isLongitudinalMarkingToolActive: boolean;
    readonly longitudinalMarkingSettings: LongitudinalMarkingToolSettings;
    readonly hoveredLongitudinalMarking: LongitudinalMarkingSelection | null;
    /**
     * First point of a section edit, waiting for the second click.
     */
    readonly longitudinalMarkingAnchor: LongitudinalMarkingSelection | null;
    readonly isLaneMovementToolActive: boolean;
    readonly isSpeedLimitToolActive: boolean;
    /**
     * Limit in miles per hour that the speed limit tool sets. Null restores
     * the limit of the road profile.
     */
    readonly selectedSpeedLimit: number | null;
    readonly selectedLaneMovementOwner: LaneMovementOwner | null;
    readonly isRoadMagnetEnabled: boolean;
    readonly isAngleSnapEnabled: boolean;
    readonly selectedRoadShape: RoadShape;
    readonly selectedRoadProfile: RoadProfile;
    /** Sidewalk of new roads. */
    readonly selectedSidewalkType: SidewalkType;
    readonly hoveredRoadConnection: RoadConnection | null;
    readonly hoveredRoadSegment: RoadSegmentHit | null;
    /**
     * Explains the last road edit that was rejected without a preview, or
     * null.
     */
    readonly roadEditNotice: string | null;
    activateRoadTool: () => void;
    selectRoadRemovalTool: () => void;
    deactivateRoadTool: () => void;
    undo: () => void;
    redo: () => void;
    setRoadMagnetEnabled: (isEnabled: boolean) => void;
    setAngleSnapEnabled: (isEnabled: boolean) => void;
    selectRoadShape: (shape: RoadShape) => void;
    selectRoadTool: (profile: RoadProfile, shape: RoadShape) => void;
    selectRoadUpgradeMode: (turnLaneEdit?: TurnLaneEdit | null) => void;
    /**
     * Selects the sidewalk of new roads. In the upgrade mode, it selects the
     * sidewalk that a click gives to an existing road.
     */
    selectSidewalkType: (type: SidewalkType) => void;
    /**
     * Applies the tool of the upgrade mode at a point: the selected profile,
     * turn lanes, or a sidewalk.
     */
    upgradeRoadAtPoint: (pointerPoint: RoadPoint) => void;
    toggleOneWayRoad: () => void;
    /**
     * Switches the selected asymmetric profile between its two orientations.
     * The orientation is read along the construction direction. Committed
     * roads are never changed; a draft in progress is revalidated.
     */
    reverseSelectedRoadAsymmetry: () => void;
    clearRoadEditNotice: () => void;
    setHoveredRoadConnection: (connection: RoadConnection | null) => void;
    setHoveredRoadSegment: (segment: RoadSegmentHit | null) => void;
    /** Works out what a click at the hovered road would change. */
    updateRoadEditPreview: () => void;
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
    returnToPreviousRoadPoint: () => void;
    selectTrafficSignMode: (mode: TrafficSignEditMode | null) => void;
    setHoveredTrafficSignApproach: (
        approach: TrafficSignApproachSelection | null,
    ) => void;
    placeTrafficSign: (approach: TrafficSignApproachSelection) => void;
    selectCrosswalkEditMode: (mode: CrosswalkEditMode | null) => void;
    setHoveredCrosswalkApproach: (
        approach: CrosswalkApproachSelection | null,
    ) => void;
    editCrosswalk: (approach: CrosswalkApproachSelection) => void;
    cancelCrosswalkSelection: () => void;
    selectPavementWordEditMode: (mode: PavementWordEditorMode | null) => void;
    setHoveredPavementWord: (selection: PavementWordSelection | null) => void;
    editPavementWord: (selection: PavementWordSelection) => void;
    cancelPavementWordSelection: () => void;
    selectTrafficControlMarkingEditMode: (
        mode: TrafficControlMarkingEditMode | null,
    ) => void;
    setHoveredTrafficControlMarking: (
        selection: TrafficControlMarkingSelection | null,
    ) => void;
    editTrafficControlMarking: (
        selection: TrafficControlMarkingSelection,
    ) => void;
    /**
     * Drops a picked-up marking of the move operation without changing the
     * network.
     */
    cancelTrafficControlMarkingSelection: () => void;
    selectLongitudinalMarkingTool: (isActive: boolean) => void;
    updateLongitudinalMarkingSettings: (
        settings: Partial<LongitudinalMarkingToolSettings>,
    ) => void;
    setHoveredLongitudinalMarking: (
        selection: LongitudinalMarkingSelection | null,
    ) => void;
    editLongitudinalMarking: (selection: LongitudinalMarkingSelection) => void;
    /**
     * Discards the first point of a section edit without changing the
     * network.
     */
    cancelLongitudinalMarkingAnchor: () => void;
    /** Starts the speed limit tool with a limit, or with null as default. */
    selectSpeedLimitTool: (speedLimit: number | null) => void;
    /** Sets the selected limit on the complete road at a point. */
    setSpeedLimitAtPoint: (pointerPoint: RoadPoint) => void;
    selectLaneMovementTool: (isActive: boolean) => void;
    selectLaneMovementOwner: (owner: LaneMovementOwner) => void;
    toggleLaneMovement: (movement: LaneMovementType) => void;
    toggleLaneConnection: (destination: LaneConnectionDestination) => void;
    restoreAutomaticLaneMovement: () => void;
    setLaneUseArrowVisibility: (visibility: LaneUseArrowVisibility) => void;
    setLaneUseControlSignsVisible: (
        approach: TrafficControlMarkingApproach,
        isVisible: boolean,
    ) => void;
    placeDepot: (depot: RoadServiceDepot) => void;
    removeDepot: (depotId: string) => void;
    /** Replaces a depot by a changed one with the same id. */
    updateDepot: (depot: RoadServiceDepot) => void;
    /** Replaces the complete map. By default, it has only roads. */
    replaceNetwork: (
        network: RoadNetwork,
        depots?: readonly RoadServiceDepot[],
        scenery?: readonly SceneryObject[],
    ) => void;
}

/**
 * Clears every STOP or YIELD marking editor field when another tool starts.
 */
const INACTIVE_TRAFFIC_CONTROL_MARKING_EDITING = Object.freeze({
    trafficControlMarkingEditMode: null,
    hoveredTrafficControlMarking: null,
    selectedTrafficControlMarkingApproach: null,
});

/**
 * Clears the active longitudinal marking, lane movement, or speed limit tool
 * when another tool starts.
 * The tool settings stay for the session.
 */
const INACTIVE_LONGITUDINAL_MARKING_EDITING = Object.freeze({
    isLongitudinalMarkingToolActive: false,
    hoveredLongitudinalMarking: null,
    longitudinalMarkingAnchor: null,
    isLaneMovementToolActive: false,
    isSpeedLimitToolActive: false,
    selectedLaneMovementOwner: null,
});

/**
 * Clears the transient pavement-word editor state when another tool starts.
 */
const INACTIVE_PAVEMENT_WORD_EDITING = Object.freeze({
    pavementWordEditMode: null,
    hoveredPavementWord: null,
    selectedPavementWordId: null,
});

/** Maximum number of Undo and Redo snapshots kept in memory. */
export const MAXIMUM_HISTORY_ENTRIES: number = 200;

/**
 * Appends a snapshot to a history stack and drops the oldest ones beyond the
 * limit.
 */
export function pushHistoryEntry(
    stack: readonly MapSnapshot[],
    { depots, network, scenery }: MapSnapshot,
): readonly MapSnapshot[] {
    const next: readonly MapSnapshot[] = [
        ...stack,
        { depots, network, scenery },
    ];

    return next.length > MAXIMUM_HISTORY_ENTRIES
        ? next.slice(next.length - MAXIMUM_HISTORY_ENTRIES)
        : next;
}

/**
 * Clears selections and previews that refer to persisted network objects.
 *
 * Undo and Redo replace the network, so a picked-up crosswalk or pavement word
 * may no longer exist. The active editing tool stays selected.
 */
const CLEARED_HISTORY_SELECTIONS = Object.freeze({
    hoveredTrafficSignApproach: null,
    selectedSegmentCrosswalkId: null,
    hoveredPavementWord: null,
    selectedPavementWordId: null,
});

/**
 * Provides the state and the actions of the road editor.
 */
export const useRoadEditorStore: UseBoundStore<StoreApi<RoadEditorState>> =
    create<RoadEditorState>()((set) => ({
        mapSettings: DEFAULT_MAP_SETTINGS,
        depots: [],
        network: createRoadNetwork(),
        scenery: [],
        undoStack: [],
        redoStack: [],
        draft: null,
        isRoadToolActive: false,
        isRoadUpgradeMode: false,
        turnLaneEdit: null,
        sidewalkEdit: null,
        roadEditPreview: null,
        isRoadRemovalToolActive: false,
        trafficSignEditMode: null,
        hoveredTrafficSignApproach: null,
        crosswalkEditMode: null,
        ...INACTIVE_TRAFFIC_CONTROL_MARKING_EDITING,
        ...INACTIVE_LONGITUDINAL_MARKING_EDITING,
        ...INACTIVE_PAVEMENT_WORD_EDITING,
        hoveredCrosswalkApproach: null,
        selectedSegmentCrosswalkId: null,
        longitudinalMarkingSettings: DEFAULT_LONGITUDINAL_MARKING_TOOL_SETTINGS,
        selectedSpeedLimit: null,
        isRoadMagnetEnabled: true,
        isAngleSnapEnabled: true,
        selectedRoadShape: 'straight',
        selectedRoadProfile: 'two-lane',
        selectedSidewalkType: DEFAULT_SIDEWALK_TYPE,
        hoveredRoadConnection: null,
        hoveredRoadSegment: null,
        roadEditNotice: null,
        activateRoadTool: () =>
            set({
                isRoadToolActive: true,
                isRoadRemovalToolActive: false,
                trafficSignEditMode: null,
                crosswalkEditMode: null,
                ...INACTIVE_TRAFFIC_CONTROL_MARKING_EDITING,
                ...INACTIVE_LONGITUDINAL_MARKING_EDITING,
                ...INACTIVE_PAVEMENT_WORD_EDITING,
                hoveredCrosswalkApproach: null,
                selectedSegmentCrosswalkId: null,
                hoveredRoadSegment: null,
            }),
        selectRoadRemovalTool: () =>
            set({
                draft: null,
                roadEditNotice: null,
                isRoadToolActive: false,
                isRoadRemovalToolActive: true,
                trafficSignEditMode: null,
                crosswalkEditMode: null,
                ...INACTIVE_TRAFFIC_CONTROL_MARKING_EDITING,
                ...INACTIVE_LONGITUDINAL_MARKING_EDITING,
                ...INACTIVE_PAVEMENT_WORD_EDITING,
                hoveredRoadConnection: null,
                hoveredRoadSegment: null,
                hoveredCrosswalkApproach: null,
                selectedSegmentCrosswalkId: null,
            }),
        deactivateRoadTool: () =>
            set({
                draft: null,
                roadEditNotice: null,
                isRoadToolActive: false,
                isRoadRemovalToolActive: false,
                trafficSignEditMode: null,
                hoveredTrafficSignApproach: null,
                crosswalkEditMode: null,
                ...INACTIVE_TRAFFIC_CONTROL_MARKING_EDITING,
                ...INACTIVE_LONGITUDINAL_MARKING_EDITING,
                ...INACTIVE_PAVEMENT_WORD_EDITING,
                hoveredRoadConnection: null,
                hoveredRoadSegment: null,
                hoveredCrosswalkApproach: null,
                selectedSegmentCrosswalkId: null,
            }),
        undo: () =>
            set((state) => {
                const previous: MapSnapshot | undefined =
                    state.undoStack.at(-1);

                if (previous === undefined) {
                    return state;
                }

                return {
                    ...previous,
                    undoStack: state.undoStack.slice(0, -1),
                    redoStack: pushHistoryEntry(state.redoStack, state),
                    draft: null,
                    hoveredRoadConnection: null,
                    hoveredRoadSegment: null,
                    hoveredCrosswalkApproach: null,
                    hoveredTrafficControlMarking: null,
                    selectedTrafficControlMarkingApproach: null,
                    hoveredLongitudinalMarking: null,
                    longitudinalMarkingAnchor: null,
                    ...CLEARED_HISTORY_SELECTIONS,
                };
            }),
        redo: () =>
            set((state) => {
                const next: MapSnapshot | undefined = state.redoStack.at(-1);

                if (next === undefined) {
                    return state;
                }

                return {
                    ...next,
                    undoStack: pushHistoryEntry(state.undoStack, state),
                    redoStack: state.redoStack.slice(0, -1),
                    draft: null,
                    hoveredRoadConnection: null,
                    hoveredRoadSegment: null,
                    hoveredCrosswalkApproach: null,
                    hoveredTrafficControlMarking: null,
                    selectedTrafficControlMarkingApproach: null,
                    hoveredLongitudinalMarking: null,
                    longitudinalMarkingAnchor: null,
                    ...CLEARED_HISTORY_SELECTIONS,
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
                          isRoadUpgradeMode: false,
                          isRoadRemovalToolActive: false,
                          hoveredRoadSegment: null,
                          crosswalkEditMode: null,
                          ...INACTIVE_TRAFFIC_CONTROL_MARKING_EDITING,
                          ...INACTIVE_LONGITUDINAL_MARKING_EDITING,
                          ...INACTIVE_PAVEMENT_WORD_EDITING,
                          hoveredCrosswalkApproach: null,
                          selectedSegmentCrosswalkId: null,
                      }
                    : {
                          selectedRoadShape: shape,
                          draft: null,
                          isRoadToolActive: true,
                          isRoadUpgradeMode: false,
                          isRoadRemovalToolActive: false,
                          hoveredRoadConnection: null,
                          hoveredRoadSegment: null,
                          hoveredTrafficSignApproach: null,
                          crosswalkEditMode: null,
                          ...INACTIVE_TRAFFIC_CONTROL_MARKING_EDITING,
                          ...INACTIVE_LONGITUDINAL_MARKING_EDITING,
                          ...INACTIVE_PAVEMENT_WORD_EDITING,
                          hoveredCrosswalkApproach: null,
                          selectedSegmentCrosswalkId: null,
                      },
            ),
        selectRoadUpgradeMode: (turnLaneEdit: TurnLaneEdit | null = null) =>
            set({
                turnLaneEdit,
                sidewalkEdit: null,
                isRoadUpgradeMode: true,
                isRoadToolActive: true,
                isRoadRemovalToolActive: false,
                draft: null,
                hoveredRoadConnection: null,
                hoveredRoadSegment: null,
                roadEditNotice: null,
            }),
        selectSidewalkType: (type: SidewalkType) =>
            set((state) =>
                state.isRoadUpgradeMode
                    ? {
                          sidewalkEdit: type,
                          turnLaneEdit: null,
                          isRoadToolActive: true,
                          isRoadRemovalToolActive: false,
                          roadEditNotice: null,
                      }
                    : { selectedSidewalkType: type },
            ),
        upgradeRoadAtPoint: (pointerPoint: RoadPoint) =>
            set((state) => {
                const { network, rejection } = applyUpgradeTool(
                    state,
                    pointerPoint,
                );

                // A click on a road that stays as it is explains why, also
                // without the hover preview of a pointer.
                return network === null
                    ? {
                          roadEditNotice:
                              rejection ??
                              (findNearestRoadSegment(
                                  state.network,
                                  pointerPoint,
                              ) === null
                                  ? null
                                  : describeUnchangedRoad(state)),
                      }
                    : {
                          network,
                          undoStack: pushHistoryEntry(state.undoStack, state),
                          redoStack: [],
                          hoveredRoadSegment: null,
                          roadEditNotice: null,
                      };
            }),
        selectRoadTool: (profile: RoadProfile, shape: RoadShape) =>
            set((state) => {
                const selectedProfile: RoadProfile = profile;

                return selectedProfile === state.selectedRoadProfile &&
                    state.selectedRoadShape === shape
                    ? {
                          isRoadToolActive: true,
                          turnLaneEdit: null,
                          sidewalkEdit: null,
                          isRoadRemovalToolActive: false,
                          hoveredRoadSegment: null,
                          crosswalkEditMode: null,
                          ...INACTIVE_TRAFFIC_CONTROL_MARKING_EDITING,
                          ...INACTIVE_LONGITUDINAL_MARKING_EDITING,
                          ...INACTIVE_PAVEMENT_WORD_EDITING,
                          hoveredCrosswalkApproach: null,
                          selectedSegmentCrosswalkId: null,
                      }
                    : {
                          selectedRoadProfile: selectedProfile,
                          selectedRoadShape: shape,
                          turnLaneEdit: null,
                          sidewalkEdit: null,
                          draft: null,
                          isRoadToolActive: true,
                          isRoadRemovalToolActive: false,
                          hoveredRoadConnection: null,
                          hoveredRoadSegment: null,
                          hoveredTrafficSignApproach: null,
                          crosswalkEditMode: null,
                          ...INACTIVE_TRAFFIC_CONTROL_MARKING_EDITING,
                          ...INACTIVE_LONGITUDINAL_MARKING_EDITING,
                          ...INACTIVE_PAVEMENT_WORD_EDITING,
                          hoveredCrosswalkApproach: null,
                          selectedSegmentCrosswalkId: null,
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
        updateRoadEditPreview: () =>
            set((state) => {
                const preview: RoadEditPreview | null =
                    createRoadEditPreview(state);

                return preview === state.roadEditPreview
                    ? state
                    : { roadEditPreview: preview };
            }),
        selectTrafficSignMode: (mode: TrafficSignEditMode | null) =>
            set({
                trafficSignEditMode: mode,
                crosswalkEditMode: null,
                ...INACTIVE_TRAFFIC_CONTROL_MARKING_EDITING,
                ...INACTIVE_LONGITUDINAL_MARKING_EDITING,
                ...INACTIVE_PAVEMENT_WORD_EDITING,
                draft: null,
                isRoadToolActive: false,
                isRoadRemovalToolActive: false,
                hoveredRoadConnection: null,
                hoveredRoadSegment: null,
                hoveredTrafficSignApproach: null,
                hoveredCrosswalkApproach: null,
                selectedSegmentCrosswalkId: null,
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

                    const withoutSign = removeTrafficSign(
                        state.network,
                        approach,
                    );
                    const network = setApproachControl(
                        withoutSign,
                        approach,
                        null,
                    );
                    return {
                        network: network ?? withoutSign,
                        undoStack: pushHistoryEntry(state.undoStack, state),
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

                const network = setApproachControl(
                    result.network,
                    approach,
                    state.trafficSignEditMode,
                );
                if (network === null) return state;

                if (
                    existingSign?.type === result.sign.type &&
                    existingSign.position.x === result.sign.position.x &&
                    existingSign.position.z === result.sign.position.z &&
                    getApproachControls(state.network).some(
                        (control) =>
                            control.nodeId === approach.nodeId &&
                            control.segmentId === approach.segmentId &&
                            control.control === state.trafficSignEditMode,
                    )
                ) {
                    return state;
                }

                return {
                    network,
                    undoStack: pushHistoryEntry(state.undoStack, state),
                    redoStack: [],
                };
            }),
        selectCrosswalkEditMode: (mode: CrosswalkEditMode | null) =>
            set({
                crosswalkEditMode: mode,
                ...INACTIVE_TRAFFIC_CONTROL_MARKING_EDITING,
                ...INACTIVE_LONGITUDINAL_MARKING_EDITING,
                ...INACTIVE_PAVEMENT_WORD_EDITING,
                draft: null,
                isRoadToolActive: false,
                isRoadRemovalToolActive: false,
                trafficSignEditMode: null,
                hoveredRoadConnection: null,
                hoveredRoadSegment: null,
                hoveredTrafficSignApproach: null,
                hoveredCrosswalkApproach: null,
                selectedSegmentCrosswalkId: null,
            }),
        setHoveredCrosswalkApproach: (
            approach: CrosswalkApproachSelection | null,
        ) =>
            set((state) =>
                state.hoveredCrosswalkApproach?.nodeId === approach?.nodeId &&
                state.hoveredCrosswalkApproach?.segmentId ===
                    approach?.segmentId &&
                state.hoveredCrosswalkApproach?.kind === approach?.kind &&
                state.hoveredCrosswalkApproach?.segmentDistance ===
                    approach?.segmentDistance &&
                state.hoveredCrosswalkApproach?.isEligible ===
                    approach?.isEligible &&
                state.hoveredCrosswalkApproach?.persistedSegmentCrosswalkId ===
                    approach?.persistedSegmentCrosswalkId
                    ? state
                    : { hoveredCrosswalkApproach: approach },
            ),
        editCrosswalk: (approach: CrosswalkApproachSelection) =>
            set((state) => {
                const mode: CrosswalkEditMode | null = state.crosswalkEditMode;

                if (mode === null) {
                    return state;
                }

                if (approach.kind === 'segment') {
                    return editSegmentCrosswalk(state, approach, mode);
                }
                if (mode === 'move-crosswalk') {
                    return state;
                }

                const crosswalkApproach: CrosswalkApproach = {
                    nodeId: approach.nodeId,
                    segmentId: approach.segmentId,
                };
                const override = getCrosswalkMarkingOverride(
                    state.network,
                    crosswalkApproach,
                );
                const shouldCheckEligibility: boolean =
                    mode !== 'restore-crosswalk';
                const eligibleCrosswalk = shouldCheckEligibility
                    ? findEligibleCrosswalk(
                          state.network,
                          state.mapSettings,
                          crosswalkApproach,
                      )
                    : null;

                if (shouldCheckEligibility && eligibleCrosswalk === null) {
                    return state;
                }
                if (
                    (mode === 'place-crosswalk' &&
                        override?.mode === 'custom') ||
                    (mode === 'remove-crosswalk' &&
                        override?.mode === 'disabled') ||
                    (mode === 'restore-crosswalk' && override === null)
                ) {
                    return state;
                }

                const network: RoadNetwork | null =
                    mode === 'restore-crosswalk'
                        ? removeCrosswalkMarkingOverride(
                              state.network,
                              crosswalkApproach,
                          )
                        : setCrosswalkMarkingOverride(
                              state.network,
                              crosswalkApproach,
                              mode === 'place-crosswalk'
                                  ? 'custom'
                                  : 'disabled',
                          );

                return network === null
                    ? state
                    : {
                          network,
                          undoStack: pushHistoryEntry(state.undoStack, state),
                          redoStack: [],
                      };
            }),
        cancelCrosswalkSelection: () =>
            set({ selectedSegmentCrosswalkId: null }),
        selectPavementWordEditMode: (mode: PavementWordEditorMode | null) =>
            set({
                ...INACTIVE_TRAFFIC_CONTROL_MARKING_EDITING,
                ...INACTIVE_LONGITUDINAL_MARKING_EDITING,
                ...INACTIVE_PAVEMENT_WORD_EDITING,
                pavementWordEditMode: mode,
                crosswalkEditMode: null,
                draft: null,
                isRoadToolActive: false,
                isRoadRemovalToolActive: false,
                trafficSignEditMode: null,
                hoveredRoadConnection: null,
                hoveredRoadSegment: null,
                hoveredTrafficSignApproach: null,
                hoveredCrosswalkApproach: null,
                selectedSegmentCrosswalkId: null,
            }),
        setHoveredPavementWord: (selection: PavementWordSelection | null) =>
            set((state) =>
                isSamePavementWordSelection(
                    state.hoveredPavementWord,
                    selection,
                )
                    ? state
                    : { hoveredPavementWord: selection },
            ),
        editPavementWord: (selection: PavementWordSelection) =>
            set((state) => {
                const mode: PavementWordEditorMode | null =
                    state.pavementWordEditMode;
                if (mode === null) {
                    return state;
                }

                if (mode.action === 'remove' && selection.isExisting) {
                    return {
                        network: removePavementWordMarking(
                            state.network,
                            selection.marking.id,
                        ),
                        undoStack: pushHistoryEntry(state.undoStack, state),
                        redoStack: [],
                        hoveredPavementWord: null,
                    };
                }

                if (selection.template === null) {
                    return state;
                }

                if (
                    mode.action === 'move' &&
                    state.selectedPavementWordId === null
                ) {
                    return {
                        selectedPavementWordId: selection.isExisting
                            ? selection.marking.id
                            : null,
                        hoveredPavementWord: selection,
                    };
                }

                if (selection.error !== null || selection.placement === null) {
                    return state;
                }

                const existingIds = getPavementWordIds(state.network);
                const marking = {
                    ...selection.marking,
                    id:
                        mode.action === 'place'
                            ? createPavementWordMarkingId(
                                  selection.marking.segmentId,
                                  selection.marking.direction,
                                  selection.marking.laneIndex,
                                  selection.marking.templateId,
                                  existingIds,
                              )
                            : selection.marking.id,
                };
                const network: RoadNetwork | null = setPavementWordMarking(
                    state.network,
                    marking,
                );

                return network === null
                    ? state
                    : {
                          network,
                          undoStack: pushHistoryEntry(state.undoStack, state),
                          redoStack: [],
                          hoveredPavementWord: null,
                          selectedPavementWordId: null,
                      };
            }),
        cancelPavementWordSelection: () =>
            set({ selectedPavementWordId: null, hoveredPavementWord: null }),
        removeRoadAtPoint: (pointerPoint: RoadPoint) =>
            set((state) => {
                const { network, rejection } = removeRoad(
                    state.network,
                    pointerPoint,
                );

                if (network === null) {
                    return rejection === null
                        ? state
                        : { roadEditNotice: rejection };
                }

                return {
                    network,
                    undoStack: pushHistoryEntry(state.undoStack, state),
                    redoStack: [],
                    hoveredRoadSegment: null,
                    roadEditNotice: null,
                };
            }),
        toggleOneWayRoad: () =>
            set((state) =>
                state.selectedRoadProfile === 'one-way-one-lane' ||
                isAsymmetricRoadProfile(state.selectedRoadProfile) ||
                isHighwayProfile(state.selectedRoadProfile)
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
                          crosswalkEditMode: null,
                          ...INACTIVE_TRAFFIC_CONTROL_MARKING_EDITING,
                          ...INACTIVE_LONGITUDINAL_MARKING_EDITING,
                          ...INACTIVE_PAVEMENT_WORD_EDITING,
                          hoveredCrosswalkApproach: null,
                          selectedSegmentCrosswalkId: null,
                      },
            ),
        reverseSelectedRoadAsymmetry: () =>
            set((state) => {
                if (!isAsymmetricRoadProfile(state.selectedRoadProfile)) {
                    return state;
                }

                const selectedRoadProfile: RoadProfile =
                    reverseAsymmetricRoadProfile(state.selectedRoadProfile);

                if (state.draft === null) {
                    return { selectedRoadProfile };
                }

                const reversedDraft: RoadDraft = {
                    ...state.draft,
                    profile: selectedRoadProfile,
                };
                const nextState: RoadEditorState = {
                    ...state,
                    draft: reversedDraft,
                    selectedRoadProfile,
                };

                if (reversedDraft.previewPoint === null) {
                    return { draft: reversedDraft, selectedRoadProfile };
                }

                const preview: ConstructionPoint = resolveConstructionPoint(
                    nextState,
                    reversedDraft.previewPoint,
                );

                return {
                    draft: createPreviewDraft(
                        reversedDraft,
                        preview,
                        getPreviewValidation(nextState, preview),
                    ),
                    selectedRoadProfile,
                };
            }),
        clearRoadEditNotice: () => set({ roadEditNotice: null }),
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
                        getConstructionSidewalkType(state, state.draft.profile),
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
                        network: refreshTrafficSignals(result.network),
                        undoStack: pushHistoryEntry(state.undoStack, state),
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
                    getConstructionSidewalkType(state, state.draft.profile),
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
                    network: refreshTrafficSignals(result.network),
                    undoStack: pushHistoryEntry(state.undoStack, state),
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
        returnToPreviousRoadPoint: () =>
            set((state) => {
                if (state.draft === null) {
                    return state;
                }

                if (state.draft.points.length === 1) {
                    return {
                        draft: null,
                        hoveredRoadConnection: null,
                    };
                }

                return {
                    draft: {
                        ...state.draft,
                        points: [state.draft.points[0]],
                        previewPoint: null,
                        previewValidation: undefined,
                        magnetAngle: undefined,
                        magnetReferenceAngle: undefined,
                    },
                    hoveredRoadConnection: null,
                };
            }),
        selectTrafficControlMarkingEditMode: (
            mode: TrafficControlMarkingEditMode | null,
        ) =>
            set({
                trafficControlMarkingEditMode: mode,
                hoveredTrafficControlMarking: null,
                selectedTrafficControlMarkingApproach: null,
                ...INACTIVE_LONGITUDINAL_MARKING_EDITING,
                crosswalkEditMode: null,
                draft: null,
                isRoadToolActive: false,
                isRoadRemovalToolActive: false,
                trafficSignEditMode: null,
                hoveredRoadConnection: null,
                hoveredRoadSegment: null,
                hoveredTrafficSignApproach: null,
                hoveredCrosswalkApproach: null,
                selectedSegmentCrosswalkId: null,
            }),
        setHoveredTrafficControlMarking: (
            selection: TrafficControlMarkingSelection | null,
        ) =>
            set((state) =>
                isSameTrafficControlMarkingSelection(
                    state.hoveredTrafficControlMarking,
                    selection,
                )
                    ? state
                    : { hoveredTrafficControlMarking: selection },
            ),
        editTrafficControlMarking: (
            selection: TrafficControlMarkingSelection,
        ) =>
            set((state) => {
                if (state.trafficControlMarkingEditMode === null) {
                    return state;
                }

                const result = applyTrafficControlMarkingEdit(
                    state.network,
                    state.trafficControlMarkingEditMode,
                    selection,
                    state.selectedTrafficControlMarkingApproach,
                );

                if (result.network === null) {
                    return result.selectedApproach ===
                        state.selectedTrafficControlMarkingApproach
                        ? state
                        : {
                              selectedTrafficControlMarkingApproach:
                                  result.selectedApproach,
                          };
                }

                return {
                    network: refreshTrafficSignals(result.network),
                    undoStack: pushHistoryEntry(state.undoStack, state),
                    redoStack: [],
                    hoveredTrafficControlMarking: null,
                    selectedTrafficControlMarkingApproach:
                        result.selectedApproach,
                };
            }),
        cancelTrafficControlMarkingSelection: () =>
            set({ selectedTrafficControlMarkingApproach: null }),
        selectLongitudinalMarkingTool: (isActive: boolean) =>
            set({
                ...INACTIVE_LONGITUDINAL_MARKING_EDITING,
                ...INACTIVE_TRAFFIC_CONTROL_MARKING_EDITING,
                ...INACTIVE_PAVEMENT_WORD_EDITING,
                isLongitudinalMarkingToolActive: isActive,
                crosswalkEditMode: null,
                draft: null,
                isRoadToolActive: false,
                isRoadRemovalToolActive: false,
                trafficSignEditMode: null,
                hoveredRoadConnection: null,
                hoveredRoadSegment: null,
                hoveredTrafficSignApproach: null,
                hoveredCrosswalkApproach: null,
                selectedSegmentCrosswalkId: null,
            }),
        updateLongitudinalMarkingSettings: (
            settings: Partial<LongitudinalMarkingToolSettings>,
        ) =>
            set((state) => ({
                longitudinalMarkingSettings: {
                    ...state.longitudinalMarkingSettings,
                    ...settings,
                },
                // A different scope starts a new section.
                longitudinalMarkingAnchor:
                    settings.scope === undefined ||
                    settings.scope === state.longitudinalMarkingSettings.scope
                        ? state.longitudinalMarkingAnchor
                        : null,
            })),
        setHoveredLongitudinalMarking: (
            selection: LongitudinalMarkingSelection | null,
        ) =>
            set((state) =>
                isSameLongitudinalMarkingSelection(
                    state.hoveredLongitudinalMarking,
                    selection,
                )
                    ? state
                    : { hoveredLongitudinalMarking: selection },
            ),
        editLongitudinalMarking: (selection: LongitudinalMarkingSelection) =>
            set((state) => {
                if (!state.isLongitudinalMarkingToolActive) {
                    return state;
                }

                const result = applyLongitudinalMarkingClick(
                    state.network,
                    getRoadMarkingStandard(
                        resolveRegionPreset(state.mapSettings.regionId)
                            .roadMarkingStandardId,
                    ),
                    state.longitudinalMarkingSettings,
                    selection,
                    state.longitudinalMarkingAnchor,
                );

                if (result.network === null) {
                    return result.anchor === state.longitudinalMarkingAnchor
                        ? state
                        : { longitudinalMarkingAnchor: result.anchor };
                }

                return {
                    network: refreshTrafficSignals(result.network),
                    undoStack: pushHistoryEntry(state.undoStack, state),
                    redoStack: [],
                    longitudinalMarkingAnchor: result.anchor,
                };
            }),
        cancelLongitudinalMarkingAnchor: () =>
            set({ longitudinalMarkingAnchor: null }),
        selectSpeedLimitTool: (speedLimit: number | null) =>
            set((state) => ({
                ...INACTIVE_LONGITUDINAL_MARKING_EDITING,
                ...INACTIVE_TRAFFIC_CONTROL_MARKING_EDITING,
                ...INACTIVE_PAVEMENT_WORD_EDITING,
                isSpeedLimitToolActive: true,
                selectedSpeedLimit: speedLimit,
                crosswalkEditMode: null,
                draft: null,
                isRoadToolActive: false,
                isRoadRemovalToolActive: false,
                trafficSignEditMode: null,
                hoveredRoadConnection: null,
                // A new limit keeps the road that a touch target points at.
                hoveredRoadSegment: state.isSpeedLimitToolActive
                    ? state.hoveredRoadSegment
                    : null,
                hoveredTrafficSignApproach: null,
                hoveredCrosswalkApproach: null,
                selectedSegmentCrosswalkId: null,
            })),
        setSpeedLimitAtPoint: (pointerPoint: RoadPoint) =>
            set((state) => {
                const hit: RoadSegmentHit | null = findNearestRoadSegment(
                    state.network,
                    pointerPoint,
                );
                if (hit === null || !state.isSpeedLimitToolActive) {
                    return state;
                }

                const network: RoadNetwork = setRoadSpeedLimit(
                    state.network,
                    hit.segmentId,
                    state.selectedSpeedLimit,
                );

                return network === state.network
                    ? state
                    : {
                          network,
                          undoStack: pushHistoryEntry(state.undoStack, state),
                          redoStack: [],
                      };
            }),
        selectLaneMovementTool: (isActive: boolean) =>
            set({
                ...INACTIVE_LONGITUDINAL_MARKING_EDITING,
                ...INACTIVE_TRAFFIC_CONTROL_MARKING_EDITING,
                ...INACTIVE_PAVEMENT_WORD_EDITING,
                isLaneMovementToolActive: isActive,
                crosswalkEditMode: null,
                draft: null,
                isRoadToolActive: false,
                isRoadRemovalToolActive: false,
                trafficSignEditMode: null,
                hoveredRoadConnection: null,
                hoveredRoadSegment: null,
                hoveredTrafficSignApproach: null,
                hoveredCrosswalkApproach: null,
                selectedSegmentCrosswalkId: null,
            }),
        selectLaneMovementOwner: (owner: LaneMovementOwner) =>
            set((state) =>
                state.isLaneMovementToolActive
                    ? { selectedLaneMovementOwner: owner }
                    : state,
            ),
        toggleLaneMovement: (movement: LaneMovementType) =>
            set((state) => {
                const owner: LaneMovementOwner | null =
                    state.selectedLaneMovementOwner;
                if (owner === null || !state.isLaneMovementToolActive) {
                    return state;
                }
                const graph = buildLaneGraph(state.network);
                const network: RoadNetwork | null =
                    toggleLaneMovementEditorMovement(
                        state.network,
                        graph,
                        owner,
                        movement,
                    );

                return network === null
                    ? state
                    : {
                          network,
                          undoStack: pushHistoryEntry(state.undoStack, state),
                          redoStack: [],
                      };
            }),
        toggleLaneConnection: (destination: LaneConnectionDestination) =>
            set((state) => {
                const owner = state.selectedLaneMovementOwner;
                if (owner === null || !state.isLaneMovementToolActive) {
                    return state;
                }
                const network = toggleLaneConnection(
                    state.network,
                    buildLaneGraph(state.network),
                    owner,
                    destination,
                );
                return network === null
                    ? state
                    : {
                          network,
                          undoStack: pushHistoryEntry(state.undoStack, state),
                          redoStack: [],
                      };
            }),
        restoreAutomaticLaneMovement: () =>
            set((state) => {
                const owner: LaneMovementOwner | null =
                    state.selectedLaneMovementOwner;
                if (owner === null || !state.isLaneMovementToolActive) {
                    return state;
                }
                const network: RoadNetwork | null =
                    restoreAutomaticLaneMovementConfiguration(
                        state.network,
                        owner,
                    );

                return network === null
                    ? state
                    : {
                          network,
                          undoStack: pushHistoryEntry(state.undoStack, state),
                          redoStack: [],
                      };
            }),
        setLaneUseArrowVisibility: (visibility: LaneUseArrowVisibility) =>
            set((state) => {
                const owner: LaneMovementOwner | null =
                    state.selectedLaneMovementOwner;
                if (owner === null || !state.isLaneMovementToolActive) {
                    return state;
                }
                const network: RoadNetwork | null =
                    visibility === 'visible'
                        ? showLaneUseArrow(state.network, owner)
                        : hideLaneUseArrow(state.network, owner);

                return network === null
                    ? state
                    : {
                          network,
                          undoStack: pushHistoryEntry(state.undoStack, state),
                          redoStack: [],
                      };
            }),
        setLaneUseControlSignsVisible: (
            approach: TrafficControlMarkingApproach,
            isVisible: boolean,
        ) =>
            set((state) => {
                const currentOverride = getLaneUseControlSignOverrides(
                    state.network,
                ).some(
                    (override) =>
                        override.nodeId === approach.nodeId &&
                        override.segmentId === approach.segmentId,
                );
                if (currentOverride === !isVisible) {
                    return state;
                }
                const network: RoadNetwork | null = isVisible
                    ? restoreAutomaticLaneUseControlSigns(
                          state.network,
                          approach,
                      )
                    : hideLaneUseControlSigns(state.network, approach);
                return network === null
                    ? state
                    : {
                          network,
                          undoStack: pushHistoryEntry(state.undoStack, state),
                          redoStack: [],
                      };
            }),
        placeDepot: (depot) =>
            set((state) => ({
                depots: [...state.depots, depot],
                undoStack: pushHistoryEntry(state.undoStack, state),
                redoStack: [],
            })),
        removeDepot: (depotId) =>
            set((state) => {
                const depots: readonly RoadServiceDepot[] = state.depots.filter(
                    ({ id }) => id !== depotId,
                );

                return depots.length === state.depots.length
                    ? state
                    : {
                          depots,
                          undoStack: pushHistoryEntry(state.undoStack, state),
                          redoStack: [],
                      };
            }),
        updateDepot: (depot) =>
            set((state) => ({
                depots: state.depots.map((item) =>
                    item.id === depot.id ? depot : item,
                ),
                undoStack: pushHistoryEntry(state.undoStack, state),
                redoStack: [],
            })),
        replaceNetwork: (network, depots = [], scenery = []) =>
            set((state) => ({
                depots,
                network,
                scenery,
                undoStack: pushHistoryEntry(state.undoStack, state),
                redoStack: [],
                draft: null,
                isRoadToolActive: false,
                isRoadRemovalToolActive: false,
                trafficSignEditMode: null,
                hoveredTrafficSignApproach: null,
                crosswalkEditMode: null,
                ...INACTIVE_TRAFFIC_CONTROL_MARKING_EDITING,
                ...INACTIVE_LONGITUDINAL_MARKING_EDITING,
                ...INACTIVE_PAVEMENT_WORD_EDITING,
                hoveredCrosswalkApproach: null,
                selectedSegmentCrosswalkId: null,
                hoveredRoadConnection: null,
                hoveredRoadSegment: null,
            })),
    }));

function isSameLongitudinalMarkingSelection(
    first: LongitudinalMarkingSelection | null,
    second: LongitudinalMarkingSelection | null,
): boolean {
    return (
        first === second ||
        (first !== null &&
            second !== null &&
            first.segmentId === second.segmentId &&
            first.boundary === second.boundary &&
            first.distanceAlongSegment === second.distanceAlongSegment)
    );
}

function isSameTrafficControlMarkingSelection(
    first: TrafficControlMarkingSelection | null,
    second: TrafficControlMarkingSelection | null,
): boolean {
    return (
        first === second ||
        (first !== null &&
            second !== null &&
            first.nodeId === second.nodeId &&
            first.segmentId === second.segmentId &&
            first.distanceFromJunction === second.distanceFromJunction &&
            first.effectiveMarking?.type === second.effectiveMarking?.type &&
            first.effectiveMarking?.distanceFromJunction ===
                second.effectiveMarking?.distanceFromJunction &&
            first.override === second.override &&
            first.signType === second.signType &&
            (first.placement.success
                ? second.placement.success
                : !second.placement.success &&
                  first.placement.error === second.placement.error))
    );
}

function isSamePavementWordSelection(
    first: PavementWordSelection | null,
    second: PavementWordSelection | null,
): boolean {
    return (
        first === second ||
        (first !== null &&
            second !== null &&
            first.marking.id === second.marking.id &&
            first.marking.segmentId === second.marking.segmentId &&
            first.marking.direction === second.marking.direction &&
            first.marking.laneIndex === second.marking.laneIndex &&
            first.distanceAlongSegment === second.distanceAlongSegment &&
            first.error === second.error)
    );
}

function getPavementWordIds(network: RoadNetwork): readonly string[] {
    return (
        network.markingConfiguration?.pavementWords?.map(
            (marking) => marking.id,
        ) ?? []
    );
}

function editSegmentCrosswalk(
    state: RoadEditorState,
    approach: CrosswalkApproachSelection,
    mode: CrosswalkEditMode,
): RoadEditorState | Partial<RoadEditorState> {
    if (mode === 'restore-crosswalk') {
        return state;
    }
    if (mode === 'remove-crosswalk') {
        return removePersistedSegmentCrosswalk(state, approach);
    }
    if (mode === 'move-crosswalk') {
        return moveSegmentCrosswalk(state, approach);
    }
    if (
        approach.segmentDistance === null ||
        !approach.isEligible ||
        approach.persistedSegmentCrosswalkId !== undefined
    ) {
        return state;
    }

    return applySegmentCrosswalkPlacement(
        state,
        approach.segmentId,
        approach.segmentDistance,
    );
}

function removePersistedSegmentCrosswalk(
    state: RoadEditorState,
    approach: CrosswalkApproachSelection,
): RoadEditorState | Partial<RoadEditorState> {
    const crosswalkId: string | undefined =
        approach.persistedSegmentCrosswalkId;

    return crosswalkId === undefined
        ? state
        : applySegmentCrosswalkRemoval(state, crosswalkId);
}

function moveSegmentCrosswalk(
    state: RoadEditorState,
    approach: CrosswalkApproachSelection,
): RoadEditorState | Partial<RoadEditorState> {
    if (state.selectedSegmentCrosswalkId === null) {
        return approach.persistedSegmentCrosswalkId === undefined
            ? state
            : {
                  selectedSegmentCrosswalkId:
                      approach.persistedSegmentCrosswalkId,
              };
    }
    if (
        approach.segmentDistance === null ||
        !approach.isEligible ||
        approach.persistedSegmentCrosswalkId !== undefined
    ) {
        return state;
    }

    return {
        ...applySegmentCrosswalkPlacement(
            state,
            approach.segmentId,
            approach.segmentDistance,
            state.selectedSegmentCrosswalkId,
        ),
        selectedSegmentCrosswalkId: null,
    };
}

function applySegmentCrosswalkPlacement(
    state: RoadEditorState,
    segmentId: string,
    distanceAlongSegment: number,
    existingId?: string,
): RoadEditorState | Partial<RoadEditorState> {
    const network: RoadNetwork =
        setSegmentCrosswalkMarking(
            state.network,
            segmentId,
            distanceAlongSegment,
            existingId,
        ) ?? state.network;

    return network === state.network
        ? state
        : {
              network,
              undoStack: pushHistoryEntry(state.undoStack, state),
              redoStack: [],
          };
}

function applySegmentCrosswalkRemoval(
    state: RoadEditorState,
    crosswalkId: string,
): RoadEditorState | Partial<RoadEditorState> {
    const network: RoadNetwork = removeSegmentCrosswalkMarking(
        state.network,
        crosswalkId,
    );

    return network === state.network
        ? state
        : {
              network,
              undoStack: pushHistoryEntry(state.undoStack, state),
              redoStack: [],
          };
}

function findEligibleCrosswalk(
    network: RoadNetwork,
    mapSettings: MapSettings,
    approach: CrosswalkApproach,
) {
    const region = resolveRegionPreset(mapSettings.regionId);
    const standard = getRoadMarkingStandard(region.roadMarkingStandardId);
    const layout = createRoadRenderLayout(network);
    const laneGraph = buildLaneGraph(network);

    return findEligibleRoadCrosswalk(
        layout,
        laneGraph,
        { roadsideTreatment: CURRENT_MAP_ROADSIDE_TREATMENT, standard },
        approach,
    );
}

/** Returns the preview of a click, unless the tool or the roads changed. */
export function selectRoadEditPreview(
    state: Pick<
        RoadEditorState,
        | 'hoveredRoadSegment'
        | 'isRoadRemovalToolActive'
        | 'network'
        | 'roadEditPreview'
        | 'selectedRoadProfile'
        | 'sidewalkEdit'
        | 'turnLaneEdit'
    >,
): RoadEditPreview | null {
    const { hoveredRoadSegment, network, roadEditPreview } = state;

    return roadEditPreview !== null &&
        roadEditPreview.network === network &&
        roadEditPreview.edit === getRoadEditKey(state) &&
        roadEditPreview.segmentId === hoveredRoadSegment?.segmentId
        ? roadEditPreview
        : null;
}

/** Names the active tool, so an old preview never explains another one. */
function getRoadEditKey({
    isRoadRemovalToolActive,
    selectedRoadProfile,
    sidewalkEdit,
    turnLaneEdit,
}: Pick<
    RoadEditorState,
    | 'isRoadRemovalToolActive'
    | 'selectedRoadProfile'
    | 'sidewalkEdit'
    | 'turnLaneEdit'
>): string {
    if (isRoadRemovalToolActive) return 'removal';
    if (turnLaneEdit !== null) return `turn-lane-${turnLaneEdit}`;

    return sidewalkEdit === null
        ? `profile-${selectedRoadProfile}`
        : `sidewalk-${sidewalkEdit}`;
}

function isTurnLaneResult(
    result: RoadUpgradeResult | TurnLaneEditResult,
): result is TurnLaneEditResult {
    return 'sections' in result;
}

/**
 * Tries the click of the active upgrade or removal tool on the hovered road.
 * Keeps the last preview while its result cannot change.
 */
function createRoadEditPreview(state: RoadEditorState): RoadEditPreview | null {
    const {
        hoveredRoadSegment: hit,
        isRoadRemovalToolActive,
        isRoadUpgradeMode,
        network,
        turnLaneEdit,
    } = state;
    if (hit === null || !(isRoadRemovalToolActive || isRoadUpgradeMode)) {
        return null;
    }
    const approach: string | null =
        turnLaneEdit === null ? null : getTurnLaneApproach(network, hit.point);
    const target: string = approach ?? `${hit.point.x},${hit.point.z}`;
    if (
        state.roadEditPreview?.target === target &&
        selectRoadEditPreview(state) !== null
    ) {
        return state.roadEditPreview;
    }

    const result: RoadUpgradeResult | TurnLaneEditResult =
        isRoadRemovalToolActive
            ? removeRoad(network, hit.point)
            : applyUpgradeTool(state, hit.point);

    return {
        edit: getRoadEditKey(state),
        hint:
            result.network === null && result.rejection === null
                ? describeUnchangedRoad(state)
                : null,
        network,
        rejection: result.rejection,
        sections: isTurnLaneResult(result) ? result.sections : [],
        segmentId: hit.segmentId,
        target,
    };
}

/** Applies the active tool of the upgrade mode to the road at a point. */
function applyUpgradeTool(
    {
        depots,
        network,
        scenery,
        selectedRoadProfile,
        sidewalkEdit,
        turnLaneEdit,
    }: RoadEditorState,
    point: RoadPoint,
): RoadUpgradeResult {
    if (sidewalkEdit !== null) {
        return editRoadSidewalk(network, point, sidewalkEdit, scenery, depots);
    }

    return turnLaneEdit === null
        ? upgradeRoadSection(
              network,
              point,
              selectedRoadProfile,
              scenery,
              depots,
          )
        : editTurnLanes(network, point, turnLaneEdit, scenery, depots);
}
