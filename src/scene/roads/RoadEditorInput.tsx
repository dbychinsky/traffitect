import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type ReactElement,
    type RefObject,
} from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import {
    findNearestRoadConnection,
    findNearestRoadSegment,
    type RoadConnection,
    type RoadSegmentHit,
    type RoadNetwork,
} from '#/roads/network';
import type { RoadPoint, RoadDraft } from '#/roads/model';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { SCENE_SURFACE_SIZE } from '#/scene/sceneConstants';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    findClosestLanePosition,
    type LanePositionSelection,
} from '#/traffic/lanes/laneInspection';
import {
    useVehicleRoutingStore,
    type RouteSelectionMode,
} from '#/state/vehicleRoutingStore';
import { PreviewValidationThrottle } from '#/scene/roads/previewValidationThrottle';
import type { RoutingLanePosition } from '#/traffic/routing/model';
import {
    findNearestTrafficSignApproach,
    type TrafficSignApproachSelection,
} from '#/traffic/signs/trafficSignPlacement';
import {
    findNearestCrosswalkApproach,
    type CrosswalkApproachSelection,
} from '#/roads/markings/crosswalkPlacement';
import {
    createRoadRenderLayout,
    type RoadRenderLayout,
} from '#/roads/roadGeometry';
import { getRoadMarkingStandard } from '#/roads/markings/roadMarkingStandards';
import {
    resolveRegionPreset,
    type MapSettings,
} from '#/config/regions/regionConfig';
import { CURRENT_MAP_ROADSIDE_TREATMENT } from '#/config/roadsideTreatmentConfig';
import type {
    CrosswalkEditMode,
    PavementWordEditorMode,
} from '#/state/roadEditorStore';
import type { TrafficControlMarkingEditMode } from '#/state/trafficControlMarkingEditing';
import type { TrafficControlMarkingApproach } from '#/roads/markings/roadMarkingConfiguration';
import {
    findTrafficControlMarkingSelection,
    type TrafficControlMarkingSelection,
} from '#/roads/markings/trafficControlMarkingPlacement';
import type { RoadCrosswalk } from '#/roads/markings/crosswalkMarkings';
import { buildMapCrosswalks } from '#/scene/roads/mapCrosswalks';
import {
    findLongitudinalMarkingSelection,
    type LongitudinalMarkingSelection,
} from '#/roads/markings/longitudinalMarkingPlacement';
import type { LaneMovementOwner } from '#/traffic/lanes/laneMovementConfiguration';
import { findEditableLaneMovementOwner } from '#/state/laneMovementEditing';
import { editorConstructionController } from '#/scene/input/editorConstructionController';
import { useInterfaceLayout } from '#/components/Hud/useInterfaceLayout';
import { useTouchPointerPresentationStore } from '#/state/touchPointerPresentationStore';
import type { PavementWordSelection } from '#/roads/markings/pavementWordPlacement';
import {
    createPavementWordPlacementContext,
    findPavementWordSelection,
} from '#/roads/markings/pavementWordPlacement';
import { LaneConnectorOverlay } from '#/scene/roads/LaneConnectorOverlay';
import { applyLaneConnectorSelection } from '#/state/laneConnectorActions';
import { findLaneConnectorSelection } from '#/state/laneConnectorSelection';
import { useLaneConnectorStore } from '#/state/laneConnectorStore';
import { applyDepotTool } from '#/state/depotActions';
import { useDepotToolStore } from '#/state/depotToolStore';
import { useApproachPriorityStore } from '#/state/approachPriorityStore';
import { useTouchGestureStore } from '#/state/touchGestureStore';
import { findApproachPrioritySelection } from '#/state/approachPrioritySelection';
import { ApproachPriorityOverlay } from '#/scene/roads/ApproachPriorityOverlay';
import { JunctionSelectionOverlay } from '#/scene/roads/JunctionSelectionOverlay';
import { findJunctionAtPoint } from '#/roads/junctionSelection';
import { useHudStore, type HudObjectSelection } from '#/state/hudStore';
import { watchRemovedTrafficObjects } from '#/state/trafficObjectSelection';
import { useTrafficInspection } from '#/scene/input/useTrafficInspection';
import { findTrafficObjectAtPoint } from '#/scene/roads/trafficObjectPicking';

