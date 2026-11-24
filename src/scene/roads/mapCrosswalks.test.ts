import { describe, expect, it } from 'vitest';
import { PERPENDICULAR_T_JUNCTION_NETWORK } from '#/roads/junctionRounding.fixture';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import {
    buildMapCrosswalks,
    createCrossingStops,
} from '#/scene/roads/mapCrosswalks';

describe('map crosswalks', () => {
    it('gives traffic a stop position at the road-side edge of every painted crosswalk', () => {
        const crosswalks = buildMapCrosswalks(
            createRoadRenderLayout(PERPENDICULAR_T_JUNCTION_NETWORK),
            buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK),
            DEFAULT_ROAD_MARKING_STANDARD,
        );

        expect(crosswalks.length).toBeGreaterThan(0);
        expect(createCrossingStops(crosswalks)).toEqual(
            crosswalks.map((crosswalk) => ({
                distance: crosswalk.nearEdgeDistance,
                nodeId: crosswalk.approach.nodeId,
                segmentId: crosswalk.approach.segmentId,
            })),
        );
    });
});
