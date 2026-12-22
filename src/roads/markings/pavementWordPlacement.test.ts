import { describe, expect, it } from 'vitest';
import {
    createPavementWordMarkingId,
    getPavementWordMarkings,
    setPavementWordMarking,
} from '#/roads/markings/roadMarkingConfiguration';
import { isSupportedPavementWordTemplateId } from '#/roads/markings/pavementMarkingCatalog';
import {
    createPavementWordPlacementContext,
    findPavementWordSelection,
    resolvePavementWordPlacements,
} from '#/roads/markings/pavementWordPlacement';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import {
    createRoadNetwork,
    insertRoadSegment,
    type RoadNetwork,
} from '#/roads/network';
import { buildRoadMarkings } from '#/roads/markings/roadMarkings';
import { createRoadMarkingGeometries } from '#/scene/roads/roadRenderGeometry';
import { parseRoadNetworkJson } from '#/persistence/roadNetworkFile';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';

describe('pavement word placement', () => {
    it('selects a valid semantic word position on a lane', () => {
        const network: RoadNetwork = createTestNetwork();
        const context = createPavementWordPlacementContext(
            network,
            createRoadRenderLayout(network),
            DEFAULT_ROAD_MARKING_STANDARD,
            [],
        );
        const lane = context.laneGraph.lanes[0];

        if (lane === undefined) {
            throw new Error('Expected a test lane.');
        }
        const pointerPoint = {
            x: (lane.centerline[0].x + lane.centerline.at(-1)!.x) / 2,
            z: (lane.centerline[0].z + lane.centerline.at(-1)!.z) / 2,
        };

        const selection = findPavementWordSelection(
            context,
            { action: 'place', templateId: 'SLOW' },
            pointerPoint,
        );

        expect(selection?.error).toBeNull();
        expect(selection?.placement?.templateId).toBe('SLOW');

        const stopSelection = findPavementWordSelection(
            context,
            { action: 'place', templateId: 'STOP' },
            pointerPoint,
        );
        expect(stopSelection?.error).toBe('requires-stop-control');
        expect(isSupportedPavementWordTemplateId('SCHOOL')).toBe(false);
        expect(isSupportedPavementWordTemplateId('ONLY')).toBe(true);
    });

    it('resolves persisted words and feeds them into batched marking geometry', () => {
        const network: RoadNetwork = createTestNetwork();
        const context = createPavementWordPlacementContext(
            network,
            createRoadRenderLayout(network),
            DEFAULT_ROAD_MARKING_STANDARD,
            [],
        );
        const lane = context.laneGraph.lanes[0];

        if (lane === undefined) {
            throw new Error('Expected a test lane.');
        }
        const pointerPoint = {
            x: (lane.centerline[0].x + lane.centerline.at(-1)!.x) / 2,
            z: (lane.centerline[0].z + lane.centerline.at(-1)!.z) / 2,
        };

        const id = createPavementWordMarkingId(
            lane.segmentId,
            lane.direction,
            lane.index,
            'SLOW',
            [],
        );
        const selection = findPavementWordSelection(
            context,
            { action: 'place', templateId: 'SLOW' },
            pointerPoint,
        );

        if (selection?.placement === null || selection === null) {
            throw new Error('Expected a valid word selection.');
        }

        const configured = setPavementWordMarking(network, {
            ...selection.marking,
            id,
        });

        if (configured === null) {
            throw new Error('Expected the word to be persisted.');
        }

        const resolved = resolvePavementWordPlacements({
            ...context,
            network: configured,
        });
        const markings = buildRoadMarkings(createRoadRenderLayout(configured), {
            pavementWordPlacements: resolved,
        }).markings;

        expect(getPavementWordMarkings(configured)).toHaveLength(1);
        expect(parseRoadNetworkJson(JSON.stringify(configured))).toEqual(
            configured,
        );
        expect(buildLaneGraph(configured)).toEqual(buildLaneGraph(network));
        expect(
            markings.some(
                (marking) =>
                    marking.kind === 'pavement-symbol' &&
                    marking.symbol.type === 'word-message',
            ),
        ).toBe(true);
        expect(
            createRoadMarkingGeometries(markings).some(
                (geometry) => geometry.color === 'white',
            ),
        ).toBe(true);
    });

    it('keeps one word on the replacement piece when a segment is split', () => {
        const network: RoadNetwork = createTestNetwork();
        const segment = network.segments[0];

        if (segment === undefined) {
            throw new Error('Expected a test segment.');
        }

        const configured = setPavementWordMarking(network, {
            distanceAlongSegment: 10,
            direction: 'forward',
            id: 'word-to-split',
            laneIndex: 0,
            segmentId: segment.id,
            templateId: 'SLOW',
        });

        if (configured === null) {
            throw new Error('Expected the word to be persisted.');
        }

        const split = insertRoadSegment(
            configured,
            null,
            { x: 10, z: -5 },
            null,
            { x: 10, z: 5 },
            'two-lane',
        );

        if (!split.success) {
            throw new Error(split.error);
        }

        const words = getPavementWordMarkings(split.network);
        const wordSegment = split.network.segments.find(
            (candidate) => candidate.id === words[0]?.segmentId,
        );

        expect(words).toHaveLength(1);
        expect(wordSegment).toBeDefined();
        expect(words[0]?.distanceAlongSegment).toBeGreaterThanOrEqual(0);
    });
});

function createTestNetwork(): RoadNetwork {
    const result = insertRoadSegment(
        createRoadNetwork(),
        null,
        { x: 0, z: 0 },
        null,
        { x: 20, z: 0 },
        'two-lane',
    );

    if (!result.success) {
        throw new Error(result.error);
    }

    return result.network;
}
