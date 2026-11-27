import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_MAP_SETTINGS } from '#/config/regions/regionConfig';
import { PERPENDICULAR_T_JUNCTION_NETWORK } from '#/roads/junctionRounding.fixture';
import { resolveRoadCrosswalks } from '#/roads/markings/roadMarkingResolution';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import type { RoadNetwork } from '#/roads/network';
import { useRoadEditorStore } from '#/state/roadEditorStore';

describe('crosswalk editing', () => {
    beforeEach(() => {
        useRoadEditorStore.setState({
            mapSettings: DEFAULT_MAP_SETTINGS,
            network: PERPENDICULAR_T_JUNCTION_NETWORK,
            undoStack: [],
            redoStack: [],
            crosswalkEditMode: null,
            hoveredCrosswalkApproach: null,
            selectedSegmentCrosswalkId: null,
            trafficSignEditMode: null,
            hoveredTrafficSignApproach: null,
        });
    });

    it('persists removal and restores it through undo and redo', () => {
        const editor = useRoadEditorStore.getState();
        const selection = createSelection();

        editor.selectCrosswalkEditMode('remove-crosswalk');
        editor.editCrosswalk(selection);

        expect(
            useRoadEditorStore.getState().network.markingConfiguration
                ?.crosswalks,
        ).toEqual([
            {
                mode: 'disabled',
                nodeId: selection.nodeId,
                segmentId: selection.segmentId,
            },
        ]);

        editor.undo();
        expect(
            useRoadEditorStore.getState().network.markingConfiguration,
        ).toBeUndefined();

        editor.redo();
        expect(
            useRoadEditorStore.getState().network.markingConfiguration
                ?.crosswalks[0]?.mode,
        ).toBe('disabled');
    });

    it('restores automatic behavior by removing the override', () => {
        const editor = useRoadEditorStore.getState();
        const selection = createSelection();

        editor.selectCrosswalkEditMode('remove-crosswalk');
        editor.editCrosswalk(selection);
        editor.selectCrosswalkEditMode('restore-crosswalk');
        editor.editCrosswalk(selection);

        expect(
            useRoadEditorStore.getState().network.markingConfiguration,
        ).toBeUndefined();
    });

    it('rejects a placement action when the selected road mouth is invalid', () => {
        const editor = useRoadEditorStore.getState();

        editor.selectCrosswalkEditMode('place-crosswalk');
        editor.editCrosswalk({
            crosswalk: null,
            distance: 0,
            isEligible: false,
            kind: 'junction',
            nodeId: 'junction',
            position: { x: 0, z: 0 },
            segmentDistance: null,
            segmentId: 'missing',
        });

        expect(
            useRoadEditorStore.getState().network.markingConfiguration,
        ).toBeUndefined();
        expect(useRoadEditorStore.getState().undoStack).toHaveLength(0);
    });

    it('places, repositions, removes, and restores segment crossings through history', () => {
        const network: RoadNetwork = {
            nodes: [
                { id: 'start', point: { x: 0, z: 0 } },
                { id: 'end', point: { x: 20, z: 0 } },
            ],
            segments: [
                {
                    endNodeId: 'end',
                    id: 'main',
                    profile: 'two-lane',
                    startNodeId: 'start',
                },
            ],
        };
        useRoadEditorStore.setState({ network });
        const editor = useRoadEditorStore.getState();

        editor.selectCrosswalkEditMode('place-crosswalk');
        editor.editCrosswalk({
            crosswalk: null,
            distance: 0,
            isEligible: true,
            kind: 'segment',
            nodeId: '',
            position: { x: 5, z: 0 },
            segmentDistance: 5,
            segmentId: 'main',
        });

        const placed =
            useRoadEditorStore.getState().network.markingConfiguration
                ?.segmentCrosswalks?.[0];
        expect(placed?.distanceAlongSegment).toBe(5);
        const placedCrosswalk = resolveCrosswalks(
            useRoadEditorStore.getState().network,
        )[0];
        if (placedCrosswalk === undefined || placed === undefined) {
            throw new Error('Expected the placed segment crossing.');
        }

        editor.selectCrosswalkEditMode('move-crosswalk');
        editor.editCrosswalk({
            crosswalk: placedCrosswalk,
            distance: 0,
            isEligible: true,
            kind: 'segment',
            nodeId: '',
            persistedSegmentCrosswalkId: placed.id,
            position: { x: 5, z: 0 },
            segmentDistance: 5,
            segmentId: 'main',
        });
        editor.editCrosswalk({
            crosswalk: null,
            distance: 0,
            isEligible: true,
            kind: 'segment',
            nodeId: '',
            position: { x: 12, z: 0 },
            segmentDistance: 12,
            segmentId: 'main',
        });

        expect(
            useRoadEditorStore.getState().network.markingConfiguration
                ?.segmentCrosswalks?.[0]?.distanceAlongSegment,
        ).toBe(12);
        editor.undo();
        expect(
            useRoadEditorStore.getState().network.markingConfiguration
                ?.segmentCrosswalks?.[0]?.distanceAlongSegment,
        ).toBe(5);
        editor.redo();
        expect(
            useRoadEditorStore.getState().network.markingConfiguration
                ?.segmentCrosswalks?.[0]?.distanceAlongSegment,
        ).toBe(12);
    });
});

function createSelection() {
    const network = PERPENDICULAR_T_JUNCTION_NETWORK;
    const crosswalk = resolveRoadCrosswalks(
        network,
        createRoadRenderLayout(network),
        buildLaneGraph(network),
        {
            roadsideTreatment: 'sidewalk',
            standard: DEFAULT_ROAD_MARKING_STANDARD,
        },
    )[0];

    if (crosswalk === undefined) {
        throw new Error('Expected a crosswalk editing fixture.');
    }

    return {
        crosswalk,
        distance: 0,
        isEligible: true,
        kind: 'junction' as const,
        nodeId: crosswalk.approach.nodeId,
        position: crosswalk.center,
        segmentDistance: null,
        segmentId: crosswalk.approach.segmentId,
    };
}

function resolveCrosswalks(network: RoadNetwork) {
    return resolveRoadCrosswalks(
        network,
        createRoadRenderLayout(network),
        buildLaneGraph(network),
        {
            roadsideTreatment: 'sidewalk',
            standard: DEFAULT_ROAD_MARKING_STANDARD,
        },
    );
}
