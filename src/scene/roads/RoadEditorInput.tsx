import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import {
    findNearestRoadConnection,
    findNearestRoadSegment,
    type RoadConnection,
    type RoadSegmentHit,
} from '#/roads/network';
import type { RoadPoint } from '#/roads/model';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { SCENE_SURFACE_SIZE } from '#/scene/sceneConstants';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import { findClosestLanePosition } from '#/traffic/lanes/laneInspection';
import { useVehicleRoutingStore } from '#/state/vehicleRoutingStore';
import { PreviewValidationThrottle } from './previewValidationThrottle';

const INPUT_SURFACE_ELEVATION: number = 0.01;
const RIGHT_CLICK_MOVEMENT_THRESHOLD: number = 4;

interface RightClickState {
    readonly startX: number;
    readonly startY: number;
    moved: boolean;
}

export function RoadEditorInput(): ReactElement {
    const isRoadToolActive = useRoadEditorStore(
        (state) => state.isRoadToolActive,
    );
    const isRoadRemovalToolActive = useRoadEditorStore(
        (state) => state.isRoadRemovalToolActive,
    );
    const draft = useRoadEditorStore((state) => state.draft);
    const network = useRoadEditorStore((state) => state.network);
    const activateRoadTool = useRoadEditorStore(
        (state) => state.activateRoadTool,
    );
    const finishRoadWithoutPreviewSection = useRoadEditorStore(
        (state) => state.finishRoadWithoutPreviewSection,
    );
    const placeRoadPoint = useRoadEditorStore((state) => state.placeRoadPoint);
    const removeRoadAtPoint = useRoadEditorStore(
        (state) => state.removeRoadAtPoint,
    );
    const updateRoadPreview = useRoadEditorStore(
        (state) => state.updateRoadPreview,
    );
    const setHoveredRoadConnection = useRoadEditorStore(
        (state) => state.setHoveredRoadConnection,
    );
    const setHoveredRoadSegment = useRoadEditorStore(
        (state) => state.setHoveredRoadSegment,
    );
    const selectionMode = useVehicleRoutingStore(
        (state) => state.selectionMode,
    );
    const setDestination = useVehicleRoutingStore(
        (state) => state.setDestination,
    );
    const setStart = useVehicleRoutingStore((state) => state.setStart);
    const rightClickState = useRef<RightClickState | null>(null);
    const [previewValidationThrottle] = useState(
        () => new PreviewValidationThrottle(),
    );
    const laneGraph: LaneGraph = useMemo(
        () => buildLaneGraph(network),
        [network],
    );

    useEffect(
        () => () => previewValidationThrottle.cancel(),
        [previewValidationThrottle],
    );

    useEffect(() => {
        const onPointerDown = (event: PointerEvent): void => {
            if (
                event.button !== 2 ||
                !(event.target instanceof HTMLCanvasElement)
            ) {
                return;
            }

            rightClickState.current = {
                startX: event.clientX,
                startY: event.clientY,
                moved: false,
            };
        };
        const onPointerMove = (event: PointerEvent): void => {
            const activeRightClick = rightClickState.current;

            if (activeRightClick === null) {
                return;
            }

            const movementX: number = event.clientX - activeRightClick.startX;
            const movementY: number = event.clientY - activeRightClick.startY;

            if (
                movementX * movementX + movementY * movementY >
                RIGHT_CLICK_MOVEMENT_THRESHOLD ** 2
            ) {
                activeRightClick.moved = true;
            }
        };
        const onPointerUp = (event: PointerEvent): void => {
            if (event.button !== 2) {
                return;
            }

            const rightClick = rightClickState.current;
            rightClickState.current = null;

            if (
                isRoadToolActive &&
                rightClick !== null &&
                !rightClick.moved &&
                event.target instanceof HTMLCanvasElement
            ) {
                finishRoadWithoutPreviewSection();
            }
        };
        const onPointerCancel = (): void => {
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
        const position = findClosestLanePosition(laneGraph.lanes, pointerPoint);

        if (position === null) {
            return;
        }

        const routingPosition = {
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
