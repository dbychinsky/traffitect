import { Box3, Vector3, type BufferAttribute } from 'three';
import { describe, expect, it } from 'vitest';
import {
    DEPOT_GATE_CENTERS,
    DEPOT_GATE_WIDTH,
    DEPOT_LOT,
    DEPOT_PARKING,
} from '#/roadService/depot';
import { getDepotModelGeometry } from '#/scene/roadService/depotModelGeometry';

const EPSILON: number = 0.02;

describe('depot model geometry', () => {
    it('stays inside the lot and keeps the height of the building', () => {
        const { max, min } = new Box3().setFromBufferAttribute(
            getDepotModelGeometry().getAttribute('position') as BufferAttribute,
        );

        expect(min.y).toBeCloseTo(0);
        expect(max.y).toBeLessThan(0.85);
        expect(Math.max(max.x, -min.x)).toBeLessThan(
            DEPOT_LOT.width / 2 + EPSILON,
        );
        expect(Math.max(max.z, -min.z)).toBeLessThan(
            DEPOT_LOT.depth / 2 + EPSILON,
        );
    });

    it('leaves the gates, the lanes behind them, and the parking area free', () => {
        const positions = getDepotModelGeometry().getAttribute('position');
        const halfGate: number = DEPOT_GATE_WIDTH / 2 - EPSILON;
        const parkingLeft: number =
            DEPOT_PARKING.centerX - DEPOT_PARKING.width / 2;
        const parkingFront: number =
            DEPOT_PARKING.centerZ - DEPOT_PARKING.depth / 2;

        for (let index: number = 0; index < positions.count; index += 1) {
            const { x, z } = new Vector3().fromBufferAttribute(
                positions,
                index,
            );
            const isInsideBorder: boolean =
                Math.abs(x) < DEPOT_LOT.width / 2 - 0.1 &&
                z < DEPOT_LOT.depth / 2 - 0.1;
            const isAtGate: boolean =
                z < 0 &&
                Object.values(DEPOT_GATE_CENTERS).some(
                    (center) => Math.abs(x - center) < halfGate,
                );

            expect(isAtGate).toBe(false);
            expect(isInsideBorder && x > parkingLeft && z > parkingFront).toBe(
                false,
            );
            expect(z > -1.85 && z < 0.1).toBe(
                // Only the side borders cross the manoeuvring area.
                Math.abs(x) > DEPOT_LOT.width / 2 - 0.1 && z > -1.85 && z < 0.1,
            );
        }
    });
});
