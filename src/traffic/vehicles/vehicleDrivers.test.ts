import { describe, expect, it } from 'vitest';
import {
    createVehicleDriver,
    DRIVER_SPEED_VARIATION,
    getMinimumOvertakingAdvantage,
    wantsToOvertake,
} from '#/traffic/vehicles/vehicleDrivers';
import {
    VEHICLE_TYPES,
    type DriverAggression,
} from '#/traffic/vehicles/vehicleTypes';

const KEYS: readonly string[] = Array.from(
    { length: 400 },
    (_, index) => `car-${index}`,
);

describe('vehicle drivers', () => {
    it('gives drivers of one class slightly different speeds', () => {
        const { desiredSpeed } = VEHICLE_TYPES.sedan;
        const speeds: readonly number[] = KEYS.map(
            (key) => createVehicleDriver('sedan', key).desiredSpeed,
        );

        expect(new Set(speeds).size).toBeGreaterThan(300);
        expect(Math.min(...speeds)).toBeGreaterThanOrEqual(
            desiredSpeed * (1 - DRIVER_SPEED_VARIATION),
        );
        expect(Math.max(...speeds)).toBeLessThanOrEqual(
            desiredSpeed * (1 + DRIVER_SPEED_VARIATION),
        );
    });

    it('returns the same driver for the same car', () => {
        expect(createVehicleDriver('coupe', 'car-1')).toEqual(
            createVehicleDriver('coupe', 'car-1'),
        );
    });

    it('raises the wish to overtake with the aggression', () => {
        const getShare = (aggression: DriverAggression): number =>
            KEYS.filter((key) => wantsToOvertake(aggression, key, 'truck-1', 0))
                .length / KEYS.length;

        expect(getShare(1)).toBe(0);
        expect(getShare(2)).toBeCloseTo(0.3, 1);
        expect(getShare(3)).toBeCloseTo(0.8, 1);
        expect(getMinimumOvertakingAdvantage(3)).toBeLessThan(
            getMinimumOvertakingAdvantage(2),
        );
    });
});
