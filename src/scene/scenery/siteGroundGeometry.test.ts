import { describe, expect, it } from 'vitest';
import { findCurbRuns } from '#/scene/scenery/siteGroundGeometry';
import type { SiteArea } from '#/scenery/siteArea';

const LOT: SiteArea = { back: 2, front: 0, left: 0, right: 4 };

describe('findCurbRuns', () => {
    it('surrounds asphalt on open ground', () => {
        const runs = findCurbRuns({
            asphalt: [LOT],
            covered: [],
            entrances: [],
        });

        expect(runs).toHaveLength(4);
        expect(
            runs.reduce((sum, { end, start }) => sum + end - start, 0),
        ).toBeCloseTo(12);
    });

    it('has no curb where asphalt, a walk, or an entrance continues it', () => {
        const runs = findCurbRuns({
            asphalt: [LOT, { back: 1, front: 0, left: 4, right: 5 }],
            covered: [{ back: 3, front: 2, left: 0, right: 4 }],
            entrances: [{ back: 0, front: -1, left: 1, right: 2 }],
        });
        const getEdge = (axis: 'x' | 'z', offset: number) =>
            runs
                .filter((run) => run.axis === axis && run.offset === offset)
                .map(({ end, start }) => [start, end]);

        expect(getEdge('x', 0)).toEqual([
            [0, 1],
            [2, 4],
            [4, 5],
        ]);
        expect(getEdge('x', 2)).toEqual([]);
        // Only the part behind the narrower area stays an edge.
        expect(getEdge('z', 4)).toEqual([[1, 2]]);
    });

    it('surrounds an island between areas of asphalt', () => {
        const runs = findCurbRuns({
            asphalt: [
                { back: 1, front: 0, left: 0, right: 3 },
                { back: 3, front: 2, left: 0, right: 3 },
                { back: 2, front: 1, left: 0, right: 1 },
                { back: 2, front: 1, left: 2, right: 3 },
            ],
            covered: [],
            entrances: [],
        });
        const island = runs.filter(
            ({ end, offset, start }) =>
                start === 1 && end === 2 && [1, 2].includes(offset),
        );

        expect(island).toHaveLength(4);
    });
});
