import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_MAP_SETTINGS } from '#/config/regions/regionConfig';
import {
    setSegmentCrosswalkMarking,
    type SegmentCrosswalkMarking,
} from '#/roads/markings/roadMarkingConfiguration';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import type { RoadNetwork } from '#/roads/network';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { findNearestCrosswalkApproach } from './crosswalkPlacement';

describe('segment crosswalk placement', () => {
    beforeEach(() => {
        useRoadEditorStore.setState({
            crosswalkEditMode: null,
            hoveredCrosswalkApproach: null,
            mapSettings: DEFAULT_MAP_SETTINGS,
            redoStack: [],
            selectedSegmentCrosswalkId: null,
            undoStack: [],
        });
    });

    it('moves a selected crossing when the segment has multiple crossings', () => {
        const configured: RoadNetwork = createNetworkWithCrosswalks(5, 15);
        const firstId: string = getSegmentCrosswalks(configured)[0].id;
        useRoadEditorStore.setState({ network: configured });

        const firstSelection = findSelection(configured, { x: 5, z: 0 });
        useRoadEditorStore.getState().selectCrosswalkEditMode('move-crosswalk');
        useRoadEditorStore.getState().editCrosswalk(firstSelection);

        expect(useRoadEditorStore.getState().selectedSegmentCrosswalkId).toBe(
            firstId,
        );

        const targetSelection = findSelection(
            configured,
            { x: 10, z: 0 },
            firstId,
        );
        useRoadEditorStore.getState().editCrosswalk(targetSelection);

        expect(
            getSegmentCrosswalks(useRoadEditorStore.getState().network).map(
                (crosswalk) => crosswalk.distanceAlongSegment,
            ),
        ).toEqual([10, 15]);
        expect(
            useRoadEditorStore.getState().selectedSegmentCrosswalkId,
        ).toBeNull();
    });

    it('selects and removes an invalid persisted crossing', () => {
        const network: RoadNetwork = {
            ...createStraightNetwork(),
            markingConfiguration: {
                crosswalks: [],
                segmentCrosswalks: [
                    {
                        distanceAlongSegment: 100,
                        id: 'crosswalk:segment:main:1',
                        segmentId: 'main',
                    },
                ],
            },
        };
        useRoadEditorStore.setState({ network });

        const selection = findSelection(network, { x: 20, z: 0 });

        expect(selection.isEligible).toBe(false);
        expect(selection.persistedSegmentCrosswalkId).toBe(
            'crosswalk:segment:main:1',
        );

        useRoadEditorStore
            .getState()
            .selectCrosswalkEditMode('remove-crosswalk');
        useRoadEditorStore.getState().editCrosswalk(selection);

        expect(
            useRoadEditorStore.getState().network.markingConfiguration,
        ).toBeUndefined();
    });
});

function createNetworkWithCrosswalks(
    firstDistance: number,
    secondDistance: number,
): RoadNetwork {
    const first: RoadNetwork = requireNetwork(
        setSegmentCrosswalkMarking(
            createStraightNetwork(),
            'main',
            firstDistance,
        ),
    );

    return requireNetwork(
        setSegmentCrosswalkMarking(first, 'main', secondDistance),
    );
}

function findSelection(
    network: RoadNetwork,
    pointerPoint: { readonly x: number; readonly z: number },
    ignoredSegmentCrosswalkId?: string,
) {
    const selection = findNearestCrosswalkApproach(
        network,
        createRoadRenderLayout(network),
        buildLaneGraph(network),
        DEFAULT_ROAD_MARKING_STANDARD,
        'sidewalk',
        pointerPoint,
        ignoredSegmentCrosswalkId,
    );

    if (selection === null) {
        throw new Error('Expected a crosswalk selection.');
    }

    return selection;
}

function getSegmentCrosswalks(
    network: RoadNetwork,
): readonly SegmentCrosswalkMarking[] {
    const crosswalks = network.markingConfiguration?.segmentCrosswalks;

    if (crosswalks === undefined) {
        throw new Error('Expected segment crossings.');
    }

    return crosswalks;
}

function createStraightNetwork(): RoadNetwork {
    return {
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
}

function requireNetwork(network: RoadNetwork | null): RoadNetwork {
    if (network === null) {
        throw new Error('Expected a valid network mutation.');
    }

    return network;
}
