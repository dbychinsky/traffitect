import { describe, expect, it } from 'vitest';
import {
    FIRE_YARD_BOUNDS,
    FIRE_YARD_ISLAND_DEPTH,
    FIRE_YARD_ISLAND_WIDTH,
    FIRE_YARD_SIDE_SPACES,
    FIRE_YARD_SPACE_WIDTH,
    FIRE_YARD_STREET_SPACES_X,
} from '#/scenery/fireStationLayout';

describe('fire station planting island', () => {
    it('replaces two street spaces without overlapping the remaining spaces', () => {
        expect(FIRE_YARD_STREET_SPACES_X).toHaveLength(4);
        expect(
            FIRE_YARD_STREET_SPACES_X[0] - FIRE_YARD_SPACE_WIDTH / 2,
        ).toBeCloseTo(FIRE_YARD_BOUNDS.left + FIRE_YARD_ISLAND_WIDTH);
        const lastSideSpace = FIRE_YARD_SIDE_SPACES.at(-1);
        expect(lastSideSpace).toBeDefined();
        if (lastSideSpace === undefined) return;
        expect(FIRE_YARD_BOUNDS.front + FIRE_YARD_ISLAND_DEPTH).toBeLessThan(
            lastSideSpace.z - FIRE_YARD_SPACE_WIDTH / 2,
        );
    });
});
