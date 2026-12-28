import { describe, expect, it } from 'vitest';
import {
    Color,
    Matrix4,
    PerspectiveCamera,
    type Box3,
    type BufferGeometry,
} from 'three';
import {
    createVehicleModelPool,
    drawVehicleModels,
    getVehicleBodyIndex,
    hideVehicleModel,
    setVehicleModelSignals,
    setVehicleModelType,
    type VehicleModelPool,
    type VehicleModelSlot,
} from '#/scene/vehicles/models/vehicleModelFactory';
import {
    VEHICLE_GROUND_Y,
    createVehicleBodyGeometry,
} from '#/scene/vehicles/models/vehicleBodyGeometry';
import {
    MAXIMUM_DETAILED_VEHICLES,
    NEAR_DETAIL_DISTANCE,
    type VehicleStyleInstances,
} from '#/scene/vehicles/models/vehicleBodyInstances';
import { VEHICLE_BODY_STYLES } from '#/scene/vehicles/models/vehicleBodyStyles';
import {
    createVehicleSignalLampGeometries,
    type VehicleSignalLamps,
} from '#/scene/vehicles/models/vehicleSignalLamps';
import { vehiclePaintColors } from '#/shared/theme/colors';
import {
    SIGNAL_HEAD_HALF_HEIGHT,
    SIGNAL_HEAD_HEIGHT,
} from '#/traffic/signals/trafficSignalPlacement';
import { SIGNALS_OFF } from '#/traffic/vehicles/signals/vehicleSignals';
import {
    getVehicleTypeDefinition,
    type VehicleTypeDefinition,
} from '#/traffic/vehicles/vehicleTypes';

const DETAIL_LEVELS = ['near', 'far'] as const;
const STYLES = (['hatchback', 'sedan'] as const).flatMap((typeId) =>
    VEHICLE_BODY_STYLES[typeId].map((style) => ({ style, typeId })),
);
const BOUNDS_EPSILON: number = 0.000001;

