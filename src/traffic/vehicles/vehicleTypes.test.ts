import { describe, expect, it } from 'vitest';
import {
    DEFAULT_VEHICLE_TYPE_ID,
    getVehicleTypeDefinition,
    getLargestVehicleDimensions,
    isVehicleTypeId,
    LARGEST_PASSENGER_CAR_DIMENSIONS,
    isHeavyVehicle,
    selectVehicleTypeId,
    VEHICLE_TYPES,
} from '#/traffic/vehicles/vehicleTypes';

describe('vehicle type registry', () => {
    it('contains the configured hatchback and sedan dimensions', () => {
        expect(getVehicleTypeDefinition('hatchback')).toMatchObject({
            category: 'passenger-car',
            displayName: 'Hatchback',
            height: 0.19,
            id: 'hatchback',
            length: 0.7,
            width: 0.31,
        });
        expect(getVehicleTypeDefinition('sedan')).toMatchObject({
            category: 'passenger-car',
            displayName: 'Sedan',
            height: 0.18,
            id: 'sedan',
            length: 0.82,
            width: 0.33,
        });
    });

    it('orders the classes by speed and gives only the coupe an aggressive driver', () => {
        const bySpeed = Object.values(VEHICLE_TYPES)
            .sort((a, b) => a.desiredSpeed - b.desiredSpeed)
            .map(({ aggression, id }) => [id, aggression]);

        expect(bySpeed).toEqual([
            ['truck', 1],
            ['bus', 1],
            ['hatchback', 2],
            ['minivan', 2],
            ['sedan', 2],
            ['ladder-truck', 2],
            ['fire-engine', 2],
            ['ambulance', 2],
            ['police-suv', 2],
            ['police-sedan', 2],
            ['coupe', 3],
        ]);
    });

    it('selects types of one category by their shares', () => {
        const counts: Map<string, number> = new Map();
        for (let index: number = 0; index < 880; index += 1) {
            const id = selectVehicleTypeId('passenger-car', index / 880);
            counts.set(id, (counts.get(id) ?? 0) + 1);
        }

        expect(Object.fromEntries(counts)).toEqual({
            coupe: 80,
            hatchback: 250,
            minivan: 200,
            sedan: 350,
        });
        expect(isHeavyVehicle(selectVehicleTypeId('heavy-vehicle', 0))).toBe(
            true,
        );
        expect(selectVehicleTypeId('heavy-vehicle', 1)).toBe('truck');
    });

    it('uses hatchback as the deterministic default type', () => {
        expect(DEFAULT_VEHICLE_TYPE_ID).toBe('hatchback');
    });

    it('validates only registered identifiers', () => {
        expect(isVehicleTypeId('hatchback')).toBe(true);
        expect(isVehicleTypeId('sedan')).toBe(true);
        expect(isVehicleTypeId('suv')).toBe(false);
        expect(isVehicleTypeId('toString')).toBe(false);
    });

    it('keeps registry and definitions immutable', () => {
        expect(Object.isFrozen(VEHICLE_TYPES)).toBe(true);
        expect(Object.isFrozen(VEHICLE_TYPES.hatchback)).toBe(true);
        expect(Object.isFrozen(VEHICLE_TYPES.sedan)).toBe(true);
    });

    it('finds the largest dimensions of all types or of a filtered set', () => {
        expect(getLargestVehicleDimensions()).toEqual({
            length: 1.7,
            width: 0.42,
        });
        expect(
            getLargestVehicleDimensions((type) => type.id === 'hatchback'),
        ).toEqual({ length: 0.7, width: 0.31 });
        expect(getLargestVehicleDimensions(() => false)).toEqual({
            length: 0,
            width: 0,
        });
    });

    it('exposes the size of the largest passenger car', () => {
        expect(LARGEST_PASSENGER_CAR_DIMENSIONS).toEqual({
            length: 0.82,
            width: 0.33,
        });
    });
});
