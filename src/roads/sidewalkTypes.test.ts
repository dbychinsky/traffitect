import { describe, expect, it } from 'vitest';
import { NEW_TOWN } from '#/gameplay/newTown';
import {
    createRoadNetwork,
    insertRoadSegment,
    type RoadNetwork,
} from '#/roads/network';
import {
    getRoadSidewalkType,
    getSharedSidewalkType,
    setRoadSidewalkType,
    SIDEWALK_TYPES,
} from '#/roads/sidewalkTypes';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';

const TOWN: RoadNetwork = NEW_TOWN.initialNetwork;

describe('sidewalk types', () => {
    it('gives a road an urban sidewalk and a highway none', () => {
        expect(getRoadSidewalkType({ profile: 'two-lane' })).toBe('urban');
        expect(
            getRoadSidewalkType({
                profile: 'highway',
                sidewalkType: 'residential',
            }),
        ).toBe('none');
    });

    it.each(SIDEWALK_TYPES)('keeps lanes and routes with type %s', (type) => {
        const changed = TOWN.segments.reduce(
            (network, { id }) => setRoadSidewalkType(network, id, type),
            TOWN,
        );

        expect(changed.nodes).toBe(TOWN.nodes);
        expect(buildLaneGraph(changed)).toEqual(buildLaneGraph(TOWN));
    });

    it('does not store the default and returns to the original road', () => {
        const residential = setRoadSidewalkType(TOWN, 'main-3', 'residential');

        expect(setRoadSidewalkType(residential, 'main-3', 'urban')).toEqual(
            TOWN,
        );
        expect(setRoadSidewalkType(TOWN, 'main-3', 'urban')).toBe(TOWN);
        expect(setRoadSidewalkType(TOWN, 'highway-south-1', 'urban')).toBe(
            TOWN,
        );
    });

    it('keeps the type of a road that another road divides', () => {
        const street = insertRoadSegment(
            createRoadNetwork(),
            null,
            { x: -10, z: 0 },
            null,
            { x: 10, z: 0 },
            'two-lane',
            'residential',
        );
        if (!street.success) throw new Error(street.error);
        const crossed = insertRoadSegment(
            street.network,
            null,
            { x: 0, z: -10 },
            null,
            { x: 0, z: 10 },
            'two-lane',
        );
        if (!crossed.success) throw new Error(crossed.error);

        expect(
            crossed.network.segments
                .map(({ sidewalkType }) => sidewalkType ?? 'default')
                .sort(),
        ).toEqual(['default', 'default', 'residential', 'residential']);
    });

    it('gives the sidewalk beside the asphalt priority at a shared corner', () => {
        expect(getSharedSidewalkType(['residential', 'urban'])).toBe('urban');
        expect(getSharedSidewalkType(['none', 'residential'])).toBe(
            'residential',
        );
        expect(getSharedSidewalkType(['none', 'none'])).toBe('none');
    });
});
