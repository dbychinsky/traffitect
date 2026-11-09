import { useEffect, useRef, type ReactElement } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import {
    findNearestRoadConnection,
    ROAD_ENDPOINT_SNAP_DISTANCE,
    type RoadConnection,
} from '#/roads/network';
import type { RoadPoint } from '#/roads/model';
import { useRoadEditorStore } from '#/state/roadEditorStore';

const INPUT_SURFACE_SIZE: number = 40;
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
    const draft = useRoadEditorStore((state) => state.draft);
    const network = useRoadEditorStore((state) => state.network);
    const selectedRoadShape = useRoadEditorStore(
        (state) => state.selectedRoadShape,
    );
    const activateRoadTool = useRoadEditorStore(
        (state) => state.activateRoadTool,
    );
    const finishRoadWithoutPreviewSection = useRoadEditorStore(
        (state) => state.finishRoadWithoutPreviewSection,
    );
    const placeRoadPoint = useRoadEditorStore((state) => state.placeRoadPoint);
    const updateRoadPreview = useRoadEditorStore(
        (state) => state.updateRoadPreview,
    );
    const setHoveredRoadConnection = useRoadEditorStore(
        (state) => state.setHoveredRoadConnection,
    );
    const rightClickState = useRef<RightClickState | null>(null);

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
        if (!isRoadToolActive) {
            return;
        }

        if (event.buttons > 1) {
            return;
        }

        const pointerPoint: RoadPoint = toRoadPoint(event);

        if (draft === null && selectedRoadShape === 'straight') {
            const nearestConnection: RoadConnection | null =
                findNearestRoadConnection(
                    network,
                    pointerPoint,
                    ROAD_ENDPOINT_SNAP_DISTANCE,
                );
            setHoveredRoadConnection(nearestConnection);
            return;
        }

        setHoveredRoadConnection(null);
        const nearestConnection: RoadConnection | null =
            findNearestRoadConnection(
                network,
                pointerPoint,
                ROAD_ENDPOINT_SNAP_DISTANCE,
            );
        const previewPoint: RoadPoint =
            nearestConnection?.point ?? pointerPoint;

        updateRoadPreview(previewPoint);
    }

    function onClick(event: ThreeEvent<MouseEvent>): void {
        event.stopPropagation();

        if (!isRoadToolActive) {
            activateRoadTool();
        }

        const pointerPoint: RoadPoint = toRoadPoint(event);
        const nearestConnection: RoadConnection | null =
            selectedRoadShape === 'straight'
                ? findNearestRoadConnection(
                      network,
                      pointerPoint,
                      ROAD_ENDPOINT_SNAP_DISTANCE,
                  )
                : null;
        const startPoint: RoadPoint = nearestConnection?.point ?? pointerPoint;

        setHoveredRoadConnection(null);
        placeRoadPoint(startPoint, nearestConnection?.nodeId ?? null);
    }

    return (
        <mesh
            position-y={INPUT_SURFACE_ELEVATION}
            rotation-x={-Math.PI / 2}
            onPointerMove={onPointerMove}
            onClick={onClick}
        >
            <planeGeometry args={[INPUT_SURFACE_SIZE, INPUT_SURFACE_SIZE]} />
            <meshBasicMaterial transparent opacity={0} />
        </mesh>
    );
}

function toRoadPoint(event: ThreeEvent<MouseEvent | PointerEvent>): RoadPoint {
    return { x: event.point.x, z: event.point.z };
}
