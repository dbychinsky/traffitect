import { describe, expect, it } from 'vitest';
import { Box3, Mesh, type Group, type Object3D } from 'three';
import {
    createVehicleModelPool,
    hideVehicleModel,
    setVehicleModelType,
} from './vehicleModelFactory';
import { getVehicleTypeDefinition } from '#/traffic/vehicles/vehicleTypes';

const BOUNDS_EPSILON: number = 0.000001;

describe('vehicleModelFactory', () => {
    it('creates a reusable pool with shared geometry and materials', () => {
        const pool = createVehicleModelPool(2);
        const firstBody: Mesh = getMesh(
            pool.slots[0].hatchback,
            'hatchback-body',
        );
        const secondBody: Mesh = getMesh(
            pool.slots[1].hatchback,
            'hatchback-body',
        );

        expect(pool.slots).toHaveLength(2);
        expect(firstBody.geometry).toBe(secondBody.geometry);
        expect(firstBody.material).toBe(secondBody.material);
    });

    it('selects exactly one model group from the vehicle type id', () => {
        const slot = createVehicleModelPool(1).slots[0];

        setVehicleModelType(slot, 'hatchback');

        expect(slot.group.visible).toBe(true);
        expect(slot.hatchback.visible).toBe(true);
        expect(slot.sedan.visible).toBe(false);

        setVehicleModelType(slot, 'sedan');

        expect(slot.hatchback.visible).toBe(false);
        expect(slot.sedan.visible).toBe(true);

        hideVehicleModel(slot);

        expect(slot.group.visible).toBe(false);
        expect(slot.hatchback.visible).toBe(false);
        expect(slot.sedan.visible).toBe(false);
    });

    it('keeps both model footprints inside their registered dimensions', () => {
        const pool = createVehicleModelPool(1);
        const slot = pool.slots[0];

        assertFootprint(slot.hatchback, 'hatchback');
        assertFootprint(slot.sedan, 'sedan');

        const hatchbackBounds: Box3 = getBounds(slot.hatchback);
        const sedanBounds: Box3 = getBounds(slot.sedan);

        expect(sedanBounds.max.x - sedanBounds.min.x).toBeGreaterThan(
            hatchbackBounds.max.x - hatchbackBounds.min.x,
        );
        expect(getMesh(slot.sedan, 'sedan-hood').position.x).toBeGreaterThan(0);
        expect(getMesh(slot.sedan, 'sedan-trunk').position.x).toBeLessThan(0);
    });
});

function assertFootprint(
    model: Group,
    vehicleTypeId: 'hatchback' | 'sedan',
): void {
    const definition = getVehicleTypeDefinition(vehicleTypeId);
    const bounds: Box3 = getBounds(model);

    expect(bounds.min.x).toBeGreaterThanOrEqual(
        -definition.length / 2 - BOUNDS_EPSILON,
    );
    expect(bounds.max.x).toBeLessThanOrEqual(
        definition.length / 2 + BOUNDS_EPSILON,
    );
    expect(bounds.min.z).toBeGreaterThanOrEqual(
        -definition.width / 2 - BOUNDS_EPSILON,
    );
    expect(bounds.max.z).toBeLessThanOrEqual(
        definition.width / 2 + BOUNDS_EPSILON,
    );
}

function getBounds(model: Group): Box3 {
    model.updateMatrixWorld(true);
    return new Box3().setFromObject(model);
}

function getMesh(model: Group, name: string): Mesh {
    const object: Object3D | undefined = model.getObjectByName(name);

    if (!(object instanceof Mesh)) {
        throw new Error(`Expected mesh ${name}.`);
    }

    return object;
}
