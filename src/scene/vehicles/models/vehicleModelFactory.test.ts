import { resetDetailFade } from '#/scene/lod/detailFade';
import { describe, expect, it } from 'vitest';
import {
    BufferGeometry,
    Color,
    Float32BufferAttribute,
    Matrix4,
    PerspectiveCamera,
    type Box3,
} from 'three';
import {
    createVehicleModelPool,
    drawVehicleModels,
    getVehicleBodyIndex,
    hideVehicleModel,
    keepVehicleDetails,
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
    type VehicleStyleInstances,
} from '#/scene/vehicles/models/vehicleBodyInstances';
import { VEHICLE_BODY_STYLES } from '#/scene/vehicles/models/vehicleBodyStyles';
import {
    createVehicleSignalLampGeometries,
    VEHICLE_LAMPS_OFF,
} from '#/scene/vehicles/models/vehicleSignalLamps';
import { vehiclePaintColors } from '#/shared/theme/colors';
import {
    SIGNAL_HEAD_HALF_HEIGHT,
    SIGNAL_HEAD_HEIGHT,
} from '#/traffic/signals/trafficSignalPlacement';
import { SIGNALS_OFF } from '#/traffic/vehicles/signals/vehicleSignals';
import {
    getVehicleTypeDefinition,
    VEHICLE_TYPES,
    type VehicleTypeDefinition,
} from '#/traffic/vehicles/vehicleTypes';

const DETAIL_LEVELS = ['near', 'far', 'minimal'] as const;
const VIEWPORT_HEIGHT: number = 900;
/** Camera distances at which a vehicle has the levels 0, 1, and 2. */
const DISTANCES: readonly number[] = [6, 25, 80];
const STYLES = Object.values(VEHICLE_TYPES).flatMap(({ id: typeId }) =>
    VEHICLE_BODY_STYLES[typeId].map((style) => ({ style, typeId })),
);
const BOUNDS_EPSILON: number = 0.000001;

