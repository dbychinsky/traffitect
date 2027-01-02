import { describe, expect, it } from 'vitest';
import {
    DETACHED_HOUSE_DEPTH,
    DETACHED_HOUSE_WIDTH,
    getDetachedHouseSite,
} from '#/scenery/detachedHouseLayout';
import { getPlantedAreas } from '#/scenery/sitePlanting';
import type { SiteArea } from '#/scenery/siteArea';
import { VEHICLE_TYPES } from '#/traffic/vehicles/vehicleTypes';

const VARIANTS: readonly number[] = [0, 1];
/** Room beside each car for its doors. */
const DOOR_GAP: number = 0.1;

const doAreasOverlap = (first: SiteArea, second: SiteArea): boolean =>
    first.left < second.right &&
    second.left < first.right &&
    first.front < second.back &&
    second.front < first.back;

describe('detached house layout', () => {
    it.each(VARIANTS)('has room for two cars before garage %i', (variant) => {
        const { driveway, garage } = getDetachedHouseSite(variant);
        const cars = Object.values(VEHICLE_TYPES).filter(
            ({ category }) => category === 'passenger-car',
        );
        const width: number = Math.max(...cars.map((car) => car.width));
        const length: number = Math.max(...cars.map((car) => car.length));

        expect(driveway.right - driveway.left).toBeGreaterThanOrEqual(
            2 * width + 3 * DOOR_GAP,
        );
        // The cars do not stand on the sidewalk, which begins at the lot.
        expect(driveway.front).toBe(-DETACHED_HOUSE_DEPTH / 2);
        expect(driveway.back - driveway.front).toBeGreaterThan(length + 0.1);
        expect(driveway.back).toBe(garage.front);
    });

    it.each(VARIANTS)('keeps all parts of lot %i apart', (variant) => {
        const { building, driveway, garage, patio, planting, porch, walk } =
            getDetachedHouseSite(variant);
        const parts: readonly SiteArea[] = [
            building,
            driveway,
            garage,
            patio,
            porch,
            walk,
        ];

        parts.forEach((part, index) => {
            expect(Math.max(-part.left, part.right)).toBeLessThanOrEqual(
                DETACHED_HOUSE_WIDTH / 2,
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
});
