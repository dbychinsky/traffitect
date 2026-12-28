import { Box3, type BufferAttribute } from 'three';
import { describe, expect, it } from 'vitest';
import {
    getServiceVehicleGeometry,
    SERVICE_VEHICLE_KINDS,
} from '#/scene/roadService/vehicles/serviceVehicleGeometry';

const LANE_WIDTH: number = 0.625;
const MAXIMUM_TRIANGLES: number = 900;

describe('service vehicle geometry', () => {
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
