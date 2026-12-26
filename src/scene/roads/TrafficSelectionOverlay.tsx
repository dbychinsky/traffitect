import { Line } from '@react-three/drei';
import { useMemo, type ReactElement } from 'react';
import type { RoadRenderLayout } from '#/roads/roadGeometry';
import { useTrafficInspection } from '#/scene/input/useTrafficInspection';
import { createTrafficSelectionOutline } from '#/scene/roads/trafficSelectionOutline';
import { sceneColors } from '#/shared/theme/colors';
import {
    getInspectedTrafficObject,
    useHudStore,
    type TrafficObjectSelection,
} from '#/state/hudStore';
import type { TrafficElementReference } from '#/traffic/analytics/trafficMetrics';
import type { LaneGraph } from '#/traffic/lanes/laneGraph';

interface TrafficSelectionOverlayProps {
    readonly graph: LaneGraph;
    readonly layout: RoadRenderLayout;
}

/**
 * Outlines the road or intersection whose traffic statistics are shown, and
 * the one under the pointer.
 */
export function TrafficSelectionOverlay({
    graph,
    layout,
}: TrafficSelectionOverlayProps): ReactElement {
    const isInspecting: boolean = useTrafficInspection();
    const selected = useHudStore(getInspectedTrafficObject);
    const element = useHudStore((state) => state.selectedTrafficElement);
    const hovered = useHudStore((state) => state.hoveredObject);
    // The Junctions category draws its own outlines.
    const isJunctionEditing: boolean = useHudStore(
        (state) => state.activeCategory === 'junctions',
    );

    return (
        <>
            {selected === null || isJunctionEditing ? null : (
                <TrafficOutline
                    element={element}
                    graph={graph}
                    layout={layout}
                    lineWidth={4}
                    selection={selected}
                />
            )}
            {isInspecting &&
            (hovered?.kind === 'road' || hovered?.kind === 'junction') &&
            hovered.id !== selected?.id ? (
                <TrafficOutline
                    element={null}
                    graph={graph}
                    layout={layout}
                    lineWidth={2}
                    selection={hovered}
                />
            ) : null}
        </>
    );
}

function TrafficOutline({
    element,
    graph,
    layout,
    lineWidth,
    selection,
}: TrafficSelectionOverlayProps & {
    readonly element: TrafficElementReference | null;
    readonly lineWidth: number;
    readonly selection: TrafficObjectSelection;
}): ReactElement | null {
    const points = useMemo(
        () =>
            createTrafficSelectionOutline(
                layout,
                graph.lanes,
                selection,
                element,
            ),
        [element, graph, layout, selection],
    );

    return points === null ? null : (
        <Line
            color={sceneColors.laneHover}
            depthTest={false}
            depthWrite={false}
            lineWidth={lineWidth}
            points={points}
            raycast={() => null}
            transparent
        />
    );
}
