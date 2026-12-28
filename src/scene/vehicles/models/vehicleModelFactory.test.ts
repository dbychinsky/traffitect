import { describe, expect, it } from 'vitest';
import {
    Box3,
    Mesh,
    type BufferAttribute,
    type BufferGeometry,
    type Group,
    type Object3D,
} from 'three';
import {
    createVehicleModelPool,
    getVehicleBodyIndex,
    hideVehicleModel,
    setVehicleModelSignals,
    setVehicleModelType,
    type VehicleModelSlot,
    type VehicleModelPool,
} from '#/scene/vehicles/models/vehicleModelFactory';
import {
    VEHICLE_GROUND_Y,
    createVehicleBodyGeometries,
} from '#/scene/vehicles/models/vehicleBodyGeometry';
import {
    VEHICLE_BODY_STYLES,
    type VehicleBodyStyle,
} from '#/scene/vehicles/models/vehicleBodyStyles';
import {
    SIGNAL_HEAD_HALF_HEIGHT,
    SIGNAL_HEAD_HEIGHT,
} from '#/traffic/signals/trafficSignalPlacement';
import { SIGNALS_OFF } from '#/traffic/vehicles/signals/vehicleSignals';
import {
    getVehicleTypeDefinition,
    type VehicleTypeDefinition,
} from '#/traffic/vehicles/vehicleTypes';
import type { VehicleSignalLamps } from '#/scene/vehicles/models/vehicleSignalLamps';

const VEHICLE_TYPE_IDS = ['hatchback', 'sedan'] as const;
const BOUNDS_EPSILON: number = 0.000001;

