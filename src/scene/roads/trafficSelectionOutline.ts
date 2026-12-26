import { offsetRoadPath } from '#/roads/markings/roadMarkingPathGeometry';
import type { RoadPoint } from '#/roads/model';
import type { RoadRenderLayout } from '#/roads/roadGeometry';
import { createOutlinePoints } from '#/scene/roads/junctionOutlines';
import type { TrafficObjectSelection } from '#/state/hudStore';
import { createRoadDirectionId } from '#/traffic/analytics/directionFlow';
import type { TrafficElementReference } from '#/traffic/analytics/trafficMetrics';
import type { Lane } from '#/traffic/lanes/laneGraph';

/**
 * Creates the closed outline of an intersection, a road, or the part of a road
 * whose statistics are shown.
 */
export function createTrafficSelectionOutline(
    layout: RoadRenderLayout,
    lanes: readonly Lane[],
    selection: TrafficObjectSelection,
    element: TrafficElementReference | null,
): readonly [number, number, number][] | null {
    if (selection.kind === 'junction') {
        const junction = layout.junctions.find(
            ({ nodeId, points }) =>
                nodeId === selection.id && points.length > 0,
        );
        return junction === undefined
            ? null
            : createOutlinePoints(junction.points);
    }

    const roadLanes: readonly Lane[] = lanes.filter(
        (lane) => lane.segmentId === selection.id,
    );
    const selectedLanes: readonly Lane[] = roadLanes.filter(
        (lane) =>
            element === null ||
            element.id === lane.id ||
            element.id ===
                createRoadDirectionId(lane.segmentId, lane.direction),
    );
    return createLaneGroupOutline(
        selectedLanes.length === 0 ? roadLanes : selectedLanes,
    );
}

/**
 * Surrounds neighbouring lanes along their outermost edges.
 */
function createLaneGroupOutline(
    lanes: readonly Lane[],
): readonly [number, number, number][] | null {
    const forward: readonly Lane[] = sortFromOutside(lanes, 'forward');
    const backward: readonly Lane[] = sortFromOutside(lanes, 'backward');
    const [first, second] =
        forward.length === 0 ? [backward, forward] : [forward, backward];
    if (first.length === 0) return null;

    const outerEdge: readonly RoadPoint[] = createEdge(first[0], 1);
    // Opposite lanes already run back toward the start of the outline.
    const returnEdge: readonly RoadPoint[] =
        second.length === 0
            ? [...createEdge(first[first.length - 1], -1)].reverse()
            : createEdge(second[0], 1);

    return createOutlinePoints([...outerEdge, ...returnEdge]);
}

function sortFromOutside(
    lanes: readonly Lane[],
    direction: Lane['direction'],
): readonly Lane[] {
    return lanes
        .filter((lane) => lane.direction === direction)
        .sort((left, right) => left.index - right.index);
}

/** Offsets a lane edge; the outer side is on the right of travel. */
function createEdge(lane: Lane, side: -1 | 1): readonly RoadPoint[] {
    return offsetRoadPath(lane.centerline, (side * lane.width) / 2);
}
