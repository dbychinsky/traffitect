import { describe, expect, it } from 'vitest';
import { PINE_CREEK } from '#/gameplay/pineCreek';
import {
    MAXIMUM_TOWN_VEHICLE_COUNT,
    resolveTrafficVolume,
} from '#/gameplay/trafficVolume';
import { NORTH_VILLAGE } from '#/test/fixtures/northVillage';

describe('traffic volume', () => {
    it('lets at least one car per home drive in a town', () => {
        const homeCount: number = PINE_CREEK.initialScenery.filter(
            ({ kind }) => kind === 'home-driveway',
        ).length;
        const { intervalSeconds, maximumVehicleCount } =
            resolveTrafficVolume(PINE_CREEK);

        expect(maximumVehicleCount).toBeGreaterThanOrEqual(homeCount);
        expect(maximumVehicleCount).toBeLessThanOrEqual(
            MAXIMUM_TOWN_VEHICLE_COUNT,
        );
        expect(intervalSeconds).toEqual({ high: 0.5, low: 2.5, normal: 1 });
    });

    it('keeps the volume of maps without homes', () => {
        for (const scenario of [null, NORTH_VILLAGE]) {
            expect(resolveTrafficVolume(scenario)).toEqual({
                intervalSeconds: { high: 1, low: 5, normal: 2 },
                maximumVehicleCount: 50,
            });
        }
    });
});
