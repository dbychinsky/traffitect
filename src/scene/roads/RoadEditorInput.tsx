import type { ReactElement } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import type { RoadPoint } from '#/roads/model';
import { useRoadEditorStore } from '#/state/roadEditorStore';

const INPUT_SURFACE_SIZE: number = 40;
const INPUT_SURFACE_ELEVATION: number = 0.01;

export function RoadEditorInput(): ReactElement {
    const isRoadToolActive = useRoadEditorStore((state) => state.isRoadToolActive);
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
        if (!isRoadToolActive) {
            return;
        }

        event.stopPropagation();
        placeRoadPoint(toRoadPoint(event));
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
