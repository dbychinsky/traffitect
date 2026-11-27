import {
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
import type { RoadPoint, RoadDraft, RoadNodeId } from '#/roads/model';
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
import type { CrosswalkEditMode } from '#/state/roadEditorStore';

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
    const draft: RoadDraft | null = useRoadEditorStore((state) => state.draft);
    const network: RoadNetwork = useRoadEditorStore((state) => state.network);
    const mapSettings: MapSettings = useRoadEditorStore(
        (state) => state.mapSettings,
    );
    const activateRoadTool: () => void = useRoadEditorStore(
        (state) => state.activateRoadTool,
    );
    const finishRoadWithoutPreviewSection: () => void = useRoadEditorStore(
        (state) => state.finishRoadWithoutPreviewSection,
    );
    const placeRoadPoint: (
        pointerPoint: RoadPoint,
        nodeId?: RoadNodeId | null,
    ) => void = useRoadEditorStore((state) => state.placeRoadPoint);
    const removeRoadAtPoint: (pointerPoint: RoadPoint) => void =
        useRoadEditorStore((state) => state.removeRoadAtPoint);
    const updateRoadPreview: (
        pointerPoint: RoadPoint,
        shouldValidate?: boolean,
    ) => void = useRoadEditorStore((state) => state.updateRoadPreview);
    const setHoveredRoadConnection: (
        connection: RoadConnection | null,
    ) => void = useRoadEditorStore((state) => state.setHoveredRoadConnection);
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
    const setDestination: (destination: RoutingLanePosition) => void =
        useVehicleRoutingStore((state) => state.setDestination);
    const setStart: (start: RoutingLanePosition) => void =
        useVehicleRoutingStore((state) => state.setStart);
    const rightClickState: RefObject<RightClickState | null> =
        useRef<RightClickState | null>(null);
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

    useEffect(
        () => () => previewValidationThrottle.cancel(),
        [previewValidationThrottle],
    );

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
                finishRoadWithoutPreviewSection();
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
    }, [finishRoadWithoutPreviewSection, isRoadToolActive]);

    function onPointerMove(event: ThreeEvent<PointerEvent>): void {
        const pointerPoint: RoadPoint = toRoadPoint(event);

        if (selectionMode !== 'none') {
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

        if (isRoadRemovalToolActive) {
            const nearestSegment: RoadSegmentHit | null =
                findNearestRoadSegment(network, pointerPoint);
            setHoveredRoadSegment(nearestSegment);
            return;
        }

        if (!isRoadToolActive) {
            return;
        }

        if (event.buttons > 1) {
            return;
        }

        if (draft === null) {
            const nearestConnection: RoadConnection | null =
                findNearestRoadConnection(network, pointerPoint);
            setHoveredRoadConnection(nearestConnection);
            return;
        }

        setHoveredRoadConnection(null);
        updateRoadPreview(
            pointerPoint,
            previewValidationThrottle.request(() =>
                updateRoadPreview(pointerPoint),
            ),
        );
    }

    function onClick(event: ThreeEvent<MouseEvent>): void {
        event.stopPropagation();

        const pointerPoint: RoadPoint = toRoadPoint(event);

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

        if (isRoadRemovalToolActive) {
            removeRoadAtPoint(pointerPoint);
            return;
        }

        if (!isRoadToolActive) {
            activateRoadTool();
        }

        setHoveredRoadConnection(null);
        // Placing a point always validates, so a pending preview run is stale.
        previewValidationThrottle.cancel();
        placeRoadPoint(pointerPoint);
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
        <mesh
            position-y={INPUT_SURFACE_ELEVATION}
            rotation-x={-Math.PI / 2}
            onPointerMove={onPointerMove}
            onClick={onClick}
        >
            <planeGeometry args={[SCENE_SURFACE_SIZE, SCENE_SURFACE_SIZE]} />
            <meshBasicMaterial transparent opacity={0} />
        </mesh>
    );
}

function toRoadPoint(event: ThreeEvent<MouseEvent | PointerEvent>): RoadPoint {
    return { x: event.point.x, z: event.point.z };
}
