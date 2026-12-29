import { describe, expect, it } from 'vitest';
import { resolveParkingPlaces } from '#/scenery/parking';
import {
    getSceneryPolygon,
    type SceneryKind,
    type SceneryObject,
} from '#/scenery/scenery';

describe('resolveParkingPlaces', () => {
    it('gives a driveway one or two spaces in front of the house', () => {
        const places = resolveParkingPlaces([
            createObject('single', 'home-driveway', 0, 0),
            createObject('double', 'home-driveway', 5, 1),
            createObject('house', 'cottage', 10, 0),
        ]);

        expect([...places.keys()]).toEqual(['single', 'double']);
        expect(places.get('single')?.spaces).toHaveLength(1);
        expect(places.get('double')?.spaces).toHaveLength(2);
    });

    it('lets the entrance look from the road to the spaces', () => {
        for (const rotationRadians of [0, 1, Math.PI, -Math.PI / 2]) {
            const place = resolveParkingPlaces([
                {
                    ...createObject('home', 'home-driveway', 3, 0),
                    rotationRadians,
                },
            ]).get('home');
            const space = place?.spaces[0];
            if (place === undefined || space === undefined) {
                throw new Error('The driveway must have a space.');
            }
            const { headingRadians, position } = place.entrance;

            expect(
                (space.pose.position.x - position.x) *
                    Math.cos(headingRadians) +
                    (space.pose.position.z - position.z) *
                        Math.sin(headingRadians),
            ).toBeGreaterThan(0.5);
            expect(space.pose.headingRadians).toBeCloseTo(headingRadians);
        }
    });

    it('offers only an empty lot with an entrance', () => {
        const entrance = createObject('entrance', 'parking-entrance', 3.72, 0);
        const rotated = { ...entrance, rotationRadians: -Math.PI / 2 };

        expect(
            resolveParkingPlaces([
                createObject('lot', 'parking-lot', 0, 2),
                rotated,
            ]).get('lot')?.spaces,
        ).toHaveLength(18);
        expect(
            resolveParkingPlaces([
                createObject('full', 'parking-lot', 0, 0),
                rotated,
            ]).size,
        ).toBe(0);
        expect(
            resolveParkingPlaces([createObject('lot', 'parking-lot', 0, 2)])
                .size,
        ).toBe(0);
    });

    it('keeps the spaces of a lot inside its outline', () => {
        const lot = createObject('lot', 'parking-lot', 0, 2);
        const outline = getSceneryPolygon(lot);
        const place = resolveParkingPlaces([
            lot,
            {
                ...createObject('entrance', 'parking-entrance', 3.72, 0),
                rotationRadians: -Math.PI / 2,
            },
        ]).get('lot');

        for (const { pose } of place?.spaces ?? []) {
            expect(Math.abs(pose.position.x)).toBeLessThan(
                Math.max(...outline.map(({ x }) => x)),
            );
            expect(Math.abs(pose.position.z)).toBeLessThan(
                Math.max(...outline.map(({ z }) => z)),
            );
        }
    });
});

function createObject(
    id: string,
    kind: SceneryKind,
    x: number,
    variant: number,
): SceneryObject {
    return { id, kind, position: { x, z: 0 }, rotationRadians: 0, variant };
}
