import { describe, expect, it } from 'vitest';
import { NORTH_VILLAGE } from '#/test/fixtures/northVillage';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { createJunctionOutlines } from '#/scene/roads/junctionOutlines';

describe('createJunctionOutlines', () => {
    it('skips nodes that only join two roads', () => {
        const network = NORTH_VILLAGE.initialNetwork;
        const joins = createRoadRenderLayout(network).junctions.filter(
            (junction) => junction.points.length === 0,
        );
        const outlines = createJunctionOutlines(network);

        expect(joins.length).toBeGreaterThan(0);
        expect(outlines.length).toBeGreaterThan(0);
        for (const outline of outlines) {
            expect(joins.map((join) => join.nodeId)).not.toContain(
                outline.nodeId,
            );
            expect(outline.points.length).toBeGreaterThan(3);
            expect(outline.points.at(-1)).toEqual(outline.points[0]);
        }
    });
});