const INPUT_SURFACE_ELEVATION: number = 0.01;
const RIGHT_CLICK_MOVEMENT_THRESHOLD: number = 4;

interface RightClickState {
    readonly startX: number;
    readonly startY: number;
    hasMoved: boolean;
}

/**
 * Turns pointer input on the ground into road construction, road removal, and
 * route endpoint selection.
 */
export function RoadEditorInput(): ReactElement {
    const isLaneConnectorActive = useLaneConnectorStore(
        (state) => state.isActive,
    );
    const connectorNodeId = useLaneConnectorStore((state) => state.nodeId);
    const connectorOwner = useRoadEditorStore(
        (state) => state.selectedLaneMovementOwner,
    );
    const isApproachPriorityActive = useApproachPriorityStore(
        (state) => state.isActive,
    );
    const priorityNodeId = useApproachPriorityStore((state) => state.nodeId);
    const isRoadToolActive: boolean = useRoadEditorStore(
        (state) => state.isRoadToolActive,
    );
    const isRoadRemovalToolActive: boolean = useRoadEditorStore(
        (state) => state.isRoadRemovalToolActive,
    );
    const trafficSignEditMode = useRoadEditorStore(
        (state) => state.trafficSignEditMode,
    );
    const crosswalkEditMode: CrosswalkEditMode | null = useRoadEditorStore(
        (state) => state.crosswalkEditMode,
    );
    const selectedSegmentCrosswalkId: string | null = useRoadEditorStore(
        (state) => state.selectedSegmentCrosswalkId,
    );
    const pavementWordEditMode: PavementWordEditorMode | null =
        useRoadEditorStore((state) => state.pavementWordEditMode);
    const selectedPavementWordId: string | null = useRoadEditorStore(
        (state) => state.selectedPavementWordId,
    );
    const setHoveredPavementWord = useRoadEditorStore(
        (state) => state.setHoveredPavementWord,
    );
    const editPavementWord = useRoadEditorStore(
        (state) => state.editPavementWord,
    );
    const trafficControlMarkingEditMode: TrafficControlMarkingEditMode | null =
        useRoadEditorStore((state) => state.trafficControlMarkingEditMode);
    const selectedTrafficControlMarkingApproach: TrafficControlMarkingApproach | null =
        useRoadEditorStore(
            (state) => state.selectedTrafficControlMarkingApproach,
        );
    const setHoveredTrafficControlMarking: (
        selection: TrafficControlMarkingSelection | null,
    ) => void = useRoadEditorStore(
        (state) => state.setHoveredTrafficControlMarking,
    );
    const editTrafficControlMarking: (
        selection: TrafficControlMarkingSelection,
    ) => void = useRoadEditorStore((state) => state.editTrafficControlMarking);
    const isLongitudinalMarkingToolActive: boolean = useRoadEditorStore(
        (state) => state.isLongitudinalMarkingToolActive,
    );
    const longitudinalMarkingAnchor: LongitudinalMarkingSelection | null =
        useRoadEditorStore((state) => state.longitudinalMarkingAnchor);
    const setHoveredLongitudinalMarking: (
        selection: LongitudinalMarkingSelection | null,
    ) => void = useRoadEditorStore(
        (state) => state.setHoveredLongitudinalMarking,
    );
    const editLongitudinalMarking: (
        selection: LongitudinalMarkingSelection,
    ) => void = useRoadEditorStore((state) => state.editLongitudinalMarking);
    const isSpeedLimitToolActive: boolean = useRoadEditorStore(
        (state) => state.isSpeedLimitToolActive,
    );
    const setSpeedLimitAtPoint: (pointerPoint: RoadPoint) => void =
        useRoadEditorStore((state) => state.setSpeedLimitAtPoint);
    const isLaneMovementToolActive: boolean = useRoadEditorStore(
        (state) => state.isLaneMovementToolActive,
    );
    const selectLaneMovementOwner: (owner: LaneMovementOwner) => void =
        useRoadEditorStore((state) => state.selectLaneMovementOwner);
    const draft: RoadDraft | null = useRoadEditorStore((state) => state.draft);
    const network: RoadNetwork = useRoadEditorStore((state) => state.network);
    const depotToolMode = useDepotToolStore((state) => state.mode);
    const activeCategory = useHudStore((state) => state.activeCategory);
    const selectHudObject = useHudStore((state) => state.selectObject);
    const isInspectingTraffic: boolean = useTrafficInspection();
    const mapSettings: MapSettings = useRoadEditorStore(
        (state) => state.mapSettings,
    );
    const isRoadUpgradeActive: boolean = useRoadEditorStore(
        (state) => state.isRoadToolActive && state.isRoadUpgradeMode,
    );
    const upgradeRoadAtPoint: (pointerPoint: RoadPoint) => void =
        useRoadEditorStore((state) => state.upgradeRoadAtPoint);
    const removeRoadAtPoint: (pointerPoint: RoadPoint) => void =
        useRoadEditorStore((state) => state.removeRoadAtPoint);
    const setHoveredRoadConnection: (
        connection: RoadConnection | null,
    ) => void = useRoadEditorStore((state) => state.setHoveredRoadConnection);
    const isTurnLaneToolActive: boolean = useRoadEditorStore(
        (state) => state.isRoadUpgradeMode && state.turnLaneEdit !== null,
    );
    const updateTurnLanePreview: () => void = useRoadEditorStore(
        (state) => state.updateTurnLanePreview,
    );
    const setHoveredRoadSegment: (segment: RoadSegmentHit | null) => void =
        useRoadEditorStore((state) => state.setHoveredRoadSegment);
    const setHoveredTrafficSignApproach: (
        approach: TrafficSignApproachSelection | null,
    ) => void = useRoadEditorStore(
        (state) => state.setHoveredTrafficSignApproach,
    );
    const placeTrafficSign: (approach: TrafficSignApproachSelection) => void =
        useRoadEditorStore((state) => state.placeTrafficSign);
    const setHoveredCrosswalkApproach: (
        approach: CrosswalkApproachSelection | null,
    ) => void = useRoadEditorStore(
        (state) => state.setHoveredCrosswalkApproach,
    );
    const editCrosswalk: (approach: CrosswalkApproachSelection) => void =
        useRoadEditorStore((state) => state.editCrosswalk);
    const selectionMode: RouteSelectionMode = useVehicleRoutingStore(
        (state) => state.selectionMode,
    );
    const interfaceLayout = useInterfaceLayout();
    const mobileTargetPoint = useTouchPointerPresentationStore(
        (state) => state.targetPoint,
    );
    const lastMobileTargetKey: RefObject<string | null> = useRef<string | null>(
        null,
    );
    const setDestination: (destination: RoutingLanePosition) => void =
        useVehicleRoutingStore((state) => state.setDestination);
    const setStart: (start: RoutingLanePosition) => void =
        useVehicleRoutingStore((state) => state.setStart);
    const rightClickState: RefObject<RightClickState | null> =
        useRef<RightClickState | null>(null);
    const isTouchClickPending: RefObject<boolean> = useRef<boolean>(false);
    const [previewValidationThrottle] = useState(
        () => new PreviewValidationThrottle(),
    );
    const laneGraph: LaneGraph = useMemo(
        () => buildLaneGraph(network),
        [network],
    );
    const layout: RoadRenderLayout = useMemo(
        () => createRoadRenderLayout(network),
        [network],
    );
    const roadMarkingStandard = useMemo(
        () =>
            getRoadMarkingStandard(
                resolveRegionPreset(mapSettings.regionId).roadMarkingStandardId,
            ),
        [mapSettings.regionId],
    );

    const crosswalks: readonly RoadCrosswalk[] = useMemo(
        () =>
            trafficControlMarkingEditMode === null &&
            pavementWordEditMode === null
                ? []
                : buildMapCrosswalks(
                      network,
                      layout,
                      laneGraph,
                      roadMarkingStandard,
                  ),
        [
            laneGraph,
            layout,
            network,
            roadMarkingStandard,
            trafficControlMarkingEditMode,
            pavementWordEditMode,
        ],
    );

    const findTrafficControlMarking = useCallback(
        (
            pointerPoint: RoadPoint,
            mode: TrafficControlMarkingEditMode,
        ): TrafficControlMarkingSelection | null =>
            findTrafficControlMarkingSelection(
                network,
                laneGraph,
                crosswalks,
                roadMarkingStandard,
                pointerPoint,
                mode.type,
                mode.action === 'move'
                    ? selectedTrafficControlMarkingApproach
                    : null,
            ),
        [
            crosswalks,
            laneGraph,
            network,
            roadMarkingStandard,
            selectedTrafficControlMarkingApproach,
        ],
    );

    const findLongitudinalMarking = useCallback(
        (pointerPoint: RoadPoint): LongitudinalMarkingSelection | null =>
            findLongitudinalMarkingSelection(
                network,
                roadMarkingStandard,
                pointerPoint,
                longitudinalMarkingAnchor,
            ),
        [longitudinalMarkingAnchor, network, roadMarkingStandard],
    );

    const pavementWordPlacementContext = useMemo(
        () =>
            pavementWordEditMode === null
                ? null
                : createPavementWordPlacementContext(
                      network,
                      layout,
                      roadMarkingStandard,
                      crosswalks,
                  ),
        [
            crosswalks,
            layout,
            network,
            pavementWordEditMode,
            roadMarkingStandard,
        ],
    );
    const findPavementWord = useCallback(
        (pointerPoint: RoadPoint): PavementWordSelection | null =>
            pavementWordEditMode === null ||
            pavementWordPlacementContext === null
                ? null
                : findPavementWordSelection(
                      pavementWordPlacementContext,
                      pavementWordEditMode,
                      pointerPoint,
                      selectedPavementWordId,
                  ),
        [
            pavementWordEditMode,
            pavementWordPlacementContext,
            selectedPavementWordId,
        ],
    );

    function findLaneMovementOwner(
        pointerPoint: RoadPoint,
    ): LaneMovementOwner | null {
        const position: LanePositionSelection | null = findClosestLanePosition(
            laneGraph.lanes,
            pointerPoint,
        );

        return findEditableLaneMovementOwner(laneGraph, position?.laneId);
    }

    const updateHoveredSelection = useCallback(
        (pointerPoint: RoadPoint): void => {
            if (selectionMode !== 'none' || isLaneMovementToolActive) {
                return;
            }

            if (depotToolMode !== null) {
                useDepotToolStore.getState().setTargetPoint(pointerPoint);
                return;
            }

            if (
                activeCategory === 'junctions' &&
                !isLaneConnectorActive &&
                !isApproachPriorityActive
            ) {
                const junction = findJunctionAtPoint(
                    layout.junctions,
                    pointerPoint,
                );
                hoverHudObject(
                    junction === null
                        ? null
                        : {
                              category: 'junctions',
                              id: junction.nodeId,
                              kind: 'junction',
                          },
                );
                return;
            }

            if (isInspectingTraffic) {
                hoverHudObject(
                    findTrafficObjectAtPoint(network, layout, pointerPoint),
                );
                return;
            }

            if (trafficSignEditMode !== null) {
                setHoveredTrafficSignApproach(
                    findNearestTrafficSignApproach(
                        network,
                        laneGraph,
                        pointerPoint,
                    ),
                );
                return;
            }

            if (isLongitudinalMarkingToolActive) {
                setHoveredLongitudinalMarking(
                    findLongitudinalMarking(pointerPoint),
                );
                return;
            }

            if (trafficControlMarkingEditMode !== null) {
                setHoveredTrafficControlMarking(
                    findTrafficControlMarking(
                        pointerPoint,
                        trafficControlMarkingEditMode,
                    ),
                );
                return;
            }

            if (pavementWordEditMode !== null) {
                setHoveredPavementWord(findPavementWord(pointerPoint));
                return;
            }

            if (crosswalkEditMode !== null) {
                setHoveredCrosswalkApproach(
                    findNearestCrosswalkApproach(
                        network,
                        layout,
                        laneGraph,
                        roadMarkingStandard,
                        CURRENT_MAP_ROADSIDE_TREATMENT,
                        pointerPoint,
                        selectedSegmentCrosswalkId ?? undefined,
                    ),
                );
                return;
            }

            if (
                isRoadRemovalToolActive ||
                isRoadUpgradeActive ||
                isSpeedLimitToolActive
            ) {
                setHoveredRoadSegment(
                    findNearestRoadSegment(network, pointerPoint),
                );
                // The preview tries the complete edit, which takes some time.
                if (
                    isTurnLaneToolActive &&
                    previewValidationThrottle.request(updateTurnLanePreview)
                ) {
                    updateTurnLanePreview();
                }
                return;
            }

            if (!isRoadToolActive) {
                return;
            }

            if (draft === null) {
                setHoveredRoadConnection(
                    findNearestRoadConnection(network, pointerPoint),
                );
                return;
            }

            setHoveredRoadConnection(null);
            editorConstructionController.preview(
                pointerPoint,
                previewValidationThrottle.request(() =>
                    editorConstructionController.preview(pointerPoint, true),
                ),
            );
        },
        [
            activeCategory,
            crosswalkEditMode,
            depotToolMode,
            draft,
            isApproachPriorityActive,
            isInspectingTraffic,
            isLaneConnectorActive,
            isLaneMovementToolActive,
            isLongitudinalMarkingToolActive,
            isRoadRemovalToolActive,
            isRoadToolActive,
            isRoadUpgradeActive,
            isSpeedLimitToolActive,
            laneGraph,
            layout,
            network,
            previewValidationThrottle,
            roadMarkingStandard,
            selectedSegmentCrosswalkId,
            selectionMode,
            pavementWordEditMode,
            trafficControlMarkingEditMode,
            trafficSignEditMode,
            findLongitudinalMarking,
            findPavementWord,
            findTrafficControlMarking,
            setHoveredCrosswalkApproach,
            setHoveredLongitudinalMarking,
            setHoveredPavementWord,
            setHoveredRoadConnection,
            setHoveredRoadSegment,
            isTurnLaneToolActive,
            updateTurnLanePreview,
            setHoveredTrafficControlMarking,
            setHoveredTrafficSignApproach,
        ],
    );

    useEffect(() => watchRemovedTrafficObjects(), []);

    useEffect(
        () => () => previewValidationThrottle.cancel(),
        [previewValidationThrottle],
    );

    useEffect(() => {
        if (interfaceLayout !== 'mobile' || mobileTargetPoint === null) {
            lastMobileTargetKey.current = null;
            return;
        }

        if (isRoadToolActive && !isRoadUpgradeActive) {
            const targetKey: string = getRoadPreviewTargetKey(
                mobileTargetPoint,
                draft?.points.length ?? 0,
            );
            if (lastMobileTargetKey.current === targetKey) {
                return;
            }

            lastMobileTargetKey.current = targetKey;
        } else {
            lastMobileTargetKey.current = null;
        }

        updateHoveredSelection(mobileTargetPoint);
    }, [
        crosswalkEditMode,
        depotToolMode,
        draft,
        interfaceLayout,
        isLaneMovementToolActive,
        isLongitudinalMarkingToolActive,
        isRoadRemovalToolActive,
        isRoadToolActive,
        isRoadUpgradeActive,
        isSpeedLimitToolActive,
        mobileTargetPoint,
        network,
        roadMarkingStandard,
        selectedSegmentCrosswalkId,
        selectionMode,
        pavementWordEditMode,
        trafficControlMarkingEditMode,
        trafficSignEditMode,
        updateHoveredSelection,
    ]);

    useEffect(() => {
        const onPointerDown: (event: PointerEvent) => void = (
            event: PointerEvent,
        ): void => {
            if (
                event.button !== 2 ||
                !(event.target instanceof HTMLCanvasElement)
            ) {
                return;
            }

            rightClickState.current = {
                startX: event.clientX,
                startY: event.clientY,
                hasMoved: false,
            };
        };
        const onPointerMove: (event: PointerEvent) => void = (
            event: PointerEvent,
        ): void => {
            const activeRightClick: RightClickState | null =
                rightClickState.current;

            if (activeRightClick === null) {
                return;
            }

            const movementX: number = event.clientX - activeRightClick.startX;
            const movementY: number = event.clientY - activeRightClick.startY;

            if (
                movementX * movementX + movementY * movementY >
                RIGHT_CLICK_MOVEMENT_THRESHOLD ** 2
            ) {
                activeRightClick.hasMoved = true;
            }
        };
        const onPointerUp: (event: PointerEvent) => void = (
            event: PointerEvent,
        ): void => {
            if (event.button !== 2) {
                return;
            }

            const rightClick: RightClickState | null = rightClickState.current;
            rightClickState.current = null;

            if (
                isRoadToolActive &&
                rightClick !== null &&
                !rightClick.hasMoved &&
                event.target instanceof HTMLCanvasElement
            ) {
                editorConstructionController.finish();
            }
        };
        const onPointerCancel: () => void = (): void => {
            rightClickState.current = null;
        };

        window.addEventListener('pointerdown', onPointerDown);
        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', onPointerUp);
        window.addEventListener('pointercancel', onPointerCancel);

        return () => {
            window.removeEventListener('pointerdown', onPointerDown);
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', onPointerUp);
            window.removeEventListener('pointercancel', onPointerCancel);
        };
    }, [isRoadToolActive]);

    function onPointerMove(event: ThreeEvent<PointerEvent>): void {
        if (event.nativeEvent.pointerType === 'touch') {
            return;
        }

        const pointerPoint: RoadPoint = toRoadPoint(event);

        if (event.buttons > 1) {
            return;
        }
        updateHoveredSelection(pointerPoint);
    }

    function onClick(event: ThreeEvent<MouseEvent>): void {
        event.stopPropagation();

        const isTouchClick: boolean = isTouchClickPending.current;
        isTouchClickPending.current = false;

        if (useTouchGestureStore.getState().consumeEditorClickSuppression()) {
            return;
        }

        if (
            isTouchClick &&
            !isInspectingTraffic &&
            (activeCategory !== 'junctions' ||
                isLaneConnectorActive ||
                isApproachPriorityActive ||
                selectionMode !== 'none')
        ) {
            return;
        }

        const pointerPoint: RoadPoint = toRoadPoint(event);

        if (depotToolMode !== null && selectionMode === 'none') {
            applyDepotTool(pointerPoint);
            return;
        }

        if (isLaneConnectorActive) {
            const selection = findLaneConnectorSelection(
                network,
                laneGraph,
                connectorNodeId,
                connectorOwner,
                pointerPoint,
            );
            if (selection !== null) applyLaneConnectorSelection(selection);
            return;
        }

        if (isApproachPriorityActive) {
            const selection = findApproachPrioritySelection(
                network,
                laneGraph,
                priorityNodeId,
                pointerPoint,
            );
            if (selection?.kind === 'junction') {
                useApproachPriorityStore
                    .getState()
                    .selectNode(selection.nodeId);
            } else if (selection?.kind === 'approach') {
                useApproachPriorityStore
                    .getState()
                    .selectApproach(selection.segmentId);
            }
            return;
        }

        if (isLaneMovementToolActive) {
            const owner: LaneMovementOwner | null =
                findLaneMovementOwner(pointerPoint);
            if (owner !== null) {
                selectLaneMovementOwner(owner);
            }
            return;
        }

        if (trafficSignEditMode !== null) {
            const approach: TrafficSignApproachSelection | null =
                findNearestTrafficSignApproach(
                    network,
                    laneGraph,
                    pointerPoint,
                );

            if (approach !== null) {
                placeTrafficSign(approach);
            }
            return;
        }

        if (isLongitudinalMarkingToolActive) {
            const selection: LongitudinalMarkingSelection | null =
                findLongitudinalMarking(pointerPoint);

            if (selection !== null) {
                editLongitudinalMarking(selection);
            }
            return;
        }

        if (trafficControlMarkingEditMode !== null) {
            const selection: TrafficControlMarkingSelection | null =
                findTrafficControlMarking(
                    pointerPoint,
                    trafficControlMarkingEditMode,
                );

            if (selection !== null) {
                editTrafficControlMarking(selection);
            }
            return;
        }

        if (pavementWordEditMode !== null) {
            const selection: PavementWordSelection | null =
                findPavementWord(pointerPoint);
            if (selection !== null) {
                editPavementWord(selection);
            }
            return;
        }

        if (crosswalkEditMode !== null) {
            const approach: CrosswalkApproachSelection | null =
                findNearestCrosswalkApproach(
                    network,
                    layout,
                    laneGraph,
                    roadMarkingStandard,
                    CURRENT_MAP_ROADSIDE_TREATMENT,
                    pointerPoint,
                    selectedSegmentCrosswalkId ?? undefined,
                );

            if (approach !== null) {
                editCrosswalk(approach);
            }
            return;
        }

        if (selectionMode !== 'none') {
            selectRoutingPosition(pointerPoint);
            return;
        }

        if (activeCategory === 'junctions') {
            const junction = findJunctionAtPoint(
                layout.junctions,
                pointerPoint,
            );
            if (junction !== null) {
                selectHudObject({
                    category: 'junctions',
                    id: junction.nodeId,
                    kind: 'junction',
                });
            }
            return;
        }

        if (isRoadRemovalToolActive) {
            removeRoadAtPoint(pointerPoint);
            return;
        }

        if (isSpeedLimitToolActive) {
            setSpeedLimitAtPoint(pointerPoint);
            return;
        }

        if (isInspectingTraffic) {
            selectHudObject(
                findTrafficObjectAtPoint(network, layout, pointerPoint),
            );
            return;
        }

        if (isRoadUpgradeActive) {
            upgradeRoadAtPoint(pointerPoint);
            return;
        }

        // Without a selected tool, a click on the map does nothing.
        if (!isRoadToolActive) {
            return;
        }

        setHoveredRoadConnection(null);
        // Placing a point always validates, so a pending preview run is stale.
        previewValidationThrottle.cancel();
        editorConstructionController.confirm(pointerPoint);
    }

    function onPointerDown(event: ThreeEvent<PointerEvent>): void {
        if (event.nativeEvent.pointerType === 'touch') {
            if (isLaneConnectorActive || isApproachPriorityActive) {
                return;
            }
            isTouchClickPending.current = true;
            event.stopPropagation();
        }
    }

    function selectRoutingPosition(pointerPoint: RoadPoint): void {
        const position: LanePositionSelection | null = findClosestLanePosition(
            laneGraph.lanes,
            pointerPoint,
        );

        if (position === null) {
            return;
        }

        const routingPosition: { distance: number; laneId: string } = {
            distance: position.distance,
            laneId: position.laneId,
        };

        if (selectionMode === 'start') {
            setStart(routingPosition);
            return;
        }

        setDestination(routingPosition);
    }

    return (
        <>
            <mesh
                position-y={INPUT_SURFACE_ELEVATION}
                rotation-x={-Math.PI / 2}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onClick={onClick}
            >
                <planeGeometry
                    args={[SCENE_SURFACE_SIZE, SCENE_SURFACE_SIZE]}
                />
                <meshBasicMaterial transparent opacity={0} />
            </mesh>
            <LaneConnectorOverlay graph={laneGraph} network={network} />
            <ApproachPriorityOverlay graph={laneGraph} network={network} />
            <JunctionSelectionOverlay />
        </>
    );
}

function toRoadPoint(event: ThreeEvent<MouseEvent | PointerEvent>): RoadPoint {
    return { x: event.point.x, z: event.point.z };
}

/**
 * Avoids updates while the pointer moves within one object.
 */
function hoverHudObject(selection: HudObjectSelection | null): void {
    const { hoveredObject, setHoveredObject } = useHudStore.getState();
    if (
        hoveredObject?.id !== selection?.id ||
        hoveredObject?.kind !== selection?.kind
    ) {
        setHoveredObject(selection);
    }
}

function getRoadPreviewTargetKey(
    point: RoadPoint,
    draftPointCount: number,
): string {
    return [point.x, point.z, draftPointCount].join(':');
}
