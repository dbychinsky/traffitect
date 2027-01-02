import { Box3, type BufferAttribute } from 'three';
import { describe, expect, it } from 'vitest';
import {
    DEPOT_BUILDING,
    DEPOT_LOT,
    DEPOT_PARKING,
    DEPOT_PARKING_SPACE_COUNT,
} from '#/roadService/depot';
import { SERVICE_VEHICLE_KINDS } from '#/roadService/serviceVehicles';
import { getServiceVehicleGeometry } from '#/scene/roadService/vehicles/serviceVehicleGeometry';

const LANE_WIDTH: number = 0.625;
/** A few of them stand on a map, so they are as detailed as ordinary ones. */
const MAXIMUM_TRIANGLES: number = 9000;

describe('service vehicle geometry', () => {
    it.each(SERVICE_VEHICLE_KINDS)('fits %s in a parking space', (kind) => {
        const { max, min } = new Box3().setFromBufferAttribute(
            getServiceVehicleGeometry(kind).getAttribute(
                'position',
            ) as BufferAttribute,
        );

        expect(Math.max(max.x, -min.x)).toBeLessThan(DEPOT_PARKING.depth / 2);
        expect(max.z - min.z).toBeLessThan(
            DEPOT_PARKING.width / DEPOT_PARKING_SPACE_COUNT - 0.2,
        );
    });

    it('keeps the parking area clear of the building and the lot edge', () => {
        expect(DEPOT_PARKING.centerX - DEPOT_PARKING.width / 2).toBeGreaterThan(
            DEPOT_BUILDING.centerX + DEPOT_BUILDING.width / 2,
        );
        expect(DEPOT_PARKING.centerX + DEPOT_PARKING.width / 2).toBeLessThan(
            DEPOT_LOT.width / 2,
        );
    });

    it.each(SERVICE_VEHICLE_KINDS)('fits %s on a lane', (kind) => {
        const geometry = getServiceVehicleGeometry(kind);
        const bounds = new Box3().setFromBufferAttribute(
            geometry.getAttribute('position') as BufferAttribute,
        );

        expect(bounds.min.y).toBeCloseTo(0);
        expect(bounds.max.z - bounds.min.z).toBeLessThan(LANE_WIDTH * 0.7);
        expect(bounds.max.x - bounds.min.x).toBeGreaterThan(0.5);
        expect(bounds.max.x - bounds.min.x).toBeLessThan(1.4);
        expect((geometry.index?.count ?? 0) / 3).toBeLessThan(
            MAXIMUM_TRIANGLES,
        );
        expect(geometry.getAttribute('color').count).toBe(
            geometry.getAttribute('position').count,
        );
        expect(getServiceVehicleGeometry(kind)).toBe(geometry);
    });
});