describe('vehicleModelFactory', () => {
    it('switches the turn signal lamps of one side in step with the flash', () => {
        const slot: VehicleModelSlot = createVehicleModelPool(1).slots[0];
        const lamps: VehicleSignalLamps = slot.lamps.hatchback;
        const left = { ...SIGNALS_OFF, turnSignal: 'left' as const };

        setVehicleModelSignals(slot, 'hatchback', left, 0);

        expect(lamps.frontLeft.visible).toBe(true);
        expect(lamps.rearLeft.visible).toBe(true);
        expect(lamps.frontRight.visible).toBe(false);
        expect(lamps.rearRight.visible).toBe(false);

        setVehicleModelSignals(slot, 'hatchback', left, 0.4);

        expect(lamps.frontLeft.visible).toBe(false);
        expect(lamps.rearLeft.visible).toBe(false);
    });

    it('shows the brake lamps only while the vehicle brakes and puts every lamp out when hidden', () => {
        const slot: VehicleModelSlot = createVehicleModelPool(1).slots[0];
        const lamps: VehicleSignalLamps = slot.lamps.sedan;

        setVehicleModelSignals(
            slot,
            'sedan',
            { ...SIGNALS_OFF, brakeLights: true },
            0,
        );

        expect(lamps.brake.every((lamp) => lamp.visible)).toBe(true);

        setVehicleModelSignals(slot, 'sedan', SIGNALS_OFF, 0);

        expect(lamps.brake.some((lamp) => lamp.visible)).toBe(false);

        setVehicleModelSignals(
            slot,
            'sedan',
            { ...SIGNALS_OFF, brakeLights: true, turnSignal: 'right' },
            0,
        );
        hideVehicleModel(slot);

        expect(lamps.brake.some((lamp) => lamp.visible)).toBe(false);
        expect(lamps.frontRight.visible).toBe(false);
    });

    it('blinks the headlight flash lamps only while the headlights flash', () => {
        const slot: VehicleModelSlot = createVehicleModelPool(1).slots[0];
        const lamps: VehicleSignalLamps = slot.lamps.hatchback;
        const flash = { ...SIGNALS_OFF, headlightFlash: true };

        setVehicleModelSignals(slot, 'hatchback', flash, 0);

        expect(lamps.headlightFlash).toHaveLength(2);
        expect(lamps.headlightFlash.every((lamp) => lamp.visible)).toBe(true);

        setVehicleModelSignals(slot, 'hatchback', flash, 0.2);

        expect(lamps.headlightFlash.some((lamp) => lamp.visible)).toBe(false);

        setVehicleModelSignals(slot, 'hatchback', flash, 0);
        hideVehicleModel(slot);

        expect(lamps.headlightFlash.some((lamp) => lamp.visible)).toBe(false);
    });

    it('shares the lamp materials between models', () => {
        const [first, second] = createVehicleModelPool(2).slots;

        expect(second.lamps.sedan.frontLeft.material).toBe(
            first.lamps.sedan.frontLeft.material,
        );
    });

    it('shares signal lamp geometries between models of the same type', () => {
        const pool: VehicleModelPool = createVehicleModelPool(2);
        const [first, second] = pool.slots;

        expect(second.lamps.sedan.frontLeft.geometry).toBe(
            first.lamps.sedan.frontLeft.geometry,
        );
        expect(second.lamps.sedan.brake[0].geometry).toBe(
            first.lamps.sedan.brake[0].geometry,
        );
        expect(second.lamps.hatchback.headlightFlash[0].geometry).toBe(
            first.lamps.hatchback.headlightFlash[0].geometry,
        );
        expect(first.lamps.hatchback.frontLeft.geometry).not.toBe(
            first.lamps.sedan.frontLeft.geometry,
        );
    });

    it('creates a reusable pool with shared geometry and materials', () => {
        const pool: VehicleModelPool = createVehicleModelPool(2);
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
        const slot: VehicleModelSlot = createVehicleModelPool(1).slots[0];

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

    it.each(VEHICLE_TYPE_IDS)(
        'keeps every %s body and its lamps inside the registered footprint',
        (typeId) => {
            const slot: VehicleModelSlot = createVehicleModelPool(1).slots[0];
            const bodies: readonly BufferGeometry[] =
                slot.bodyGeometries[typeId];
            const shownBodies: Set<BufferGeometry> = new Set();

            for (let id: number = 0; id < bodies.length * 20; id += 1) {
                setVehicleModelType(slot, typeId, `vehicle-${id}`);
                const body: BufferGeometry = slot.bodies[typeId].geometry;
                if (shownBodies.has(body)) continue;

                shownBodies.add(body);
                // The bounds include the hidden lamps of the shown style.
                assertFootprint(slot[typeId], typeId);
                expect(getBounds(slot[typeId]).min.y).toBeCloseTo(
                    VEHICLE_GROUND_Y,
                );
            }

            expect(shownBodies.size).toBe(bodies.length);
        },
    );

    it('gives the four body styles different silhouettes', () => {
        const heights: Readonly<Record<string, number>> = Object.fromEntries(
            VEHICLE_TYPE_IDS.flatMap((typeId) => {
                const bodies: readonly BufferGeometry[] =
                    createVehicleBodyGeometries(
                        getVehicleTypeDefinition(typeId),
                    );
                const styles: readonly VehicleBodyStyle[] =
                    VEHICLE_BODY_STYLES[typeId];

                return styles.map(({ id }, index) => {
                    const body: BufferGeometry =
                        bodies[(index * bodies.length) / styles.length];
                    const bounds: Box3 = new Box3().setFromBufferAttribute(
                        body.getAttribute('position') as BufferAttribute,
                    );

                    return [id, bounds.max.y - VEHICLE_GROUND_Y];
                });
            }),
        );

        expect(heights.sedan).toBeLessThan(heights.hatchback);
        expect(heights.hatchback).toBeLessThan(heights.crossover);
        expect(heights.crossover).toBeLessThan(heights.van);
        expect(heights.van).toBeLessThan(
            SIGNAL_HEAD_HEIGHT - SIGNAL_HEAD_HALF_HEIGHT,
        );
    });

    it('draws each body as one mesh that stands on the road', () => {
        const slot: VehicleModelSlot = createVehicleModelPool(1).slots[0];

        for (const typeId of ['hatchback', 'sedan'] as const) {
            const body: Mesh = slot.bodies[typeId];
            const visibleMeshes: Object3D[] = slot[typeId].children.filter(
                (child) => child.visible,
            );

            expect(visibleMeshes).toEqual([body]);
            expect(getBounds(slot[typeId]).min.y).toBeCloseTo(VEHICLE_GROUND_Y);
        }
    });

    it('keeps the appearance of a vehicle when it moves to another slot', () => {
        const [first, second] = createVehicleModelPool(2).slots;

        setVehicleModelType(first, 'sedan', 'vehicle-7');
        setVehicleModelType(second, 'sedan', 'vehicle-7');

        expect(second.bodies.sedan.geometry).toBe(first.bodies.sedan.geometry);
        expect(second.lamps.sedan.frontLeft.geometry).toBe(
            first.lamps.sedan.frontLeft.geometry,
        );
    });

    it('spreads the bodies over consecutive vehicles', () => {
        const bodies: ReadonlySet<number> = new Set(
            Array.from({ length: 60 }, (_, index) =>
                getVehicleBodyIndex(`vehicle-${index}`, 10),
            ),
        );

        expect(bodies.size).toBeGreaterThanOrEqual(8);
    });
});

function assertFootprint(
    model: Group,
    vehicleTypeId: 'hatchback' | 'sedan',
): void {
    const definition: VehicleTypeDefinition =
        getVehicleTypeDefinition(vehicleTypeId);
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
