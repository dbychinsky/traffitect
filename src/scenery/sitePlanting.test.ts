import { describe, expect, it } from 'vitest';
import {
    BUSINESS_SITES,
    type BusinessSite,
} from '#/scenery/localBusinessLayout';
import { getGroceryGround } from '#/scenery/localBusinessGround';
import type { SiteArea, SitePlant } from '#/scenery/siteArea';
import { getGroceryPlanting } from '#/scenery/sitePlanting';

describe('getGroceryPlanting', () => {
    const site: BusinessSite = BUSINESS_SITES['grocery-store'];
    const centerZ: number = site.centerZ ?? 0;
    const ground = getGroceryGround(site);
    const planting = getGroceryPlanting(ground, centerZ, site.depth);
    const plants: readonly SitePlant[] = [
        ...planting.trees,
        ...planting.shrubs,
        ...(planting.flowers ?? []),
    ];
    const contains = (area: SiteArea, { x, z }: SitePlant): boolean =>
        x > area.left && x < area.right && z > area.front && z < area.back;

    it('keeps the asphalt and the walks free of plants', () => {
        for (const plant of plants) {
            for (const area of [
                ...ground.asphalt,
                ground.walkway,
                ground.path,
            ]) {
                expect(contains(area, plant)).toBe(false);
            }
        }
    });

    it('keeps plants inside the site and out of the street reserve', () => {
        for (const { x, z } of plants) {
            expect(Math.abs(x)).toBeLessThan(site.width / 2);
            expect(z).toBeGreaterThan(centerZ - site.depth / 2);
            expect(z).toBeLessThan(centerZ + site.depth / 2);
        }
    });

    it('mixes grown and young trees and puts flowers into both front beds', () => {
        const grown = planting.trees.filter(({ isSpreading }) => isSpreading);

        expect(grown.length).toBeGreaterThan(0);
        expect(grown.length).toBeLessThan(planting.trees.length);
        expect(planting.beds).toHaveLength(2);
        for (const bed of planting.beds) {
            expect(
                planting.flowers?.some((flower) => contains(bed, flower)),
            ).toBe(true);
        }
    });
});
