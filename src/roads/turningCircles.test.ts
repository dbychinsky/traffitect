import { describe, expect, it } from 'vitest';
import { buildRoadMarkings } from '#/roads/markings/roadMarkings';
import { insertRoadSegment, type RoadNetwork } from '#/roads/network';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { doesCircleIntersectRenderedPavement } from '#/roads/roadPavement';
import { findTurningCircles } from '#/roads/turningCircles';
import { createExteriorPavementContours } from '#/scene/roads/roadsideRenderGeometry';
import { createTurningCircleNetwork } from '#/test/fixtures/turningCircleNetwork';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';

const network: RoadNetwork = createTurningCircleNetwork();
const island: RoadNetwork = {
    ...network,
    segments: network.segments.map((segment) => ({
        ...segment,
        isTurningCircle: undefined,
    })),
};

describe('turning circles', () => {
    it('finds a complete ring and ignores an incomplete one', () => {
        const [circle, ...others] = findTurningCircles(network);

        expect(others).toEqual([]);
        expect(circle.segmentIds.size).toBe(5);
        expect(circle.nodeIds.size).toBe(5);
        expect(findTurningCircles(island)).toEqual([]);
        expect(
            findTurningCircles({
                ...network,
                segments: network.segments.filter(({ id }) => id !== 'ring-2'),
            }),
        ).toEqual([]);
    });

    it('paves the middle and keeps one outer contour', () => {
        const isMiddlePaved = (current: RoadNetwork): boolean =>
            doesCircleIntersectRenderedPavement(
                createRoadRenderLayout(current),
                { x: 0, z: 0 },
                0.1,
            );

        expect(isMiddlePaved(network)).toBe(true);
        expect(isMiddlePaved(island)).toBe(false);
        expect(
            createExteriorPavementContours(createRoadRenderLayout(network)),
        ).toHaveLength(1);
    });

    it('has markings on the street but not in the circle', () => {
        const getParentIds = (current: RoadNetwork): ReadonlySet<string> =>
            new Set(
                buildRoadMarkings(createRoadRenderLayout(current), {
                    laneGraph: buildLaneGraph(current),
                    standardId: 'US',
                }).markings.map(({ parent }) => parent.id),
            );

        expect([...getParentIds(network)]).toEqual(['street']);
        expect(getParentIds(island).size).toBeGreaterThan(1);
    });

    it('stays a circle after a new road divides a segment', () => {
        const result = insertRoadSegment(
            network,
            null,
            { x: 0, z: 0 },
            null,
            { x: 12, z: 0 },
            'two-lane',
        );
        if (!result.success) throw new Error(result.error);
        const [circle] = findTurningCircles(result.network);

        expect(result.network.segments.length).toBeGreaterThan(7);
        expect(circle.segmentIds.size).toBe(6);
    });
});
