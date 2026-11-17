import { describe, expect, it } from 'vitest';
import {
    areVehicleFootprintsOverlapping,
    areVehicleMotionsOverlapping,
    getVehicleFootprintPenetrationDepth,
    type VehicleFootprint,
} from './vehicleFootprint';

describe('vehicle footprint geometry', () => {
    it('detects overlap for differently oriented bodies', () => {
        const first: VehicleFootprint = createFootprint(0, 0, 0);
        const second: VehicleFootprint = createFootprint(
            0.2,
            0.05,
            Math.PI / 2,
        );

        expect(areVehicleFootprintsOverlapping(first, second)).toBe(true);
        expect(
            getVehicleFootprintPenetrationDepth(first, second),
        ).toBeGreaterThan(0);
    });

    it('does not count edge contact as a positive-area penetration', () => {
        const first: VehicleFootprint = createFootprint(0, 0, 0);
        const second: VehicleFootprint = createFootprint(0.48, 0, 0);

        expect(getVehicleFootprintPenetrationDepth(first, second)).toBe(0);
        expect(areVehicleFootprintsOverlapping(first, second)).toBe(false);
    });

    it('keeps adjacent independent lanes physically separate', () => {
        const first: VehicleFootprint = createFootprint(0, 0, 0);
        const second: VehicleFootprint = createFootprint(0, 0.625, 0);

        expect(areVehicleFootprintsOverlapping(first, second)).toBe(false);
    });

    it('detects a crossing during a fixed step even when endpoints are separate', () => {
        const firstStart: VehicleFootprint = createFootprint(-0.5, 0, 0);
        const firstEnd: VehicleFootprint = createFootprint(0.5, 0, 0);
        const secondStart: VehicleFootprint = createFootprint(
            0,
            -0.5,
            Math.PI / 2,
        );
        const secondEnd: VehicleFootprint = createFootprint(
            0,
            0.5,
            Math.PI / 2,
        );

        expect(
            areVehicleMotionsOverlapping(
                [firstStart, firstEnd],
                [secondStart, secondEnd],
            ),
        ).toBe(true);
    });

    it('does not treat vehicles that pass on opposite lanes as overlapping', () => {
        const firstStart: VehicleFootprint = createFootprint(-0.5, 0, 0);
        const firstEnd: VehicleFootprint = createFootprint(0.5, 0, 0);
        const secondStart: VehicleFootprint = createFootprint(
            0.5,
            0.625,
            Math.PI,
        );
        const secondEnd: VehicleFootprint = createFootprint(
            -0.5,
            0.625,
            Math.PI,
        );

        expect(
            areVehicleMotionsOverlapping(
                [firstStart, firstEnd],
                [secondStart, secondEnd],
            ),
        ).toBe(false);
    });
});

function createFootprint(
    x: number,
    z: number,
    headingRadians: number,
): VehicleFootprint {
    return {
        headingRadians,
        length: 0.48,
        position: { x, z },
        width: 0.28,
    };
}
