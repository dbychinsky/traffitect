import { useEffect, useRef, type ReactElement } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import {
    findNearestRoadNode,
    ROAD_ENDPOINT_SNAP_DISTANCE,
    type RoadNode,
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

interface RoadEditorInputProps {
    readonly useVariableCorners?: boolean;
}

export function RoadEditorInput({
    useVariableCorners = false,
}: RoadEditorInputProps): ReactElement {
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
    const setHoveredRoadNodeId = useRoadEditorStore(
        (state) => state.setHoveredRoadNodeId,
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

        const pointerPoint: RoadPoint | null = toRoadPoint(event);

        if (pointerPoint === null) {
            return;
        }

        if (draft === null && selectedRoadShape === 'straight') {
            const nearestNode: RoadNode | null = findNearestRoadNode(
                network,
                pointerPoint,
                ROAD_ENDPOINT_SNAP_DISTANCE,
            );
            setHoveredRoadNodeId(nearestNode?.id ?? null);
            return;
        }

        setHoveredRoadNodeId(null);
        const nearestNode: RoadNode | null = findNearestRoadNode(
            network,
            pointerPoint,
            ROAD_ENDPOINT_SNAP_DISTANCE,
        );
        const previewPoint: RoadPoint = nearestNode?.point ?? pointerPoint;

        updateRoadPreview(previewPoint, nearestNode?.id ?? null);
    }

    function onClick(event: ThreeEvent<MouseEvent>): void {
        event.stopPropagation();

        if (!isRoadToolActive) {
            activateRoadTool();
        }

        const pointerPoint: RoadPoint | null = toRoadPoint(event);

        if (pointerPoint === null) {
            return;
        }
        const nearestNode: RoadNode | null =
            selectedRoadShape === 'straight'
                ? findNearestRoadNode(
                      network,
                      pointerPoint,
                      ROAD_ENDPOINT_SNAP_DISTANCE,
                  )
                : null;
        const startPoint: RoadPoint = nearestNode?.point ?? pointerPoint;

        setHoveredRoadNodeId(null);
        placeRoadPoint(startPoint, nearestNode?.id ?? null, useVariableCorners);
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

function toRoadPoint(
    event: ThreeEvent<MouseEvent | PointerEvent>,
): RoadPoint | null {
    const point: RoadPoint = { x: event.point.x, z: event.point.z };

    return Number.isFinite(point.x) && Number.isFinite(point.z) ? point : null;
}
