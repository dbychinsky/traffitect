import { describe, expect, it } from 'vitest';
import { PERPENDICULAR_T_JUNCTION_NETWORK } from '#/roads/junctionRounding.fixture';
import { setCrosswalkMarkingOverride } from '#/roads/markings/roadMarkingConfiguration';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import { getServedCrosswalks } from '#/roads/markings/servedCrosswalks';
import type { RoadNetwork } from '#/roads/network';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { setRoadSidewalkType } from '#/roads/sidewalkTypes';
import { buildMapCrosswalks } from '#/scene/roads/mapCrosswalks';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';

const TOWN: RoadNetwork = PERPENDICULAR_T_JUNCTION_NETWORK;

const buildCrosswalks = (network: RoadNetwork) =>
    buildMapCrosswalks(
        network,
        createRoadRenderLayout(network),
        buildLaneGraph(network),
        DEFAULT_ROAD_MARKING_STANDARD,
    );

/** Returns the crossed roads that show a crosswalk. */
const getServedRoads = (network: RoadNetwork): readonly string[] =>
    getServedCrosswalks(buildCrosswalks(network), network)
        .map(({ approach }) => approach.segmentId)
        .sort();

const removeSidewalks = (
    network: RoadNetwork,
    ids: readonly string[],
): RoadNetwork =>
    ids.reduce(
        (result, id) => setRoadSidewalkType(result, id, 'none'),
        network,
    );

const ALL: readonly string[] = TOWN.segments.map(({ id }) => id);

describe('served crosswalks', () => {
    it('keeps every crosswalk between sidewalks', () => {
        const crosswalks = buildCrosswalks(TOWN);

        expect(crosswalks.length).toBeGreaterThan(0);
        expect(getServedCrosswalks(crosswalks, TOWN)).toBe(crosswalks);
    });

    it('removes automatic crosswalks without sidewalks', () => {
        const rural = removeSidewalks(TOWN, ALL);

        // Vehicles still stop at the same places.
        expect(buildCrosswalks(rural)).toEqual(buildCrosswalks(TOWN));
        expect(getServedRoads(rural)).toEqual([]);
    });

    it('crosses a road without a sidewalk between two roads with one', () => {
        const side = ALL.find((id) => !id.startsWith('main'))!;

        expect(getServedRoads(removeSidewalks(TOWN, [side]))).toEqual(
            getServedRoads(TOWN),
        );
        expect(
            getServedRoads(removeSidewalks(TOWN, [side, 'main-west'])),
        ).toEqual(['main-east']);
    });

    it('keeps a crosswalk that the player has placed', () => {
        const rural = removeSidewalks(TOWN, ALL);
        const [{ approach }] = buildCrosswalks(rural);
        const custom = setCrosswalkMarkingOverride(rural, approach, 'custom');
        if (custom === null) throw new Error('Expected a crosswalk.');

        expect(getServedRoads(custom)).toEqual([approach.segmentId]);
    });
});
