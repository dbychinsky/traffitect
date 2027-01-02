import { describe, expect, it } from 'vitest';
import { NEW_TOWN } from '#/gameplay/newTown';
import { toMapPoint } from '#/roadService/mapPose';
import { LOCAL_BUSINESS_KINDS } from '#/scenery/localBusinessLayout';
import { resolveLandscape } from '#/scenery/landscape';
import type { SceneryObject } from '#/scenery/scenery';
import {
    getSiteGround,
    getUsedAreas,
    getUsedPolygons,
} from '#/scenery/siteGround';
import { getPlantedAreas } from '#/scenery/sitePlanting';
import { createFrontCheck, plantLawns, plantRows } from '#/scenery/streetRows';

const { initialNetwork, initialScenery } = NEW_TOWN;

function collect(scenery: readonly SceneryObject[]): readonly SceneryObject[] {
    const plants: SceneryObject[] = [];
    plantRows(scenery, (object) => {
        plants.push(object);
        return true;
    });

    return plants;
}

describe('plantRows', () => {
    it('leaves a site without neighbours to the general greenery', () => {
        const [pharmacy] = initialScenery.filter(
            ({ kind }) => kind === 'pharmacy',
        );

        expect(collect([pharmacy])).toEqual([]);
    });

    it('puts one hedge midway between two neighbours', () => {
        const sites = initialScenery.filter(({ id }) =>
            ['pharmacy-1', 'hardware-store-1'].includes(id),
        );
        const xs = sites.map((site) =>
            getUsedPolygons(site)
                .flat()
                .map(({ x }) => x),
        );
        const middle = (Math.min(...xs[0]) + Math.max(...xs[1])) / 2;
        const between = collect(sites).filter(
            ({ kind, position }) =>
                kind === 'hedge' && Math.abs(position.x - middle) < 0.6,
        );

        expect(between.length).toBeGreaterThan(5);
        expect(new Set(between.map(({ position }) => position.x)).size).toBe(1);
        expect(between[0].position.x).toBeCloseTo(middle, 1);
    });

    it('frames every business of Main Street with hedges and trees', () => {
        const plants = resolveLandscape(initialScenery, initialNetwork);
        const hedges = plants.filter(({ kind }) => kind === 'hedge');

        for (const site of initialScenery.filter(({ kind }) =>
            (LOCAL_BUSINESS_KINDS as readonly string[]).includes(kind),
        )) {
            expect(
                hedges.filter(
                    ({ position }) =>
                        Math.abs(position.x - site.position.x) < 6 &&
                        Math.sign(position.z) === Math.sign(site.position.z),
                ).length,
                site.id,
            ).toBeGreaterThan(3);
        }
    });
});

describe('plantLawns', () => {
    it('plants trees on both sides of every driveway of Main Street', () => {
        const trees = resolveLandscape(initialScenery, initialNetwork).filter(
            ({ kind }) => kind.endsWith('-tree'),
        );

        for (const driveway of initialScenery.filter(({ id }) =>
            id.startsWith('apron-'),
        )) {
            for (const side of [-1, 1]) {
                expect(
                    trees.some(({ position }) => {
                        const along = side * (position.x - driveway.position.x);

                        return (
                            along > 0.6 &&
                            along < 2 &&
                            Math.abs(position.z - driveway.position.z) < 1.2
                        );
                    }),
                    `${driveway.id}:${side}`,
                ).toBe(true);
            }
        }
    });

    it('keeps street trees away from the fronts of shops', () => {
        const isBeforeFront = createFrontCheck(initialScenery);
        const streetTrees = resolveLandscape(
            initialScenery,
            initialNetwork,
        ).filter(
            ({ id, kind }) =>
                id.startsWith('street:') && kind.endsWith('-tree'),
        );

        expect(streetTrees.length).toBeGreaterThan(5);
        for (const { id, position } of streetTrees) {
            expect(isBeforeFront(position), id).toBe(false);
        }
    });

    it('protects the front of a shop, but not its ends or its back', () => {
        const shop: SceneryObject = {
            id: 'shop',
            kind: 'hardware-store',
            position: { x: 10, z: 20 },
            rotationRadians: Math.PI,
            variant: 0,
        };
        const isBeforeFront = createFrontCheck([shop]);

        expect(isBeforeFront(toMapPoint(shop, 1, -3))).toBe(true);
        expect(isBeforeFront(toMapPoint(shop, -1.5, -3))).toBe(false);
        expect(isBeforeFront(toMapPoint(shop, 1, 3))).toBe(false);
        expect(isBeforeFront(toMapPoint(shop, 1, -8))).toBe(false);
    });

    it('plants a shrub only beside a tree', () => {
        const plants: SceneryObject[] = [];
        plantLawns(initialScenery, (object, item) => {
            if (item === 'lawn-tree') return false;
            plants.push(object);
            return true;
        });

        expect(plants).toEqual([]);
    });
});

describe('site planting', () => {
    it.each(
        LOCAL_BUSINESS_KINDS.flatMap((kind) =>
            [0, 1].map((variant) => [kind, variant] as const),
        ),
    )('keeps the neighbours of a %s clear of it', (kind, variant) => {
        const object: SceneryObject = {
            id: 'site',
            kind,
            position: { x: 0, z: 0 },
            rotationRadians: 0,
            variant,
        };
        const areas = getUsedAreas(object);
        const xs = areas.flatMap(({ left, right }) => [
            toMapPoint(object, left, 0).x,
            toMapPoint(object, right, 0).x,
        ]);

        expect(Math.min(...xs)).toBeGreaterThan(-4.5);
        expect(Math.max(...xs)).toBeLessThan(4.5);
    });
});

describe('planted areas', () => {
    it.each([
        ['family-restaurant', 0],
        ['family-restaurant', 1],
        ['grocery-store', 0],
        ['hardware-store', 0],
        ['local-shops', 0],
        ['pharmacy', 0],
        ['department-store', 0],
    ] as const)('stay off the asphalt of a %s %s', (kind, variant) => {
        const { asphalt, planting } = getSiteGround(kind, variant);
        const overlaps = getPlantedAreas(planting).filter((plant) =>
            asphalt.some(
                (area) =>
                    plant.left < area.right - 0.08 &&
                    plant.right > area.left + 0.08 &&
                    plant.front < area.back - 0.08 &&
                    plant.back > area.front + 0.08,
            ),
        );

        expect(overlaps).toEqual([]);
    });
});
