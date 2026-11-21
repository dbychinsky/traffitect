import { describe, expect, it } from 'vitest';
import {
    createPathSection,
    createVehiclePathMetrics,
    sampleVehiclePath,
    type VehiclePathMetrics,
    type VehiclePathSample,
} from '#/traffic/vehicles/vehiclePath';

describe('vehicle path sampling', () => {
    it('keeps heading continuous at a sampled polyline vertex', () => {
        const metrics: VehiclePathMetrics | null = createVehiclePathMetrics([
            { x: 0, z: 0 },
            { x: 2, z: 0 },
            { x: 2, z: 2 },
        ]);

        if (metrics === null) {
            throw new Error('Expected path metrics');
        }

        const beforeVertex: VehiclePathSample = sampleVehiclePath(
            metrics,
            1.999,
        );
        const atVertex: VehiclePathSample = sampleVehiclePath(metrics, 2);
        const afterVertex: VehiclePathSample = sampleVehiclePath(
            metrics,
            2.001,
        );

        expect(atVertex.position).toEqual({ x: 2, z: 0 });
        expect(atVertex.headingRadians).toBeCloseTo(Math.PI / 2);
        expect(beforeVertex.headingRadians).toBeCloseTo(Math.PI / 2);
        expect(afterVertex.headingRadians).toBeCloseTo(Math.PI / 2);
    });

    it('progresses by world distance on a curved sampled path', () => {
        const metrics: VehiclePathMetrics | null = createVehiclePathMetrics([
            { x: 0, z: 0 },
            { x: 1, z: 0 },
            { x: 1.5, z: 0.5 },
            { x: 1.5, z: 1.5 },
        ]);

        if (metrics === null) {
            throw new Error('Expected path metrics');
        }

        const firstDistance: number = 0.5;
        const secondDistance: number = 1;

        expect(sampleVehiclePath(metrics, firstDistance).position).toEqual({
            x: 0.5,
            z: 0,
        });
        expect(sampleVehiclePath(metrics, secondDistance).position).toEqual({
            x: 1,
            z: 0,
        });
    });

    it('samples a coincident one-point connection without throwing', () => {
        const metrics: VehiclePathMetrics | null = createVehiclePathMetrics([
            { x: 4, z: -2 },
        ]);

        if (metrics === null) {
            throw new Error('Expected path metrics');
        }

        expect(sampleVehiclePath(metrics, 0)).toEqual({
            headingRadians: 0,
            position: { x: 4, z: -2 },
        });
    });

    it('uses the fallback direction for zero-length paths', () => {
        const metrics: VehiclePathMetrics | null = createVehiclePathMetrics(
            [{ x: 4, z: -2 }],
            {
                x: -3,
                z: 0,
            },
        );

        if (metrics === null) {
            throw new Error('Expected path metrics');
        }

        expect(sampleVehiclePath(metrics, 0).headingRadians).toBeCloseTo(
            Math.PI,
        );
    });

    it('creates a polyline section between arc-length distances', () => {
        const points: { x: number; z: number }[] = [
            { x: 0, z: 0 },
            { x: 2, z: 0 },
            { x: 2, z: 2 },
        ];

        expect(createPathSection(points, 1, 3)).toEqual([
            { x: 1, z: 0 },
            { x: 2, z: 0 },
            { x: 2, z: 1 },
        ]);
        expect(createPathSection(points, 3, 1)).toBeNull();
        expect(createPathSection(points, 0, 5)).toBeNull();
    });
});
