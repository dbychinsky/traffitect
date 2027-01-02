import { describe, expect, it } from 'vitest';
import {
    DETACHED_HOUSE_DEPTH,
    DETACHED_HOUSE_VARIANT_COUNT,
    DETACHED_HOUSE_WIDTH,
    getDetachedHouseSite,
} from '#/scenery/detachedHouseLayout';
import { getPlantedAreas } from '#/scenery/sitePlanting';
import type { SiteArea } from '#/scenery/siteArea';
import { VEHICLE_TYPES } from '#/traffic/vehicles/vehicleTypes';

const VARIANTS: readonly number[] = Array.from(
    { length: DETACHED_HOUSE_VARIANT_COUNT },
    (_, variant) => variant,
);
/** Room beside each car for its doors. */
const DOOR_GAP: number = 0.1;

const doAreasOverlap = (first: SiteArea, second: SiteArea): boolean =>
    first.left < second.right &&
    second.left < first.right &&
    first.front < second.back &&
    second.front < first.back;

/** Lists the built and paved parts of a lot. */
function getParts(variant: number): readonly SiteArea[] {
    const { building, driveway, garage, patio, porch, walk, wing, yard } =
        getDetachedHouseSite(variant);

    return [
        building,
        driveway,
        garage,
        patio,
        porch,
        walk,
        wing,
        ...Object.values(yard ?? {}),
    ].filter((part) => part !== undefined);
}

/** Radius of the crown of a grown tree of size 1. */
const CROWN_RADIUS: number = 0.4;

describe('detached house layout', () => {
    it.each(VARIANTS)('has room for two cars on lot %i', (variant) => {
        const { driveway, garage } = getDetachedHouseSite(variant);
        const cars = Object.values(VEHICLE_TYPES).filter(
            ({ category }) => category === 'passenger-car',
        );
        const width: number = Math.max(...cars.map((car) => car.width));
        const length: number = Math.max(...cars.map((car) => car.length));
        const driveWidth: number = driveway.right - driveway.left;
        const driveLength: number = driveway.back - driveway.front;
        const isSideBySide: boolean =
            driveWidth >= 2 * width + 3 * DOOR_GAP &&
            driveLength > length + 0.1;
        // A narrow drive takes the second car behind the first.
        const isInLine: boolean =
            driveWidth >= width + 2 * DOOR_GAP &&
            driveLength > 2 * length + 0.3;

        expect(isSideBySide || isInLine).toBe(true);
        // The cars do not stand on the sidewalk, which begins at the lot.
        expect(driveway.front).toBe(-DETACHED_HOUSE_DEPTH / 2);
        if (garage !== undefined) expect(driveway.back).toBe(garage.front);
    });

    it('has mature trees on most newer lots, clear of the house', () => {
        const mature = VARIANTS.slice(4).map((variant) => {
            const { building, planting } = getDetachedHouseSite(variant);
            const trees = planting.trees.filter(({ size = 1 }) => size > 1.3);
            for (const { size = 1, x, z } of trees) {
                const distance: number = Math.hypot(
                    Math.max(building.left - x, 0, x - building.right),
                    Math.max(building.front - z, 0, z - building.back),
                );

                expect(distance).toBeGreaterThan(CROWN_RADIUS * size);
            }

            return trees.length;
        });

        expect(mature.filter((count) => count > 0)).toHaveLength(6);
    });

    it.each(VARIANTS)('keeps all parts of lot %i apart', (variant) => {
        const { planting } = getDetachedHouseSite(variant);
        const parts: readonly SiteArea[] = getParts(variant);

        parts.forEach((part, index) => {
            expect(Math.max(-part.left, part.right)).toBeLessThanOrEqual(
                DETACHED_HOUSE_WIDTH / 2,
            );
            expect(Math.max(-part.front, part.back)).toBeLessThanOrEqual(
                DETACHED_HOUSE_DEPTH / 2,
            );
            expect(
                parts
                    .slice(index + 1)
                    .filter((other) => doAreasOverlap(part, other)),
            ).toEqual([]);
            expect(
                getPlantedAreas({ ...planting, shrubs: [] }).filter((plant) =>
                    doAreasOverlap(part, plant),
                ),
            ).toEqual([]);
        });
    });

    it('gives the houses of the newer street lots of their own', () => {
        const lots = VARIANTS.slice(4).map(getDetachedHouseSite);
        const garageSides = lots.map(({ garage }) =>
            garage === undefined
                ? 'none'
                : garage.front > 0
                  ? 'detached'
                  : garage.right < 0
                    ? 'street-right'
                    : 'street-left',
        );

        expect(lots).toHaveLength(8);
        expect(new Set(lots).size).toBe(8);
        expect(new Set(garageSides).size).toBe(4);
    });
});
