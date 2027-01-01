import { createPavementWordMarking } from '#/roads/markings/pavementWordMarking';
import { describe, expect, it } from 'vitest';
import { type RoadMarking } from '#/roads/markings/roadMarkings';
import { getRoadMarkingStandard } from '#/roads/markings/roadMarkingStandards';
import { getStandaloneRoadMarkings } from '#/scene/roads/roadNetworkSceneHelpers';

describe('getStandaloneRoadMarkings', () => {
    const word: RoadMarking = createPavementWordMarking({
        id: 'pavement-word:west-road',
        layout: { length: 1, polygons: [], width: 1 },
        pose: { center: { x: 0, z: 0 }, direction: { x: 1, z: 0 } },
        templateId: 'SLOW',
    });
    const stopLine: RoadMarking = {
        color: 'white',
        id: 'stop',
        kind: 'stop-line',
        parent: { id: 'center|west-road', type: 'approach' },
        path: {
            endDistance: 1,
            points: [
                { x: 0, z: 0 },
                { x: 1, z: 0 },
            ],
            startDistance: 0,
        },
        role: 'traffic-control',
        width: 0.1,
    };

    it('contains words, because no road section draws them', () => {
        expect(select([word], [])).toEqual([word]);
    });

    it('leaves out the stop lines of junctions with traffic lights', () => {
        expect(select([stopLine], [])).toEqual([stopLine]);
        expect(select([stopLine], ['center'])).toEqual([]);
    });

    function select(
        markings: readonly RoadMarking[],
        signalizedNodeIds: readonly string[],
    ): readonly RoadMarking[] {
        return getStandaloneRoadMarkings(
            { markings, standard: getRoadMarkingStandard('US') },
            new Set(signalizedNodeIds),
        );
    }
});
