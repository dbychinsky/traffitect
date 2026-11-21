import { describe, expect, it } from 'vitest';
import {
    DEFAULT_VEHICLE_TYPE_ID,
    getVehicleTypeDefinition,
    getLargestVehicleDimensions,
    isVehicleTypeId,
    LARGEST_PASSENGER_CAR_DIMENSIONS,
    LARGEST_VEHICLE_DIMENSIONS,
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
        expect(LARGEST_VEHICLE_DIMENSIONS).toEqual({
            length: 0.82,
            width: 0.33,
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
