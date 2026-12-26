import { describe, expect, it } from 'vitest';
import { createRoadStatisticsScopes } from '#/components/Hud/roadStatisticsScopes';

const WEST = { x: -10, z: 0 };
const EAST = { x: 10, z: 0 };

describe('createRoadStatisticsScopes', () => {
    it('lists directions and the lanes of a multi-lane direction', () => {
        const scopes = createRoadStatisticsScopes(
            'road',
            'asymmetric-1-forward-2-backward',
            [WEST, EAST],
        );

        expect(scopes.map(({ element, label }) => [element.id, label])).toEqual(
            [
                ['road', 'Whole road'],
                ['road:forward', 'Eastbound'],
                ['road:backward', 'Westbound'],
                ['road:backward:0', 'Lane 1 (outer)'],
                ['road:backward:1', 'Lane 2 (inner)'],
            ],
        );
    });

    it('lists one direction of a one-way road', () => {
        expect(
            createRoadStatisticsScopes('road', 'one-way-one-lane', [
                { x: 0, z: 10 },
                { x: 0, z: -10 },
            ]).map(({ label }) => label),
        ).toEqual(['Whole road', 'Northbound']);
    });

    it.each([
        [{ x: 5, z: -5 }, 'Northeastbound', 'Southwestbound'],
        [{ x: 5, z: 5 }, 'Southeastbound', 'Northwestbound'],
        [{ x: 0, z: 5 }, 'Southbound', 'Northbound'],
        [{ x: -5, z: 0.1 }, 'Westbound', 'Eastbound'],
    ])('names the directions toward %o', (end, forward, backward) => {
        expect(
            createRoadStatisticsScopes('road', 'two-lane', [
                { x: 0, z: 0 },
                end,
            ]).map(({ label }) => label),
        ).toEqual(['Whole road', forward, backward]);
    });
});
