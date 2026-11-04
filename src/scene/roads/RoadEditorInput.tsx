import type { ReactElement } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import type { RoadPoint } from '#/roads/model';
import { useRoadEditorStore } from '#/state/roadEditorStore';

const INPUT_SURFACE_SIZE: number = 40;
const INPUT_SURFACE_ELEVATION: number = 0.01;

export function RoadEditorInput(): ReactElement {
    const isRoadToolActive = useRoadEditorStore((state) => state.isRoadToolActive);
    const activateRoadTool = useRoadEditorStore((state) => state.activateRoadTool);
    const finishRoadWithoutPreviewSection = useRoadEditorStore(
        (state) => state.finishRoadWithoutPreviewSection,
    );
    const placeRoadPoint = useRoadEditorStore((state) => state.placeRoadPoint);
    const updateRoadPreview = useRoadEditorStore(
        (state) => state.updateRoadPreview,
    );

    function onPointerMove(event: ThreeEvent<PointerEvent>): void {
        if (!isRoadToolActive) {
            return;
        }

        updateRoadPreview(toRoadPoint(event));
    }

    function onClick(event: ThreeEvent<MouseEvent>): void {
        event.stopPropagation();

        if (!isRoadToolActive) {
            activateRoadTool();
        }

        placeRoadPoint(toRoadPoint(event));
    }

    function onPointerDown(event: ThreeEvent<PointerEvent>): void {
        if (event.button !== 2 || !isRoadToolActive) {
            return;
        }

        event.stopPropagation();
        finishRoadWithoutPreviewSection();
    }

    return (
        <mesh
            position-y={INPUT_SURFACE_ELEVATION}
            rotation-x={-Math.PI / 2}
            onPointerMove={onPointerMove}
            onClick={onClick}
            onPointerDown={onPointerDown}
        >
            <planeGeometry args={[INPUT_SURFACE_SIZE, INPUT_SURFACE_SIZE]} />
            <meshBasicMaterial transparent opacity={0} />
        </mesh>
    );
}

function toRoadPoint(event: ThreeEvent<MouseEvent | PointerEvent>): RoadPoint {
    return { x: event.point.x, z: event.point.z };
}
