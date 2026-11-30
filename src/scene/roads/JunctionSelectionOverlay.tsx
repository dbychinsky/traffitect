import { Line } from '@react-three/drei';
import type { ReactElement } from 'react';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { sceneColors } from '#/shared/theme/colors';
import { useHudStore } from '#/state/hudStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';

const SELECTION_LINE_ELEVATION: number = 0.08;

/**
 * Shows junction outlines while Junctions selection is active.
 */
export function JunctionSelectionOverlay(): ReactElement | null {
    const activeCategory = useHudStore((state) => state.activeCategory);
    const hoveredObject = useHudStore((state) => state.hoveredObject);
    const selectedObject = useHudStore((state) => state.selectedObject);
    const network = useRoadEditorStore((state) => state.network);

    if (activeCategory !== 'junctions') {
        return null;
    }

    const junctions = createRoadRenderLayout(network).junctions;

    return (
        <group>
            {junctions.map((junction) => {
                const isSelected: boolean =
                    selectedObject?.kind === 'junction' &&
                    selectedObject.id === junction.nodeId;
                const isHovered: boolean =
                    hoveredObject?.kind === 'junction' &&
                    hoveredObject.id === junction.nodeId;
                const points: [number, number, number][] = junction.points.map(
                    (point): [number, number, number] => [
                        point.x,
                        SELECTION_LINE_ELEVATION,
                        point.z,
                    ],
                );
                points.push([
                    junction.points[0].x,
                    SELECTION_LINE_ELEVATION,
                    junction.points[0].z,
                ]);

                return (
                    <Line
                        key={junction.nodeId}
                        color={
                            isSelected || isHovered
                                ? sceneColors.laneHover
                                : sceneColors.roadAngleSnap
                        }
                        lineWidth={isSelected ? 4 : isHovered ? 3 : 1.5}
                        points={points}
                        transparent
                        opacity={isSelected ? 1 : isHovered ? 0.9 : 0.4}
                        depthTest={false}
                        depthWrite={false}
                        raycast={() => null}
                    />
                );
            })}
        </group>
    );
}
