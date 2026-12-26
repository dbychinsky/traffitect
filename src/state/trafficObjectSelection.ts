import type { RoadPoint } from '#/roads/model';
import {
    resolveRoadSegmentPoints,
    type RoadNetwork,
    type RoadSegment,
} from '#/roads/network';
import {
    useHudStore,
    type HudObjectSelection,
    type TrafficObjectSelection,
} from '#/state/hudStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';

const MINIMUM_INTERSECTION_ROADS: number = 3;

/**
 * Clears the selection when its road or intersection leaves the network.
 *
 * It covers demolition, splits, Undo, imports, and mode changes, because all
 * of them replace the network. Returns the function that stops watching.
 */
export function watchRemovedTrafficObjects(): () => void {
    return useRoadEditorStore.subscribe((state, previousState) => {
        if (state.network === previousState.network) return;

        const { clearSelectedObject, hoveredObject, selectedObject } =
            useHudStore.getState();
        if (
            [hoveredObject, selectedObject].some(
                (selection) =>
                    isTrafficObject(selection) &&
                    !isSameTrafficObject(
                        previousState.network,
                        state.network,
                        selection,
                    ),
            )
        ) {
            clearSelectedObject();
        }
    });
}

/**
 * Tests whether a selection still means the same object after an edit.
 *
 * Another map can reuse an identifier, so the position must match too.
 */
export function isSameTrafficObject(
    previousNetwork: RoadNetwork,
    network: RoadNetwork,
    { id, kind }: TrafficObjectSelection,
): boolean {
    const [before, after] = [previousNetwork, network].map((candidate) =>
        kind === 'road'
            ? getRoadPosition(candidate, id)
            : getIntersectionPosition(candidate, id),
    );

    return (
        after !== null &&
        before?.length === after.length &&
        after.every(
            (point, index) =>
                point.x === before[index].x && point.z === before[index].z,
        )
    );
}

function isTrafficObject(
    selection: HudObjectSelection | null,
): selection is TrafficObjectSelection {
    return selection?.kind === 'road' || selection?.kind === 'junction';
}

function getRoadPosition(
    network: RoadNetwork,
    segmentId: string,
): readonly RoadPoint[] | null {
    const segment: RoadSegment | undefined = network.segments.find(
        (candidate) => candidate.id === segmentId,
    );

    return segment === undefined
        ? null
        : resolveRoadSegmentPoints(network, segment);
}

function getIntersectionPosition(
    network: RoadNetwork,
    nodeId: string,
): readonly RoadPoint[] | null {
    const roadCount: number = network.segments.filter(
        ({ endNodeId, startNodeId }) =>
            startNodeId === nodeId || endNodeId === nodeId,
    ).length;
    const point: RoadPoint | undefined = network.nodes.find(
        (node) => node.id === nodeId,
    )?.point;

    return point === undefined || roadCount < MINIMUM_INTERSECTION_ROADS
        ? null
        : [point];
}
