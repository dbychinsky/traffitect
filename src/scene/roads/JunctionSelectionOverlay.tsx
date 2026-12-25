import { Line } from '@react-three/drei';
import { useMemo, type ReactElement } from 'react';
import {
    createJunctionOutlines,
    type JunctionOutline,
} from '#/scene/roads/junctionOutlines';
import { sceneColors } from '#/shared/theme/colors';
import { useHudStore } from '#/state/hudStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';

/**
 * Shows junction outlines while Junctions selection is active.
 */
export function JunctionSelectionOverlay(): ReactElement | null {
    const activeCategory = useHudStore((state) => state.activeCategory);
    const hoveredObject = useHudStore((state) => state.hoveredObject);
    const selectedObject = useHudStore((state) => state.selectedObject);
    const network = useRoadEditorStore((state) => state.network);
    const isActive: boolean = activeCategory === 'junctions';
    // Hover changes re-render this overlay often; the junction layout and the
    // outline points only change with the network.
    const outlines: readonly JunctionOutline[] = useMemo(
        () => (isActive ? createJunctionOutlines(network) : []),
        [isActive, network],
    );

    if (!isActive) {
        return null;
    }

    return (
        <group>
            {outlines.map((junction) => {
                const isSelected: boolean =
                    selectedObject?.kind === 'junction' &&
                    selectedObject.id === junction.nodeId;
                const isHovered: boolean =
                    hoveredObject?.kind === 'junction' &&
                    hoveredObject.id === junction.nodeId;

                return (
                    <Line
                        key={junction.nodeId}
                        color={
                            isSelected || isHovered
                                ? sceneColors.laneHover
                                : sceneColors.roadAngleSnap
                        }
                        lineWidth={isSelected ? 4 : isHovered ? 3 : 1.5}
                        points={junction.points}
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
