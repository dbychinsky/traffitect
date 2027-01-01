import { describe, expect, it } from 'vitest';
import { NEW_TOWN } from '#/gameplay/newTown';
import type { ScenarioDefinition } from '#/gameplay/scenarioDefinition';
import {
    MAXIMUM_TOWN_VEHICLE_COUNT,
    resolveTrafficVolume,
} from '#/gameplay/trafficVolume';
import { resolveParkingPlaces } from '#/scenery/parking';
import { NORTH_VILLAGE } from '#/test/fixtures/northVillage';

describe('traffic volume', () => {
    it('lets all cars of the homes drive at the same time', () => {
        // The spaces of New Town belong to residents instead of visitors.
        const scenario: ScenarioDefinition = {
            ...NEW_TOWN,
            trafficLocations: NEW_TOWN.trafficLocations.map((location) => ({
                ...location,
                type: 'residential',
            })),
        };
        const spaceCount: number = [
            ...resolveParkingPlaces(NEW_TOWN.initialScenery).values(),
        ].reduce((total, { spaces }) => total + spaces.length, 0);
        const { intervalSeconds, maximumVehicleCount } =
            resolveTrafficVolume(scenario);

        expect(spaceCount).toBeGreaterThan(50);
        expect(maximumVehicleCount).toBe(
            Math.min(spaceCount, MAXIMUM_TOWN_VEHICLE_COUNT),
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