describe('vehicleModelFactory', () => {
    it('switches the turn signal lamps of one side in step with the flash', () => {
        const slot: VehicleModelSlot = createVehicleModelPool(1).slots[0];
        const lamps: VehicleSignalLamps = slot.lamps;
        const left = { ...SIGNALS_OFF, turnSignal: 'left' as const };

        setVehicleModelSignals(slot, left, 0);

        expect(lamps.frontLeft.visible).toBe(true);
        expect(lamps.rearLeft.visible).toBe(true);
        expect(lamps.frontRight.visible).toBe(false);
        expect(lamps.rearRight.visible).toBe(false);

        setVehicleModelSignals(slot, left, 0.4);

        expect(lamps.frontLeft.visible).toBe(false);
        expect(lamps.rearLeft.visible).toBe(false);
    });

    it('shows the brake lamps only while the vehicle brakes and puts every lamp out when hidden', () => {
        const slot: VehicleModelSlot = createVehicleModelPool(1).slots[0];
        const lamps: VehicleSignalLamps = slot.lamps;

        setVehicleModelSignals(slot, { ...SIGNALS_OFF, brakeLights: true }, 0);

        expect(lamps.brake.every((lamp) => lamp.visible)).toBe(true);

        setVehicleModelSignals(slot, SIGNALS_OFF, 0);

        expect(lamps.brake.some((lamp) => lamp.visible)).toBe(false);

        setVehicleModelSignals(
            slot,
            { ...SIGNALS_OFF, brakeLights: true, turnSignal: 'right' },
            0,
        );
        hideVehicleModel(slot);

        expect(lamps.brake.some((lamp) => lamp.visible)).toBe(false);
        expect(lamps.frontRight.visible).toBe(false);
    });

    it('blinks the headlight flash lamps only while the headlights flash', () => {
        const slot: VehicleModelSlot = createVehicleModelPool(1).slots[0];
        const lamps: VehicleSignalLamps = slot.lamps;
        const flash = { ...SIGNALS_OFF, headlightFlash: true };

        setVehicleModelSignals(slot, flash, 0);

        expect(lamps.headlightFlash).toHaveLength(2);
        expect(lamps.headlightFlash.every((lamp) => lamp.visible)).toBe(true);

        setVehicleModelSignals(slot, flash, 0.2);

        expect(lamps.headlightFlash.some((lamp) => lamp.visible)).toBe(false);

        setVehicleModelSignals(slot, flash, 0);
        hideVehicleModel(slot);

        expect(lamps.headlightFlash.some((lamp) => lamp.visible)).toBe(false);
    });

    it('shares the lamp materials between models', () => {
        const [first, second] = createVehicleModelPool(2).slots;

        expect(second.lamps.frontLeft.material).toBe(
            first.lamps.frontLeft.material,
        );
    });

    it('shares signal lamp geometries between models of the same style', () => {
        const [first, second] = createVehicleModelPool(2).slots;
        setVehicleModelType(first, 'sedan', 'vehicle-7');
        setVehicleModelType(second, 'sedan', 'vehicle-7');

        expect(second.lamps.frontLeft.geometry).toBe(
            first.lamps.frontLeft.geometry,
        );
        expect(second.lamps.brake[0].geometry).toBe(
            first.lamps.brake[0].geometry,
        );

        setVehicleModelType(second, 'hatchback', 'vehicle-7');

        expect(second.lamps.frontLeft.geometry).not.toBe(
            first.lamps.frontLeft.geometry,
        );
    });

    it('keeps the appearance of a vehicle when it moves to another slot', () => {
        const [first, second] = createVehicleModelPool(2).slots;

        setVehicleModelType(first, 'sedan', 'vehicle-7');
        setVehicleModelType(second, 'sedan', 'vehicle-7');

        expect(second.appearance).toEqual(first.appearance);
        expect(second.group.visible).toBe(true);
    });

    it.each(STYLES)(
        'keeps the $style.id body and its lamps inside the registered footprint',
        ({ style, typeId }) => {
            const definition: VehicleTypeDefinition =
                getVehicleTypeDefinition(typeId);
            const { brake, headlightFlash, ...turnSignals } =
                createVehicleSignalLampGeometries(style, definition);

            for (const level of DETAIL_LEVELS) {
                const body: BufferGeometry = createVehicleBodyGeometry(
                    style,
                    definition,
                    level,
                );
                assertFootprint(body, definition);
                expect(getBounds(body).min.y).toBeCloseTo(VEHICLE_GROUND_Y);
            }
            for (const lamp of [
                ...brake,
                ...headlightFlash,
                ...Object.values(turnSignals),
            ]) {
                assertFootprint(lamp, definition);
            }
        },
    );

    it.each(STYLES)(
        'gives the $style.id body valid normals and all finishes',
        ({ style, typeId }) => {
            const body: BufferGeometry = createVehicleBodyGeometry(
                style,
                getVehicleTypeDefinition(typeId),
                'near',
            );
            const normals = body.getAttribute('normal');
            const finishes = body.getAttribute('finish');
            const kinds: Set<string> = new Set();

            expect(finishes.count).toBe(normals.count);
            for (let index: number = 0; index < normals.count; index += 1) {
                const length: number = Math.hypot(
                    normals.getX(index),
                    normals.getY(index),
                    normals.getZ(index),
                );
                if (Math.abs(length - 1) > 0.01) {
                    throw new Error(`Vertex ${index} has no unit normal.`);
                }
                kinds.add(
                    `${finishes.getX(index)}/${finishes.getY(index).toFixed(2)}`,
                );
            }

            // Paint, glass, metal, plastic, and rubber reflect differently.
            expect(kinds.size).toBeGreaterThanOrEqual(5);
        },
    );

    it('keeps distant bodies much simpler than detailed ones', () => {
        for (const { style, typeId } of STYLES) {
            const [near, far] = (['near', 'far'] as const).map((level) =>
                getTriangleCount(
                    createVehicleBodyGeometry(
                        style,
                        getVehicleTypeDefinition(typeId),
                        level,
                    ),
                ),
            );

            expect(near).toBeLessThan(9000);
            expect(far).toBeLessThan(1300);
        }
    });

    it('gives the four body styles different silhouettes', () => {
        const heights: Readonly<Record<string, number>> = Object.fromEntries(
            STYLES.map(({ style, typeId }) => [
                style.id,
                getBounds(
                    createVehicleBodyGeometry(
                        style,
                        getVehicleTypeDefinition(typeId),
                        'near',
                    ),
                ).max.y - VEHICLE_GROUND_Y,
            ]),
        );

        expect(heights.sedan).toBeLessThan(heights.hatchback);
        expect(heights.hatchback).toBeLessThan(heights.crossover);
        expect(heights.crossover).toBeLessThan(heights.van);
        expect(heights.van).toBeLessThan(
            SIGNAL_HEAD_HEIGHT - SIGNAL_HEAD_HALF_HEIGHT,
        );
    });

    it('draws near vehicles with details and distant ones without them', () => {
        const pool: VehicleModelPool = createVehicleModelPool(4);
        const [near, far, behind, hidden] = pool.slots;
        for (const slot of pool.slots) {
            setVehicleModelType(slot, 'sedan', 'vehicle-7');
        }
        far.group.position.set(0, 0, -NEAR_DETAIL_DISTANCE * 2);
        behind.group.position.set(0, 0, 10);
        hideVehicleModel(hidden);

        drawVehicleModels(pool, createCamera());

        const { appearance } = near;
        const style: VehicleStyleInstances =
            pool.bodies.styles.sedan[appearance.styleIndex];
        expect(style.near.count).toBe(1);
        expect(style.nearShadow.count).toBe(1);
        // The vehicle behind the camera can still cast a visible shadow.
        expect(style.far.count).toBe(2);
        expect(pool.bodies.contactShadows.sedan.count).toBe(3);
        expect(pool.bodies.contactShadows.hatchback.visible).toBe(false);

        const color: Color = new Color();
        style.near.getColorAt(0, color);
        expect(color.getHex()).toBe(
            new Color(vehiclePaintColors[appearance.paintIndex]).getHex(),
        );
    });

    it('limits the number of detailed vehicles to the nearest ones', () => {
        const count: number = MAXIMUM_DETAILED_VEHICLES + 5;
        const pool: VehicleModelPool = createVehicleModelPool(count);
        pool.slots.forEach((slot, index) => {
            setVehicleModelType(slot, 'sedan', 'vehicle-7');
            slot.group.position.z = -index * 0.01;
        });

        drawVehicleModels(pool, createCamera());

        const { far, near } =
            pool.bodies.styles.sedan[pool.slots[0].appearance.styleIndex];
        expect(near.count).toBe(MAXIMUM_DETAILED_VEHICLES);
        expect(far.count).toBe(5);

        const farthest: Matrix4 = new Matrix4();
        far.getMatrixAt(4, farthest);
        expect(farthest.elements[14]).toBeCloseTo(-(count - 1) * 0.01);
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
    geometry: BufferGeometry,
    { length, width }: VehicleTypeDefinition,
): void {
    const { max, min }: Box3 = getBounds(geometry);

    expect(min.x).toBeGreaterThanOrEqual(-length / 2 - BOUNDS_EPSILON);
    expect(max.x).toBeLessThanOrEqual(length / 2 + BOUNDS_EPSILON);
    expect(min.z).toBeGreaterThanOrEqual(-width / 2 - BOUNDS_EPSILON);
    expect(max.z).toBeLessThanOrEqual(width / 2 + BOUNDS_EPSILON);
}

function getBounds(geometry: BufferGeometry): Box3 {
    geometry.computeBoundingBox();
    if (geometry.boundingBox === null) throw new Error('Expected bounds.');

    return geometry.boundingBox;
}

function getTriangleCount(geometry: BufferGeometry): number {
    return (geometry.getIndex()?.count ?? 0) / 3;
}

/** Creates a camera that looks at the origin from a short distance. */
function createCamera(): PerspectiveCamera {
    const camera: PerspectiveCamera = new PerspectiveCamera(45, 1, 0.1, 400);
    camera.position.set(0, 1, 5);
    camera.lookAt(0, 0, 0);

    return camera;
}
