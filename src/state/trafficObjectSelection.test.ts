import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PERPENDICULAR_T_JUNCTION_NETWORK } from '#/roads/junctionRounding.fixture';
import type { RoadNetwork } from '#/roads/network';
import {
    getInspectedTrafficObject,
    useHudStore,
    type HudObjectSelection,
} from '#/state/hudStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { watchRemovedTrafficObjects } from '#/state/trafficObjectSelection';

const NETWORK: RoadNetwork = PERPENDICULAR_T_JUNCTION_NETWORK;
const ROAD: HudObjectSelection = {
    category: 'roads',
    id: 'side-north',
    kind: 'road',
    point: { x: 0, z: 6 },
};
const JUNCTION: HudObjectSelection = {
    category: 'junctions',
    id: 'junction',
    kind: 'junction',
};

describe('traffic object selection', () => {
    let stopWatching: () => void;

    beforeEach(() => {
        useRoadEditorStore.setState({
            network: NETWORK,
            redoStack: [],
            undoStack: [],
        });
        useHudStore.setState({
            activeCategory: null,
            hoveredObject: null,
            isTrafficFlowVisible: true,
            selectedObject: null,
        });
        stopWatching = watchRemovedTrafficObjects();
    });

    afterEach(() => stopWatching());

    it.each([ROAD, JUNCTION])(
        'keeps a $kind through unrelated edits and drops it on removal',
        (selection) => {
            const { replaceNetwork } = useRoadEditorStore.getState();
            useHudStore.getState().selectObject(selection);

            replaceNetwork(structuredClone(NETWORK));
            expect(useHudStore.getState().selectedObject).toBe(selection);

            replaceNetwork(withoutSideRoad());
            expect(useHudStore.getState().selectedObject).toBeNull();
        },
    );

    it('drops a road when Undo removes it', () => {
        useRoadEditorStore.setState({ network: withoutSideRoad() });
        useRoadEditorStore.getState().replaceNetwork(NETWORK);
        useHudStore.getState().selectObject(ROAD);

        useRoadEditorStore.getState().undo();

        expect(useHudStore.getState().selectedObject).toBeNull();
    });

    it('drops a road when another map reuses its identifier', () => {
        useHudStore.getState().selectObject(ROAD);
        useRoadEditorStore.getState().replaceNetwork({
            ...NETWORK,
            nodes: NETWORK.nodes.map((node) => ({
                ...node,
                point: { x: node.point.x + 1, z: node.point.z },
            })),
        });

        expect(useHudStore.getState().selectedObject).toBeNull();
    });

    it('ends the inspection with the overlay but keeps an editor selection', () => {
        const { selectObject, toggleTrafficFlow } = useHudStore.getState();
        selectObject(JUNCTION);
        expect(getInspectedTrafficObject(useHudStore.getState())).toBe(
            JUNCTION,
        );
        toggleTrafficFlow();
        expect(useHudStore.getState().selectedObject).toBeNull();

        useHudStore.setState({
            activeCategory: 'junctions',
            isTrafficFlowVisible: true,
            selectedObject: JUNCTION,
        });
        toggleTrafficFlow();
        expect(useHudStore.getState().selectedObject).toBe(JUNCTION);
        expect(getInspectedTrafficObject(useHudStore.getState())).toBeNull();
    });
});

function withoutSideRoad(): RoadNetwork {
    return {
        ...NETWORK,
        segments: NETWORK.segments.filter(({ id }) => id !== ROAD.id),
    };
}
