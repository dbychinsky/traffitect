import { beforeEach, describe, expect, it } from 'vitest';
import { createRoadNetwork } from '#/roads/network';
import { useApproachPriorityStore } from '#/state/approachPriorityStore';
import { useDepotToolStore } from '#/state/depotToolStore';
import { deactivateEditorTools, replaceEditorMap } from '#/state/editorSession';
import { useHudStore } from '#/state/hudStore';
import { useLaneConnectorStore } from '#/state/laneConnectorStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';

describe('editor session', () => {
    beforeEach(() => {
        deactivateEditorTools();
        useHudStore.setState({
            activeCategory: null,
            lastToolByCategory: {},
            selectedObject: null,
            selectedTrafficElement: null,
        });
    });

    it('closes the tool and the selections of the previous map', () => {
        const hud = useHudStore.getState();
        hud.selectTool('junctions', 'approach-priority');
        hud.selectObject({
            category: 'junctions',
            id: 'node-1',
            kind: 'junction',
        });
        useApproachPriorityStore.getState().activate();
        useApproachPriorityStore.getState().selectNode('node-1');
        useApproachPriorityStore.getState().selectApproach('segment-1');
        const network = createRoadNetwork();

        replaceEditorMap(network, [], []);

        expect(useRoadEditorStore.getState().network).toBe(network);
        expect(useHudStore.getState()).toMatchObject({
            activeCategory: null,
            selectedObject: null,
        });
        expect(useApproachPriorityStore.getState()).toMatchObject({
            isActive: false,
            nodeId: null,
            segmentId: null,
        });
    });

    it('deactivates the tools of every store', () => {
        useRoadEditorStore.getState().selectTrafficSignMode('stop');
        useLaneConnectorStore.getState().activate();
        useDepotToolStore.getState().activate('place');

        deactivateEditorTools();

        expect(useRoadEditorStore.getState().trafficSignEditMode).toBeNull();
        expect(useLaneConnectorStore.getState().isActive).toBe(false);
        expect(useDepotToolStore.getState().mode).toBeNull();
    });
});
