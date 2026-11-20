import { describe, expect, it } from 'vitest';
import {
    areFootprintPolygonsOverlapping,
    areVehicleFootprintsOverlapping,
    areVehicleMotionsOverlapping,
    createFootprintPolygon,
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

    it('gives precomputed polygons the same result as the footprints', () => {
        const base: VehicleFootprint = createFootprint(0, 0, 0);
        const others: readonly VehicleFootprint[] = [
            createFootprint(0.2, 0.05, Math.PI / 2),
            createFootprint(0.48, 0, 0),
            createFootprint(3, 3, 1),
            createFootprint(0.3, 0.25, Math.PI / 4),
        ];

        for (const other of others) {
            expect(
                areFootprintPolygonsOverlapping(
                    createFootprintPolygon(base),
                    createFootprintPolygon(other),
                ),
            ).toBe(areVehicleFootprintsOverlapping(base, other));
        }
    });

    it('does not count edge contact as a positive-area penetration', () => {
        const first: VehicleFootprint = createFootprint(0, 0, 0);
        const second: VehicleFootprint = createFootprint(0.48, 0, 0);

        expect(getVehicleFootprintPenetrationDepth(first, second)).toBe(0);
        expect(areVehicleFootprintsOverlapping(first, second)).toBe(false);
    });

    it('uses each body length when checking mixed vehicle footprints', () => {
        const hatchback: VehicleFootprint = createFootprint(0, 0, 0, 0.7, 0.31);
        const sedan: VehicleFootprint = createFootprint(0.75, 0, 0, 0.82, 0.33);

        expect(areVehicleFootprintsOverlapping(hatchback, sedan)).toBe(true);
        expect(
            getVehicleFootprintPenetrationDepth(hatchback, sedan),
        ).toBeGreaterThan(0);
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
    length: number = 0.48,
    width: number = 0.28,
): VehicleFootprint {
    return {
        headingRadians,
        length,
        position: { x, z },
        width,
    };
}