describe('vehicleModelFactory', () => {
    it('switches the turn signal lamps of one side in step with the flash', () => {
        const slot: VehicleModelSlot = createVehicleModelPool(1).slots[0];
        const left = { ...SIGNALS_OFF, turnSignal: 'left' as const };

        setVehicleModelSignals(slot, left, 0);
        expect(slot.lampState).toEqual({ ...VEHICLE_LAMPS_OFF, left: true });

        setVehicleModelSignals(slot, left, 0.4);
        expect(slot.lampState).toEqual(VEHICLE_LAMPS_OFF);
    });

    it('blinks the headlights only while they flash', () => {
        const slot: VehicleModelSlot = createVehicleModelPool(1).slots[0];
        const flash = { ...SIGNALS_OFF, headlightFlash: true };

        setVehicleModelSignals(slot, flash, 0);
        expect(slot.lampState.headlightFlash).toBe(true);

        setVehicleModelSignals(slot, flash, 0.2);
        expect(slot.lampState.headlightFlash).toBe(false);
    });

    it('draws only the lit lamps and puts every lamp out when hidden', () => {
        const pool: VehicleModelPool = createVehicleModelPool(1);
        const [slot] = pool.slots;
        setVehicleModelType(slot, 'sedan', 'vehicle-7');
        const { lamps } = pool.bodies.styles.sedan[slot.appearance.styleIndex];
        const signals = {
            ...SIGNALS_OFF,
            brakeLights: true,
            turnSignal: 'right' as const,
        };

        setVehicleModelSignals(slot, signals, 0);
        drawVehicleModels(pool, createCamera(), VIEWPORT_HEIGHT, 0);

        expect(lamps.brake.getCount()).toBe(1);
        expect(lamps.right.getCount()).toBe(1);
        expect(lamps.left.getCount()).toBe(0);
        expect(lamps.headlightFlash.mesh.visible).toBe(false);

        // Only the brake lights are large enough for an overview.
        drawVehicleModels(pool, createCamera(DISTANCES[2]), VIEWPORT_HEIGHT, 0);

        expect(lamps.brake.getCount()).toBe(1);
        expect(lamps.right.getCount()).toBe(0);

        hideVehicleModel(slot);
        drawVehicleModels(pool, createCamera(), VIEWPORT_HEIGHT, 0);

        expect(slot.lampState).toEqual(VEHICLE_LAMPS_OFF);
        expect(lamps.brake.getCount()).toBe(0);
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
            const lamps = createVehicleSignalLampGeometries(style, definition);

            for (const level of DETAIL_LEVELS) {
                const body: BufferGeometry = createVehicleBodyGeometry(
                    style,
                    definition,
                    level,
                );
                assertFootprint(body, definition);
                expect(getBounds(body).min.y).toBeCloseTo(VEHICLE_GROUND_Y);
            }
            for (const lamp of Object.values(lamps)) {
                assertFootprint(withoutGlow(lamp), definition);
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

    it('makes every level much simpler than the one before', () => {
        for (const { style, typeId } of STYLES) {
            const [near, far, minimal] = DETAIL_LEVELS.map((level) =>
                getTriangleCount(
                    createVehicleBodyGeometry(
                        style,
                        getVehicleTypeDefinition(typeId),
                        level,
                    ),
                ),
            );

            expect(near).toBeLessThan(9000);
            expect(far).toBeLessThan(1350);
            expect(minimal).toBeLessThan(160);
        }
    });

    it.each(STYLES)(
        'keeps the silhouette of the $style.id at every level',
        ({ style, typeId }) => {
            const [near, ...others] = DETAIL_LEVELS.map((level) =>
                getBounds(
                    createVehicleBodyGeometry(
                        style,
                        getVehicleTypeDefinition(typeId),
                        level,
                    ),
                ),
            );

            for (const { max, min } of others) {
                expect(max.y).toBeCloseTo(near.max.y, 1);
                expect(max.x - min.x).toBeCloseTo(near.max.x - near.min.x, 1);
                expect(max.z - min.z).toBeCloseTo(near.max.z - near.min.z, 1);
            }
        },
    );

    it('gives the body styles different silhouettes', () => {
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

        expect(heights.coupe).toBeLessThan(heights.sedan);
        expect(heights.sedan).toBeLessThan(heights.hatchback);
        expect(heights.hatchback).toBeLessThan(heights.crossover);
        expect(heights.crossover).toBeLessThan(heights.van);
        expect(heights.van).toBeLessThan(heights.bus);
        expect(heights.bus).toBeLessThan(heights.truck);
        expect(heights.truck).toBeLessThan(
            SIGNAL_HEAD_HEIGHT - SIGNAL_HEAD_HALF_HEIGHT,
        );
    });

    it('reduces the detail with the size on the screen', () => {
        const pool: VehicleModelPool = createVehicleModelPool(1);
        const [slot] = pool.slots;
        setVehicleModelType(slot, 'sedan', 'vehicle-7');
        const { bodies, shadows } =
            pool.bodies.styles.sedan[slot.appearance.styleIndex];

        DISTANCES.forEach((distance, level) => {
            resetDetailFade(slot.detail);
            drawVehicleModels(pool, createCamera(distance), VIEWPORT_HEIGHT, 0);

            expect(getCounts(bodies)).toEqual(
                [0, 1, 2].map((item) => (item === level ? 1 : 0)),
            );
            expect(shadows.near.getCount()).toBe(level === 2 ? 0 : 1);
            expect(shadows.far.getCount()).toBe(level === 2 ? 1 : 0);
        });

        // A taller viewport shows the same vehicle larger.
        resetDetailFade(slot.detail);
        drawVehicleModels(
            pool,
            createCamera(DISTANCES[1]),
            VIEWPORT_HEIGHT * 4,
            0,
        );
        expect(getCounts(bodies)).toEqual([1, 0, 0]);
    });

    it('keeps the transition of a vehicle that moves to another slot', () => {
        const pool: VehicleModelPool = createVehicleModelPool(2);
        const [first, second] = pool.slots;
        setVehicleModelType(first, 'sedan', 'leaving');
        setVehicleModelType(second, 'sedan', 'staying');
        const { detail } = second;

        keepVehicleDetails(pool.slots, ['leaving', 'staying']);
        expect(second.detail).toBe(detail);
        keepVehicleDetails(pool.slots, ['staying']);
        setVehicleModelType(first, 'sedan', 'staying');

        expect(first.detail).toBe(detail);
        expect(second.detail).not.toBe(detail);
    });

    it('draws only the shadow of a vehicle behind the camera', () => {
        const pool: VehicleModelPool = createVehicleModelPool(3);
        const [visible, behind, hidden] = pool.slots;
        for (const slot of pool.slots) {
            setVehicleModelType(slot, 'sedan', 'vehicle-7');
        }
        behind.group.position.set(0, 0, 8);
        hideVehicleModel(hidden);

        drawVehicleModels(pool, createCamera(), VIEWPORT_HEIGHT, 0);

        const { appearance } = visible;
        const { bodies, shadows }: VehicleStyleInstances =
            pool.bodies.styles.sedan[appearance.styleIndex];
        expect(getCounts(bodies)).toEqual([1, 0, 0]);
        expect(shadows.near.getCount()).toBe(2);
        expect(pool.bodies.contactShadows.sedan.getCount()).toBe(1);
        expect(pool.bodies.contactShadows.hatchback.mesh.visible).toBe(false);

        const color: Color = new Color();
        bodies[0].mesh.getColorAt(0, color);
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

        drawVehicleModels(pool, createCamera(), VIEWPORT_HEIGHT, 0);

        const { bodies } =
            pool.bodies.styles.sedan[pool.slots[0].appearance.styleIndex];
        expect(getCounts(bodies)).toEqual([MAXIMUM_DETAILED_VEHICLES, 5, 0]);

        const farthest: Matrix4 = new Matrix4();
        bodies[1].mesh.getMatrixAt(4, farthest);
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

/** Removes the transparent glow, which may extend beyond the vehicle. */
function withoutGlow(lamp: BufferGeometry): BufferGeometry {
    if (!lamp.hasAttribute('color')) return lamp;

    const colors = lamp.getAttribute('color');
    const solid = lamp.clone();
    const index = solid.getIndex();
    if (index === null) throw new Error('Expected an indexed lamp.');
    const used: number[] = Array.from(index.array).filter(
        (vertex) => colors.getW(vertex) === 1,
    );
    const positions = solid.getAttribute('position');

    return new BufferGeometry().setAttribute(
        'position',
        new Float32BufferAttribute(
            used.flatMap((vertex) => [
                positions.getX(vertex),
                positions.getY(vertex),
                positions.getZ(vertex),
            ]),
            3,
        ),
    );
}

function getBounds(geometry: BufferGeometry): Box3 {
    geometry.computeBoundingBox();
    if (geometry.boundingBox === null) throw new Error('Expected bounds.');

    return geometry.boundingBox;
}

function getTriangleCount(geometry: BufferGeometry): number {
    return (geometry.getIndex()?.count ?? 0) / 3;
}

function getCounts(bodies: VehicleStyleInstances['bodies']): readonly number[] {
    return [bodies[0], bodies[1], bodies[2]].map((batch) => batch.getCount());
}

/** Creates a camera that looks at the origin from a distance. */
function createCamera(distance: number = DISTANCES[0]): PerspectiveCamera {
    const camera: PerspectiveCamera = new PerspectiveCamera(45, 1, 0.1, 400);
    camera.position.set(0, distance * 0.6, distance * 0.8);
    camera.lookAt(0, 0, 0);

    return camera;
}
